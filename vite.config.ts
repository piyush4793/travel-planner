import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { offlineShell } from "./scripts/offlineShell";

// `vite build --mode android` produces the Capacitor web assets: relative
// asset URLs (served from https://localhost inside the app) in dist-native/.
// Every other mode (dev, test, the GitHub Pages build) is the web target.
export default defineConfig(({ mode, command }) => {
  // Config introspection (for example knip) does not initialise NODE_ENV as Vite does.
  if (command === "build" && process.env.NODE_ENV && process.env.NODE_ENV !== "production") {
    throw new Error("Release builds require NODE_ENV=production so developer overrides cannot be shipped.");
  }
  const releaseTarget = mode === "android" ? "android" : "web";
  return {
    plugins: [
      react(),
      offlineShell(),
      {
        name: "release-content-security-policy",
        apply: "build",
        transformIndexHtml: {
          order: "pre",
          handler: () => [{
            tag: "meta",
            attrs: {
              "http-equiv": "Content-Security-Policy",
              content: "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self' https://*.cartocdn.com https://commons.wikimedia.org https://en.wikipedia.org https://www.wikidata.org; worker-src 'self' blob:; frame-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'none'",
            },
            injectTo: "head-prepend",
          }],
        },
      },
    ],
    resolve: {
      alias: {
        "@": fileURLToPath(new URL("./src", import.meta.url)),
      },
    },
    base: releaseTarget === "android" ? "./" : "/travel-planner/",
    define: {
      __APP_VERSION__: JSON.stringify(process.env.npm_package_version ?? "0.0.0"),
      __BUILD_TIME__: JSON.stringify(new Date().toISOString().slice(0, 10)),
      __RELEASE_TARGET__: JSON.stringify(releaseTarget),
    },
    build: {
      outDir: releaseTarget === "android" ? "dist-native" : "dist",
      // MapLibre 6 is ~1.1 MB (lazy, Cinematic only) plus a separately loaded worker.
      chunkSizeWarningLimit: 1150,
      // Force-inline the brand mark as a base64 data URL so the PDF generator can
      // stamp it synchronously via jsPDF addImage (offline, no fetch). Everything
      // else keeps Vite's default 4KB threshold.
      assetsInlineLimit: (filePath: string) =>
        filePath.includes("brandMark") ? true : undefined,
      rollupOptions: {
        output: {
          manualChunks: {
            "maplibre": ["maplibre-gl"],
            "react-vendor": ["react", "react-dom"],
          },
        },
      },
    },
    test: {
      globals: true,
      maxWorkers: 2,
      environment: "jsdom",
      setupFiles: ["./src/test/setup.ts"],
      coverage: {
        provider: "v8",
        reporter: ["text", "html", "json-summary"],
        reportsDirectory: "coverage",
        include: ["src/**/*.{ts,tsx}"],
        exclude: [
          "src/test/**",
          "src/vite-env.d.ts",
          "src/main.tsx",
          // Type-only and barrel exports — no runtime logic to test
          "src/core/types.ts",
          // CountryRule/CityRule declarations are type-only; runtime coverage is not meaningful.
          "src/core/data/itineraryRules.ts",
          // DestinationSource is the pure interface/type seam; PlanActions is a type bundle — no runtime logic.
          "src/core/trip/destinationSource.ts",
          "src/components/views/plan/shell/planActions.ts",
          "src/core/ports/**",
          "src/core/index.ts",
          // Data loader uses import.meta.glob (Vite-only, not unit-testable)
          "src/data/**",
        ],
        thresholds: {
          // Global floor — total coverage must stay at or above these.
          // Enforced on every commit via the pre-commit hook and `npm run validate`.
          // Raise these as coverage rises; never lower them to force a commit through.
          statements: 93,
          lines: 95,
          branches: 87,
          functions: 92,
          "src/core/utils/**": {
            statements: 80,
            branches: 70,
            functions: 80,
          },
          "src/core/data/**": {
            statements: 60,
            branches: 60,
            functions: 60,
          },
          "src/hooks/**": {
            statements: 60,
            branches: 55,
            functions: 60,
          },
          "src/utils/**": {
            statements: 60,
            branches: 50,
            functions: 60,
          },
          "src/components/**": {
            statements: 80,
            branches: 80,
            functions: 75,
            lines: 80,
          },
        },
      },
    },
  };
});
