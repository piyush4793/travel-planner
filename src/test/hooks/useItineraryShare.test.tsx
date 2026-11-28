import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useItineraryShare } from "@/hooks/useItineraryShare";
import type { Country } from "@/core/types";
import type { TripPlan } from "@/core/utils/tripPlans";

const mocks = vi.hoisted(() => ({
  native: true,
  pdf: true,
  build: vi.fn(),
  file: vi.fn(),
  text: vi.fn(),
}));
vi.mock("@/core/platform/runtime", () => ({ isNativeApp: () => mocks.native }));
vi.mock("@/core/featureFlags", () => ({ isEnabled: () => mocks.pdf }));
vi.mock("@/core/platform/nativeShare", () => ({
  shareNativeFile: mocks.file,
  shareNativeText: mocks.text,
}));
vi.mock("@/utils/pdfDocument", () => ({
  buildItineraryPdfBlob: mocks.build,
  itineraryPdfName: () => "Norway-itinerary.pdf",
}));

const country: Country = {
  name: "Norway", lat: 60, lng: 10, budget: "₹1L",
  bestMonths: ["June"], experiences: ["Nature"],
};
const plan: TripPlan = {
  duration: "1 day", costPerPerson: "₹1L", note: "",
  days: [{ label: "Day 1 — Oslo", activities: ["Walk the waterfront"] }],
};
const original = new Map(
  ["share", "canShare", "clipboard"].map((key) => [key, Object.getOwnPropertyDescriptor(navigator, key)]),
);
const originalExec = Object.getOwnPropertyDescriptor(document, "execCommand");
const setNav = (key: string, value: unknown) =>
  Object.defineProperty(navigator, key, { configurable: true, value });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.native = true;
  mocks.pdf = true;
  mocks.build.mockResolvedValue(new Blob(["%PDF-fixture"], { type: "application/pdf" }));
  mocks.file.mockResolvedValue(undefined);
  mocks.text.mockResolvedValue(undefined);
  vi.spyOn(window, "alert").mockImplementation(() => {});
});
afterEach(() => {
  for (const [key, descriptor] of original) {
    if (descriptor) Object.defineProperty(navigator, key, descriptor);
    else Reflect.deleteProperty(navigator, key);
  }
  if (originalExec) Object.defineProperty(document, "execCommand", originalExec);
  else Reflect.deleteProperty(document, "execCommand");
  vi.restoreAllMocks();
});

describe("itinerary platform sharing", () => {
  it("reuses the warmed PDF for native sharing, but regenerates edited content", async () => {
    const { result, rerender } = renderHook(({ current }) =>
      useItineraryShare(country, "India", current), { initialProps: { current: plan } });
    await act(async () => { result.current.prefetch(); await result.current.share(); });
    expect(mocks.build).toHaveBeenCalledTimes(1);
    expect(mocks.file).toHaveBeenCalledWith(expect.any(Blob), "Norway-itinerary.pdf", expect.objectContaining({ title: "Trip to Norway" }));
    expect(mocks.text).not.toHaveBeenCalled();
    rerender({ current: { ...plan, days: [{ ...plan.days[0], activities: ["Visit a museum"] }] } });
    await act(async () => { await result.current.share(); });
    expect(mocks.build).toHaveBeenCalledTimes(2);
    expect(result.current.status).toBe("idle");
  });

  it("does not fall back or complain after cancelling a native file share", async () => {
    mocks.file.mockRejectedValue(new DOMException("Dismissed", "AbortError"));
    const { result } = renderHook(() => useItineraryShare(country, "India", plan));
    await act(async () => { await result.current.share(); });
    expect(mocks.text).not.toHaveBeenCalled();
    expect(window.alert).not.toHaveBeenCalled();
    expect(result.current.status).toBe("idle");
  });

  it("falls back to native text when PDF rendering fails and reports a real text failure", async () => {
    mocks.build.mockRejectedValue(new Error("Canvas unavailable"));
    mocks.text.mockRejectedValue(new Error("Bridge failed"));
    const { result } = renderHook(() => useItineraryShare(country, "India", plan));
    await act(async () => { result.current.prefetch(); await result.current.share(); });
    expect(mocks.file).not.toHaveBeenCalled();
    expect(mocks.text).toHaveBeenCalledWith(expect.objectContaining({ title: "Trip to Norway" }));
    expect(window.alert).toHaveBeenCalledWith("Could not share. Please try again.");
    expect(result.current.status).toBe("idle");
  });

  it("handles cancellation of text-only native sharing neutrally", async () => {
    mocks.pdf = false;
    mocks.text.mockRejectedValue(new DOMException("Dismissed", "AbortError"));
    const { result } = renderHook(() => useItineraryShare(country, "India", plan));
    await act(async () => { result.current.prefetch(); await result.current.share(); });
    expect(mocks.build).not.toHaveBeenCalled();
    expect(mocks.text).toHaveBeenCalledOnce();
    expect(window.alert).not.toHaveBeenCalled();
  });

  it("shares a real file on capable browsers without falling through to text", async () => {
    mocks.native = false;
    const share = vi.fn().mockResolvedValue(undefined);
    setNav("share", share);
    setNav("canShare", () => true);
    const { result } = renderHook(() => useItineraryShare(country, "India", plan));
    await act(async () => { await result.current.share(); });
    expect(share).toHaveBeenCalledWith(expect.objectContaining({ files: [expect.any(File)] }));
    expect(share).toHaveBeenCalledOnce();
    expect(mocks.file).not.toHaveBeenCalled();
  });

  it("uses browser text sharing when file sharing is not supported", async () => {
    mocks.native = false;
    const share = vi.fn().mockResolvedValue(undefined);
    setNav("share", share);
    setNav("canShare", () => false);
    const { result } = renderHook(() => useItineraryShare(country, "India", plan));
    await act(async () => { await result.current.share(); });
    expect(share).toHaveBeenCalledWith(expect.objectContaining({ url: `${window.location.origin}/` }));
    expect(share.mock.calls[0][0]).not.toHaveProperty("files");
  });

  it.each(["false", "throw"])("never claims a failed legacy copy succeeded (%s)", async (failure) => {
    mocks.native = false;
    setNav("share", undefined);
    setNav("canShare", undefined);
    setNav("clipboard", { writeText: vi.fn().mockRejectedValue(new Error("Denied")) });
    Object.defineProperty(document, "execCommand", {
      configurable: true, value: vi.fn(() => {
        if (failure === "throw") throw new Error("Unsupported");
        return false;
      }),
    });
    const { result } = renderHook(() => useItineraryShare(country, "India", plan));
    await act(async () => { await result.current.share(); });
    expect(result.current.status).toBe("idle");
    expect(window.alert).toHaveBeenCalledWith("Could not copy. Please try sharing again.");
    expect(document.querySelector("textarea")).toBeNull();
  });
});
