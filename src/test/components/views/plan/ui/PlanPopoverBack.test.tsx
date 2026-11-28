import { fireEvent, render, screen } from "@testing-library/react";
import PlanPopover from "@/components/views/plan/ui/PlanPopover";
import { useBackDismiss } from "@/hooks/useBackDismiss";
import { useBreakpoint } from "@/hooks/useBreakpoint";
import { isNativeApp } from "@/core/platform/runtime";

vi.mock("@/hooks/useBreakpoint", () => ({ useBreakpoint: vi.fn(() => "mobile") }));
vi.mock("@/core/platform/runtime", () => ({ isNativeApp: vi.fn(() => false) }));

function Wizard({ stepBack }: { stepBack: () => void }) {
  useBackDismiss(true, stepBack, true);
  return (
    <PlanPopover title="Route order" triggerLabel="Route order">
      {() => <span>Norway, Denmark</span>}
    </PlanPopover>
  );
}

describe("PlanPopover device Back", () => {
  // Make the shared back-stack's own history rewinds synchronous, like a browser
  // that has already processed them, so each test starts from a clean stack.
  beforeEach(() => {
    vi.spyOn(window.history, "back").mockImplementation(() => {
      window.history.replaceState(null, "");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
  });
  afterEach(() => vi.restoreAllMocks());

  it.each([
    ["a phone browser", "mobile", false],
    ["the Android app on a tablet", "tablet", true],
  ] as const)("closes the open popover before the wizard steps back in %s", (_label, bp, native) => {
    vi.mocked(useBreakpoint).mockReturnValue(bp);
    vi.mocked(isNativeApp).mockReturnValue(native);
    const stepBack = vi.fn();
    const view = render(<Wizard stepBack={stepBack} />);

    fireEvent.click(screen.getByRole("button", { name: "Route order" }));
    expect(screen.getByText("Norway, Denmark")).toBeVisible();

    fireEvent.popState(window);
    expect(screen.queryByText("Norway, Denmark")).not.toBeInTheDocument();
    expect(stepBack).not.toHaveBeenCalled();

    fireEvent.popState(window);
    expect(stepBack).toHaveBeenCalledOnce();
    view.unmount();
  });

  it("leaves desktop web Back to the wizard (unchanged web behaviour)", () => {
    vi.mocked(useBreakpoint).mockReturnValue("desktop");
    vi.mocked(isNativeApp).mockReturnValue(false);
    const stepBack = vi.fn();
    const view = render(<Wizard stepBack={stepBack} />);
    fireEvent.click(screen.getByRole("button", { name: "Route order" }));

    fireEvent.popState(window);
    expect(stepBack).toHaveBeenCalledOnce();
    view.unmount();
  });
});
