import { describe, it, expect, beforeEach, vi } from "vitest";
import swSource from "../../../public/sw.js?raw";
import { execFileSync } from "node:child_process";

// Harness that loads the real public/sw.js into a mocked ServiceWorker global
// scope so we can regression-test the caching strategy — the exact surface
// where "stale data" and "Failed to convert value to 'Response'" bugs live.
// sw.js is a classic script (no imports/exports), so we run it with injected
// globals as function parameters.

const ORIGIN = "http://localhost";
const SW_SCOPE = "/travel-planner/";
const CACHE_NAME = "roamwise-v6-__OFFLINE_BUILD_ID__";

type AnyResponse = FakeResponse;

class FakeResponse {
  ok: boolean;
  url: string;
  type: string;
  body: unknown;
  constructor(body: unknown, opts: { ok?: boolean; url?: string; type?: string } = {}) {
    this.body = body;
    this.ok = opts.ok ?? true;
    this.url = opts.url ?? "";
    this.type = opts.type ?? "basic";
  }
  clone() {
    return new FakeResponse(this.body, { ok: this.ok, url: this.url, type: this.type });
  }
  static error() {
    return new FakeResponse(null, { ok: false, type: "error" });
  }
}

const keyOf = (req: string | { url: string }) => {
  const url = typeof req === "string" ? req : req.url;
  return new URL(url, ORIGIN).href;
};
const abs = (path: string) => `${ORIGIN}${path}`;

function makeCaches() {
  const stores = new Map<string, Map<string, AnyResponse>>();
  const store = (name: string) => {
    if (!stores.has(name)) stores.set(name, new Map());
    return stores.get(name)!;
  };
  return {
    stores,
    open: vi.fn(async (name: string) => {
      const s = store(name);
      return {
        put: vi.fn(async (req: string | { url: string }, res: AnyResponse) => {
          s.set(keyOf(req), res);
        }),
        addAll: vi.fn(async (urls: string[]) => {
          urls.forEach((u) => s.set(keyOf(u), new FakeResponse("shell", { url: String(u) })));
        }),
        match: vi.fn(async (req: string | { url: string }) => s.get(keyOf(req))),
      };
    }),
    match: vi.fn(async (req: string | { url: string }) => {
      for (const s of stores.values()) {
        const hit = s.get(keyOf(req));
        if (hit) return hit;
      }
      return undefined;
    }),
    keys: vi.fn(async () => [...stores.keys()]),
    delete: vi.fn(async (name: string) => stores.delete(name)),
  };
}

function makeSelf() {
  const listeners: Record<string, (event: unknown) => void> = {};
  return {
    location: { pathname: `${SW_SCOPE}sw.js`, origin: ORIGIN },
    addEventListener: (type: string, cb: (event: unknown) => void) => {
      listeners[type] = cb;
    },
    skipWaiting: vi.fn(),
    clients: { claim: vi.fn() },
    listeners,
  };
}

type Harness = {
  self: ReturnType<typeof makeSelf>;
  caches: ReturnType<typeof makeCaches>;
  fetch: ReturnType<typeof vi.fn>;
};

function loadSw(source = swSource): Harness {
  const self = makeSelf();
  const caches = makeCaches();
  const fetch = vi.fn();
  const run = new Function("self", "caches", "fetch", "Response", "URL", source);
  run(self, caches, fetch, FakeResponse, URL);
  return { self, caches, fetch };
}

function fetchEvent(pathname: string, opts: { method?: string; mode?: string } = {}) {
  const url = pathname.startsWith("http") ? pathname : `${ORIGIN}${pathname}`;
  let responded: Promise<AnyResponse> | undefined;
  const event = {
    request: { url, method: opts.method ?? "GET", mode: opts.mode ?? "no-cors" },
    respondWith: (p: Promise<AnyResponse>) => {
      responded = p;
    },
    waitUntil: vi.fn(),
    get responded() {
      return responded;
    },
  };
  return event;
}

async function dispatchFetch(h: Harness, event: ReturnType<typeof fetchEvent>) {
  h.self.listeners.fetch(event);
  return event.responded ? await event.responded : undefined;
}

// putInCache writes are intentionally fire-and-forget (never block the
// response), so let their microtasks settle before asserting cache contents.
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

let h: Harness;
beforeEach(() => {
  h = loadSw();
});

describe("sw.js — lifecycle", () => {
  it("pre-caches the app shell without interrupting existing tabs", async () => {
    const event = { waitUntil: vi.fn() };
    h.self.listeners.install(event);
    await event.waitUntil.mock.calls[0][0];

    const shell = h.caches.stores.get(CACHE_NAME)!;
    expect(shell.has(abs(SW_SCOPE))).toBe(true);
    expect(shell.has(abs(`${SW_SCOPE}index.html`))).toBe(true);
    expect(shell.has(abs(`${SW_SCOPE}manifest.json`))).toBe(true);
    expect(h.self.skipWaiting).not.toHaveBeenCalled();
  });

  it("purges outdated caches and claims clients on activate", async () => {
    h.caches.stores.set("roamwise-v4", new Map());
    h.caches.stores.set(CACHE_NAME, new Map());
    h.caches.stores.set("other-app", new Map());
    const event = { waitUntil: vi.fn() };

    h.self.listeners.activate(event);
    await event.waitUntil.mock.calls[0][0];

    expect(h.caches.stores.has("roamwise-v4")).toBe(false);
    expect(h.caches.stores.has(CACHE_NAME)).toBe(true);
    expect(h.caches.stores.has("other-app")).toBe(true);
    expect(h.self.clients.claim).toHaveBeenCalledOnce();
  });
});

describe("sw.js — fetch routing", () => {
  it("ignores non-GET and cross-origin requests (no respondWith)", async () => {
    const post = fetchEvent(`${SW_SCOPE}manifest.json`, { method: "POST" });
    const cross = fetchEvent("http://evil.example/x.js");
    h.self.listeners.fetch(post);
    h.self.listeners.fetch(cross);
    expect(post.responded).toBeUndefined();
    expect(cross.responded).toBeUndefined();
    expect(h.fetch).not.toHaveBeenCalled();
  });

  it("navigation: network-first serves and caches the fresh page", async () => {
    const fresh = new FakeResponse("<html>", { ok: true, url: `${SW_SCOPE}` });
    h.fetch.mockResolvedValueOnce(fresh);

    const res = await dispatchFetch(h, fetchEvent(SW_SCOPE, { mode: "navigate" }));

    expect(res).toBe(fresh);
    await flush();
    expect(h.caches.stores.get(CACHE_NAME)!.size).toBe(1);
  });

  it("navigation offline: falls back to the cached app shell", async () => {
    const shell = new FakeResponse("shell", { url: `${SW_SCOPE}index.html` });
    h.caches.stores.set(CACHE_NAME, new Map([[abs(`${SW_SCOPE}index.html`), shell]]));
    h.fetch.mockRejectedValueOnce(new Error("offline"));

    const res = await dispatchFetch(h, fetchEvent(SW_SCOPE, { mode: "navigate" }));
    expect(res).toBe(shell);
  });

  it("navigation offline with empty cache: still returns a valid Response", async () => {
    h.fetch.mockRejectedValueOnce(new Error("offline"));
    const res = await dispatchFetch(h, fetchEvent(SW_SCOPE, { mode: "navigate" }));
    expect(res).toBeInstanceOf(FakeResponse);
    expect((res as FakeResponse).type).toBe("error");
  });

  it("hashed /assets/: cache-first serves cache without hitting network", async () => {
    const asset = `${SW_SCOPE}assets/index-abc123.js`;
    const cached = new FakeResponse("cached-js", { url: abs(asset) });
    h.caches.stores.set(CACHE_NAME, new Map([[abs(asset), cached]]));

    const res = await dispatchFetch(h, fetchEvent(asset));
    expect(res).toBe(cached);
    expect(h.fetch).not.toHaveBeenCalled();
  });

  it("hashed /assets/: cache miss fetches and stores", async () => {
    const asset = `${SW_SCOPE}assets/chunk-def456.js`;
    const net = new FakeResponse("net-js", { ok: true, url: abs(asset) });
    h.fetch.mockResolvedValueOnce(net);

    const res = await dispatchFetch(h, fetchEvent(asset));
    expect(res).toBe(net);
    await flush();
    expect(h.caches.stores.get(CACHE_NAME)!.get(abs(asset))).toStrictEqual(net);
  });

  it("does not read a waiting update's shell or assets from another cache", async () => {
    const asset = `${SW_SCOPE}assets/future.js`;
    h.caches.stores.set("roamwise-future", new Map([
      [abs(asset), new FakeResponse("future")],
      [abs(`${SW_SCOPE}index.html`), new FakeResponse("future HTML")],
    ]));
    h.fetch.mockRejectedValue(new Error("offline"));
    expect((await dispatchFetch(h, fetchEvent(asset)))?.type).toBe("error");
    expect((await dispatchFetch(h, fetchEvent(SW_SCOPE, { mode: "navigate" })))?.type).toBe("error");
  });

  it("unhashed asset: network-first returns fresh and updates cache", async () => {
    const manifest = `${SW_SCOPE}manifest.json`;
    const fresh = new FakeResponse("{fresh}", { ok: true, url: abs(manifest) });
    h.fetch.mockResolvedValueOnce(fresh);

    const res = await dispatchFetch(h, fetchEvent(manifest));
    expect(res).toBe(fresh);
    await flush();
    expect(h.caches.stores.get(CACHE_NAME)!.get(abs(manifest))).toStrictEqual(fresh);
  });

  describe("production offline shell", () => {
    async function buildFixture(lazyContent = "large-map") {
      // esbuild must run in Node's realm, not jsdom's incompatible typed-array realm.
      const script = `
      import { build } from "vite";
      import { offlineShell } from "./scripts/offlineShell.ts";
      const lazyContent = ${JSON.stringify(lazyContent)};
      const SW_SCOPE = ${JSON.stringify(SW_SCOPE)};
      const result = await build({
        configFile: false,
        logLevel: "silent",
        base: SW_SCOPE,
        plugins: [{
          name: "offline-fixture",
          resolveId(id) {
            if (id.startsWith("fixture-")) return "\\0" + id;
          },
          load(id) {
            if (id === "\\0fixture-entry.js") return 'import { value } from "fixture-vendor.js"; import "fixture-style.css"; console.log(value); window.boot = () => Promise.all([import("fixture-PlanView.js"), import("fixture-FreTour.js")]); window.lazy = () => import("fixture-map.js");';
            if (id === "\\0fixture-vendor.js") return 'export const value = "startup";';
            if (id === "\\0fixture-style.css") return "body { color: red }";
            if (id === "\\0fixture-PlanView.js") return 'import { detail } from "fixture-plan-static.js"; import "fixture-plan.css"; export default detail;';
            if (id === "\\0fixture-plan-static.js") return 'export const detail = "planner";';
            if (id === "\\0fixture-plan.css") return "main { color: blue }";
            if (id === "\\0fixture-FreTour.js") return 'export default "first-run";';
            if (id === "\\0fixture-map.js") return "export default " + JSON.stringify(lazyContent) + ";";
          },
        }, offlineShell(["fixture-PlanView.js", "fixture-FreTour.js"])],
        build: {
          write: false,
          minify: false,
          rollupOptions: {
            input: "fixture-entry.js",
            output: {
              manualChunks(id) {
                if (id.includes("fixture-vendor")) return "react-vendor";
                if (id.includes("fixture-plan-static")) return "plan-static";
              },
            },
          },
        },
      });
      if (Array.isArray(result) || !("output" in result)) throw new Error("Expected one build output");
      const worker = result.output.find((output) => output.fileName === "sw.js");
      if (!worker || worker.type !== "asset") throw new Error("Missing built worker");
      console.log(JSON.stringify({ output: result.output.map(({type, fileName, isEntry}) => ({type, fileName, isEntry})), source: String(worker.source) }));
      `;
      return JSON.parse(execFileSync(process.execPath, ["--input-type=module", "-e", script], {
        cwd: process.cwd(),
        encoding: "utf8",
        timeout: 30_000,
      })) as {
        output: { type: string; fileName: string; isEntry?: boolean }[];
        source: string;
      };
    }

    it("installs entry, lazy boot UI, their static imports and CSS before any controlled fetch", async () => {
      const { output, source } = await buildFixture();
      expect(source).not.toContain("__OFFLINE_");
      const built = loadSw(source);
      const event = { waitUntil: vi.fn() };
      built.self.listeners.install(event);
      await event.waitUntil.mock.calls[0][0];
      built.fetch.mockRejectedValue(new Error("offline"));
      const critical = output.filter((item) =>
        item.fileName.endsWith(".css") ||
        (item.type === "chunk" && !item.fileName.includes("fixture-map"))
      );
      expect(critical).toHaveLength(7);
      for (const asset of critical) {
        expect((await dispatchFetch(built, fetchEvent(`${SW_SCOPE}${asset.fileName}`)))?.ok).toBe(true);
      }
      const lazy = output.find((item) => item.fileName.includes("fixture-map"))!;
      expect((await dispatchFetch(built, fetchEvent(`${SW_SCOPE}${lazy.fileName}`)))?.type).toBe("error");
      expect(built.self.skipWaiting).not.toHaveBeenCalled();
      expect((await dispatchFetch(built, fetchEvent(SW_SCOPE, { mode: "navigate" })))?.ok).toBe(true);
    }, 30_000);

    it("changes worker cache identity when lazy output changes while retaining the same critical graph", async () => {
      const before = await buildFixture("before");
      const after = await buildFixture("after");
      const cacheName = (source: string) => source.match(/const CACHE_NAME = "([^"]+)"/)?.[1];
      expect(cacheName(before.source)).not.toBe(cacheName(after.source));
      const repeated = await buildFixture("after");
      expect(cacheName(repeated.source)).toBe(cacheName(after.source));
    }, 60_000);
  });

  it("unhashed asset offline: falls back to cached copy", async () => {
    const data = `${SW_SCOPE}data/rules/india.json`;
    const stale = new FakeResponse("{stale}", { url: abs(data) });
    h.caches.stores.set(CACHE_NAME, new Map([[abs(data), stale]]));
    h.fetch.mockRejectedValueOnce(new Error("offline"));

    const res = await dispatchFetch(h, fetchEvent(data));
    expect(res).toBe(stale);
  });

  it("never caches a non-ok response (no cache poisoning)", async () => {
    const notFound = new FakeResponse("nope", { ok: false, url: `${SW_SCOPE}manifest.json` });
    h.fetch.mockResolvedValueOnce(notFound);

    const res = await dispatchFetch(h, fetchEvent(`${SW_SCOPE}manifest.json`));
    expect(res).toBe(notFound);
    expect(h.caches.stores.get(CACHE_NAME)).toBeUndefined();
  });
});
