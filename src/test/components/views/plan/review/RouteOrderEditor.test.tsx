import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import RouteOrderEditor from "@/components/views/plan/review/RouteOrderEditor";

const stops = [{ name: "Japan" }, { name: "Thailand" }, { name: "France" }];
const originalHitTest = Object.getOwnPropertyDescriptor(document, "elementFromPoint");
const hitTest = vi.fn();

function props() {
  return {
    stops, anchorName: "Japan", onSetAnchor: vi.fn(), onReorder: vi.fn(),
    onAutoArrange: vi.fn(), canAutoArrange: true,
  };
}

function grip(name: string) {
  return screen.getByRole("button", { name: new RegExp(`^Reorder ${name},`) });
}

describe("RouteOrderEditor input lifecycle", () => {
  beforeEach(() => {
    hitTest.mockReset();
    Object.defineProperty(document, "elementFromPoint", { configurable: true, value: hitTest });
    vi.stubGlobal("PointerEvent", class extends MouseEvent {
      readonly pointerId: number;
      readonly pointerType: string;
      constructor(type: string, init: PointerEventInit = {}) {
        super(type, init);
        this.pointerId = init.pointerId ?? 1;
        this.pointerType = init.pointerType ?? "mouse";
      }
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    if (originalHitTest) Object.defineProperty(document, "elementFromPoint", originalHitTest);
    else Reflect.deleteProperty(document, "elementFromPoint");
  });

  it("supports bounded keyboard moves and keeps focus on the moved country", () => {
    const p = props();
    const { rerender } = render(<RouteOrderEditor {...p} />);
    fireEvent.keyDown(grip("Japan"), { key: "ArrowUp" });
    fireEvent.keyDown(grip("France"), { key: "ArrowDown" });
    fireEvent.keyDown(grip("Japan"), { key: "Home" });
    expect(p.onReorder).not.toHaveBeenCalled();

    grip("Japan").focus();
    fireEvent.keyDown(grip("Japan"), { key: "ArrowDown" });
    expect(p.onReorder).toHaveBeenLastCalledWith(0, 1);
    rerender(<RouteOrderEditor {...p} stops={[stops[1], stops[0], stops[2]]} />);
    expect(grip("Japan")).toHaveFocus();
    expect(grip("Japan")).toHaveAccessibleName(/position 2 of 3/);
    fireEvent.keyDown(grip("Japan"), { key: "ArrowUp" });
    expect(p.onReorder).toHaveBeenLastCalledWith(1, 0);
  });

  it("commits a captured mouse drag once, only on release", () => {
    const p = props();
    render(<RouteOrderEditor {...p} />);
    const handle = grip("Japan");
    handle.setPointerCapture = vi.fn();
    handle.releasePointerCapture = vi.fn();
    hitTest.mockReturnValue(grip("France"));
    fireEvent.pointerDown(handle, { button: 0, pointerId: 7 });
    fireEvent.pointerMove(handle, { clientX: 20, clientY: 100, pointerId: 7 });
    expect(p.onReorder).not.toHaveBeenCalled();
    fireEvent.pointerUp(handle, { pointerId: 7 });

    expect(handle.setPointerCapture).toHaveBeenCalledWith(7);
    expect(handle.releasePointerCapture).toHaveBeenCalledWith(7);
    expect(p.onReorder).toHaveBeenCalledExactlyOnceWith(0, 2);
    fireEvent.pointerMove(handle);
    fireEvent.pointerUp(handle);
    expect(p.onReorder).toHaveBeenCalledTimes(1);
  });

  it("cancels a touch drag without applying the hovered route order", () => {
    const p = props();
    render(<RouteOrderEditor {...p} />);
    const handle = grip("Japan");
    handle.releasePointerCapture = vi.fn();
    hitTest.mockReturnValue(grip("Thailand"));
    fireEvent.pointerDown(handle, { pointerType: "touch", button: 0, pointerId: 9 });
    fireEvent.pointerMove(handle, { pointerType: "touch", pointerId: 9 });
    fireEvent.pointerCancel(handle, { pointerType: "touch", pointerId: 9 });
    fireEvent.pointerUp(handle, { pointerType: "touch", pointerId: 9 });

    expect(p.onReorder).not.toHaveBeenCalled();
    expect(handle.releasePointerCapture).toHaveBeenCalledExactlyOnceWith(9);
    expect(grip("Japan")).toHaveAccessibleName(/position 1 of 3/);
  });

  it("ignores secondary mouse input and hits outside its own route list", () => {
    const p = props();
    render(<><RouteOrderEditor {...p} /><ul><li data-order-index="1">Other list</li></ul></>);
    const handle = grip("Japan");
    fireEvent.pointerDown(handle, { pointerType: "mouse", button: 2 });
    fireEvent.pointerMove(handle);
    fireEvent.pointerUp(handle);
    expect(hitTest).not.toHaveBeenCalled();

    fireEvent.pointerDown(handle, { button: 0 });
    hitTest.mockReturnValue(null);
    fireEvent.pointerMove(handle);
    hitTest.mockReturnValue(document.body);
    fireEvent.pointerMove(handle);
    hitTest.mockReturnValue(screen.getByText("Other list"));
    fireEvent.pointerMove(handle);
    fireEvent.pointerUp(handle);
    expect(p.onReorder).not.toHaveBeenCalled();
  });

  it("wires anchor and auto-arrange actions while hiding unavailable auto-arrangement", () => {
    const p = props();
    const { rerender } = render(<RouteOrderEditor {...p} flagFor={() => "🏠"} />);
    fireEvent.click(screen.getByRole("button", { name: "Make Thailand the anchor" }));
    fireEvent.click(screen.getByRole("button", { name: /Auto-arrange from anchor/ }));
    expect(p.onSetAnchor).toHaveBeenCalledExactlyOnceWith("Thailand");
    expect(p.onAutoArrange).toHaveBeenCalledTimes(1);
    rerender(<RouteOrderEditor {...p} canAutoArrange={false} />);
    expect(screen.queryByRole("button", { name: /Auto-arrange from anchor/ })).not.toBeInTheDocument();
  });
});
