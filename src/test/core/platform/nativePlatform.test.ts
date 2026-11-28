import { App } from "@capacitor/app";
import { Browser } from "@capacitor/browser";
import { Share } from "@capacitor/share";
import { Filesystem } from "@capacitor/filesystem";
import { initNativeRuntime } from "@/core/platform/nativeRuntime";
import { shareNativeFile, shareNativeText } from "@/core/platform/nativeShare";
import { isNativeApp } from "@/core/platform/runtime";

vi.mock("@/core/platform/runtime", () => ({ isNativeApp: vi.fn(() => true) }));
vi.mock("@capacitor/app", () => ({
  App: { addListener: vi.fn(), minimizeApp: vi.fn().mockResolvedValue(undefined) },
}));
vi.mock("@capacitor/browser", () => ({ Browser: { open: vi.fn().mockResolvedValue(undefined) } }));
vi.mock("@capacitor/share", () => ({ Share: { share: vi.fn() } }));
vi.mock("@capacitor/filesystem", () => ({
  Directory: { Cache: "CACHE" },
  Filesystem: { readdir: vi.fn(), rmdir: vi.fn().mockResolvedValue(undefined), writeFile: vi.fn() },
}));

const remove = vi.fn().mockResolvedValue(undefined);
let cleanup: (() => void) | undefined;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(isNativeApp).mockReturnValue(true);
  vi.mocked(App.addListener).mockResolvedValue({ remove });
  vi.mocked(App.minimizeApp).mockResolvedValue(undefined);
  vi.mocked(Browser.open).mockResolvedValue(undefined);
  vi.mocked(Share.share).mockResolvedValue({});
  vi.mocked(Filesystem.readdir).mockResolvedValue({ files: [] });
  vi.mocked(Filesystem.writeFile).mockResolvedValue({ uri: "file:///cache/trip.pdf" });
});

afterEach(() => {
  cleanup?.();
  cleanup = undefined;
  document.body.replaceChildren();
});

describe("native lifecycle", () => {
  it("does not register native handlers on the web", async () => {
    vi.mocked(isNativeApp).mockReturnValue(false);
    cleanup = await initNativeRuntime();
    expect(App.addListener).not.toHaveBeenCalled();
  });

  it("routes Back through history (overlays and wizard steps) before minimizing at the root", async () => {
    const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
    cleanup = await initNativeRuntime();
    const handler = vi.mocked(App.addListener).mock.calls[0][1] as unknown as (e: { canGoBack: boolean }) => void;
    handler({ canGoBack: true });
    expect(back).toHaveBeenCalledOnce();
    window.history.replaceState({ tpOverlay: true }, "");
    handler({ canGoBack: false });
    expect(back).toHaveBeenCalledTimes(2);
    expect(App.minimizeApp).not.toHaveBeenCalled();
    window.history.replaceState(null, "");
    handler({ canGoBack: false });
    expect(App.minimizeApp).toHaveBeenCalledOnce();
    back.mockRestore();
  });

  it("opens external links in the browser after the link's own handler, and removes listeners", async () => {
    cleanup = await initNativeRuntime();
    const a = document.createElement("a");
    a.href = "https://www.google.com/search?udm=50&q=trip";
    const ownHandler = vi.fn();
    a.addEventListener("click", ownHandler);
    document.body.append(a);
    const click = new MouseEvent("click", { bubbles: true, cancelable: true });
    a.dispatchEvent(click);
    expect(ownHandler).toHaveBeenCalledOnce();
    expect(click.defaultPrevented).toBe(true);
    expect(Browser.open).toHaveBeenCalledWith({ url: a.href });
    cleanup();
    cleanup = undefined;
    expect(remove).toHaveBeenCalledOnce();
  });

  it.each(["internal", "download", "prevented", "modifier"])("leaves %s links alone", async (kind) => {
    cleanup = await initNativeRuntime();
    const a = document.createElement("a");
    a.href = kind === "internal" ? "#trips" : "https://www.google.com/";
    if (kind === "download") a.download = "backup";
    document.body.append(a);
    const click = new MouseEvent("click", { bubbles: true, cancelable: true, ctrlKey: kind === "modifier" });
    if (kind === "prevented") click.preventDefault();
    a.dispatchEvent(click);
    expect(Browser.open).not.toHaveBeenCalled();
  });
});

describe("native share", () => {
  it("writes exact bytes as base64 into a per-export cache folder and shares its URI", async () => {
    await shareNativeFile(new Blob(["日本"]), "../trip.pdf");
    const write = vi.mocked(Filesystem.writeFile).mock.calls[0][0];
    expect(write.data).toBe(btoa(String.fromCharCode(...new TextEncoder().encode("日本"))));
    expect(write.path.split("/")).toHaveLength(3);
    expect(write.path.startsWith("roamwise-shares/")).toBe(true);
    expect(write.path).toMatch(/\/\.\._trip\.pdf$/);
    expect(write.encoding).toBeUndefined();
    expect(Share.share).toHaveBeenCalledWith({ files: ["file:///cache/trip.pdf"] });
  });

  it("prunes only share folders older than a day", async () => {
    const now = Date.now();
    vi.mocked(Filesystem.readdir).mockResolvedValue({ files: [
      { name: "old", mtime: now - 2 * 86400000, type: "directory", size: 0, uri: "" },
      { name: "fresh", mtime: now - 1000, type: "directory", size: 0, uri: "" },
    ] } as never);
    await shareNativeFile(new Blob(["x"]), "a.json");
    expect(Filesystem.rmdir).toHaveBeenCalledOnce();
    expect(Filesystem.rmdir).toHaveBeenCalledWith(expect.objectContaining({ path: "roamwise-shares/old" }));
  });

  it("translates native cancellation without swallowing real errors, and rejects overlapping shares", async () => {
    vi.mocked(Share.share).mockRejectedValueOnce(new Error("Share canceled"));
    await expect(shareNativeText({ text: "trip" })).rejects.toMatchObject({ name: "AbortError" });
    vi.mocked(Share.share).mockRejectedValueOnce(new Error("No activity available"));
    await expect(shareNativeText({ text: "trip" })).rejects.toThrow("No activity available");

    let release!: () => void;
    vi.mocked(Share.share).mockImplementationOnce(() => new Promise((r) => { release = () => r({}); }));
    const first = shareNativeText({ text: "one" });
    await Promise.resolve();
    await expect(shareNativeText({ text: "two" })).rejects.toMatchObject({ name: "AbortError" });
    await vi.waitFor(() => expect(release).toBeTypeOf("function"));
    release();
    await first;
  });
});
