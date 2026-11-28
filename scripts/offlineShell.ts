import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Plugin } from "vite";

// These lazy UI roots render on first visit, before the worker controls fetches.
const BOOT_UI_MODULES = [
  "/src/components/views/plan/PlanView.tsx",
  "/src/components/shared/FreTour.tsx",
];

export function offlineShell(bootModules: readonly string[] = BOOT_UI_MODULES): Plugin {
  let template: string;
  return {
    name: "offline-critical-shell",
    apply: "build",
    enforce: "post",
    configResolved(config) {
      template = readFileSync(resolve(config.publicDir, "sw.js"), "utf8");
    },
    generateBundle(_options, bundle) {
      const critical = new Set<string>();
      const visit = (name: string) => {
        if (critical.has(name)) return;
        const output = bundle[name];
        if (!output) throw new Error(`Missing offline startup dependency: ${name}`);
        critical.add(name);
        if (output.type === "chunk") {
          output.imports.forEach(visit);
          const metadata = output as typeof output & {
            viteMetadata?: { importedCss?: Set<string>; importedAssets?: Set<string> };
          };
          metadata.viteMetadata?.importedCss?.forEach(visit);
          metadata.viteMetadata?.importedAssets?.forEach(visit);
        }
      };
      const missing = new Set(bootModules);
      Object.values(bundle).forEach((output) => {
        if (output.type !== "chunk") return;
        const bootRoot = bootModules.filter((module) =>
          Object.keys(output.modules).some((id) =>
            id.replace(/\\/g, "/").endsWith(module)
          )
        );
        bootRoot.forEach((module) => missing.delete(module));
        if (output.isEntry || bootRoot.length) visit(output.fileName);
      });
      if (missing.size) throw new Error(`Missing offline boot UI: ${[...missing].join(", ")}`);
      if (!critical.size) throw new Error("Offline shell has no startup entry");
      const hash = createHash("sha256").update(template);
      Object.keys(bundle).sort().forEach((name) => {
        const output = bundle[name];
        hash.update(name).update("\0");
        hash.update(output.type === "chunk" ? output.code : output.source);
      });
      this.emitFile({
        type: "asset",
        fileName: "sw.js",
        source: template
          .replace("__OFFLINE_BUILD_ID__", hash.digest("hex").slice(0, 20))
          .replace("/* __OFFLINE_CRITICAL_ASSETS__ */ []", JSON.stringify([...critical].sort())),
      });
    },
  };
}
