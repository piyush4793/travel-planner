import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import capacitorConfig from "../../../../capacitor.config";

const root = resolve(__dirname, "../../../..");
const read = (path: string) => readFileSync(resolve(root, path), "utf8");

describe("Android release configuration stays consistent", () => {
  const gradle = read("android/app/build.gradle");
  const manifest = read("android/app/src/main/AndroidManifest.xml");

  it("uses one application ID everywhere (it is permanent after the first Play upload)", () => {
    const appId = gradle.match(/def roamwiseAppId = "([^"]+)"/)?.[1];
    expect(appId).toBe(capacitorConfig.appId);
    expect(gradle).toContain(`namespace = "${capacitorConfig.appId}"`);
    expect(read(`android/app/src/main/java/${capacitorConfig.appId!.replace(/\./g, "/")}/MainActivity.java`))
      .toContain(`package ${capacitorConfig.appId};`);
  });

  it("pins the WebView origin that owns every traveller's saved data", () => {
    expect(capacitorConfig.server).toMatchObject({ androidScheme: "https", hostname: "localhost" });
    expect(capacitorConfig.webDir).toBe("dist-native");
  });

  it("bounds the whole native WebView once, including full-screen body portals", () => {
    expect(capacitorConfig.plugins?.SystemBars?.insetsHandling).toBe("disable");
    const activity = read(`android/app/src/main/java/${capacitorConfig.appId!.replace(/\./g, "/")}/MainActivity.java`);
    expect(activity).toContain("WindowCompat.setDecorFitsSystemWindows(getWindow(), false)");
    expect(activity).toContain("ViewCompat.setOnApplyWindowInsetsListener(decor,");
    expect(activity).toContain("WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()");
    expect(activity).toContain("view.setPadding(safe.left, safe.top, safe.right,");
    expect(activity).toContain("new WindowInsetsCompat.Builder(insets).setInsets(safeTypes, Insets.NONE)");
    expect(activity).not.toContain("WindowInsetsCompat.CONSUMED");
    expect(activity).toContain("ViewCompat.requestApplyInsets(decor)");
  });

  it("resizes for the keyboard without adding navigation-bar height or breaking overlay mode", () => {
    const activity = read(`android/app/src/main/java/${capacitorConfig.appId!.replace(/\./g, "/")}/MainActivity.java`);
    expect(manifest).toContain('android:windowSoftInputMode="adjustResize"');
    expect(activity).toContain("keyboardVisible ? Math.max(safe.bottom, ime.bottom) : safe.bottom");
    expect(activity).toContain("WindowManager.LayoutParams.SOFT_INPUT_ADJUST_NOTHING");
    expect(activity).toMatch(/if \(keyboardOverlaysWebView\) \{[\s\S]*?remaining\.setInsets\(WindowInsetsCompat\.Type\.ime\(\), Insets\.NONE\)\.setVisible\(WindowInsetsCompat\.Type\.ime\(\), false\);/);
    expect(activity).toContain("return remaining.build()");
  });

  it("requests only network access and shares files from one private cache folder", () => {
    expect([...manifest.matchAll(/uses-permission android:name="([^"]+)"/g)].map((m) => m[1])).toEqual(["android.permission.INTERNET"]);
    const paths = read("android/app/src/main/res/xml/file_paths.xml");
    expect([...paths.matchAll(/<(\w+-path) /g)].map((m) => m[1])).toEqual(["cache-path"]);
    expect(paths).toContain('path="roamwise-shares/"');
    expect(read("src/core/platform/nativeShare.ts")).toContain('const SHARE_DIR = "roamwise-shares"');
  });
});
