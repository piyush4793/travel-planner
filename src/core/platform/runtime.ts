type NativeBridgeWindow = {
  androidBridge?: unknown;
  webkit?: { messageHandlers?: { bridge?: unknown } };
};

/**
 * True inside the packaged Capacitor shell. Shared code asks this one function
 * which shell it runs in; native-only behaviour lives in the adapters beside it
 * (nativeRuntime, nativeShare, fileExport), which load Capacitor plugins lazily.
 *
 * Web builds answer false at compile time, so the GitHub Pages bundle never
 * treats itself as native. Native builds check the bridge Capacitor injects
 * (the same signals @capacitor/core uses), so opening dist-native in a desktop
 * browser for preview still behaves like the web app.
 */
export function isNativeApp(): boolean {
  if (__RELEASE_TARGET__ === "web") return false;
  const w = globalThis as NativeBridgeWindow;
  return !!w.androidBridge || !!w.webkit?.messageHandlers?.bridge;
}
