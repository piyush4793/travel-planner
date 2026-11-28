import { isNativeApp } from "./runtime";

/**
 * Wire Android-shell behaviour that the web build gets from the browser:
 * - hardware Back walks the shared history-backed overlay/wizard stack and only
 *   backgrounds the app at the root;
 * - external http(s) links open in the user's browser (after the link's own
 *   React handler ran), so the WebView never navigates away from the app.
 * Resolves to a cleanup function; a no-op on the web.
 */
export async function initNativeRuntime(): Promise<() => void> {
  if (!isNativeApp()) return () => {};
  const [{ App }, { Browser }] = await Promise.all([
    import("@capacitor/app"),
    import("@capacitor/browser"),
  ]);
  const back = await App.addListener("backButton", ({ canGoBack }) => {
    if (canGoBack || window.history.state?.tpOverlay) window.history.back();
    else void App.minimizeApp();
  });
  const openExternal = (event: MouseEvent) => {
    if (event.defaultPrevented || event.button !== 0 || event.ctrlKey ||
      event.metaKey || event.shiftKey || event.altKey) return;
    const anchor = event.target instanceof Element ? event.target.closest("a[href]") : null;
    if (!(anchor instanceof HTMLAnchorElement) || anchor.hasAttribute("download")) return;
    const url = new URL(anchor.href, window.location.href);
    if (!["https:", "http:"].includes(url.protocol) || url.origin === window.location.origin) return;
    event.preventDefault();
    void Browser.open({ url: url.href }).catch(() => {
      window.alert("Could not open your browser. Please try again.");
    });
  };
  document.addEventListener("click", openExternal);
  return () => {
    document.removeEventListener("click", openExternal);
    void back.remove();
  };
}
