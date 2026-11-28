import { useBreakpoint } from "./useBreakpoint";
import { isNativeApp } from "../core/platform/runtime";

/**
 * Whether a device/browser Back gesture should dismiss open overlays before the
 * page navigates: on phone-sized layouts, and in the Android app at any size
 * (tablets and landscape phones have a hardware/gesture Back too).
 */
export function useDeviceBack(): boolean {
  const isMobile = useBreakpoint() === "mobile";
  return isMobile || isNativeApp();
}
