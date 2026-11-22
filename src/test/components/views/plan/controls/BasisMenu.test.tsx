import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import BasisMenu from "@/components/views/plan/controls/BasisMenu";

describe("BasisMenu", () => {
  it("shows the active basis and switches on selection", () => {
    const setBasis = vi.fn();
    render(<BasisMenu basis="couple" setBasis={setBasis} />);
    fireEvent.click(screen.getByRole("button", { name: /Who's going/i }));
    fireEvent.click(screen.getByRole("menuitemradio", { name: /Family/i }));
    expect(setBasis).toHaveBeenCalledWith("family4");
  });

  it("marks the active option as checked", () => {
    render(<BasisMenu basis="solo" setBasis={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /Who's going/i }));
    expect(screen.getByRole("menuitemradio", { name: /Solo/i })).toHaveAttribute("aria-checked", "true");
  });

  it("opens above a low desktop trigger and bounds the scrollable menu to the viewport", () => {
    render(<BasisMenu basis="solo" setBasis={vi.fn()} />);
    const trigger = screen.getByRole("button", { name: /Who's going/i });
    const top = window.innerHeight - 60;
    vi.spyOn(trigger, "getBoundingClientRect").mockReturnValue({ top, bottom: top + 40, left: 12, right: 112, width: 100, height: 40 } as DOMRect);
    fireEvent.click(trigger);
    const panel = screen.getByRole("menu").parentElement!;
    expect(panel.style.top).toBe("");
    expect(parseFloat(panel.style.bottom)).toBeGreaterThan(0);
    expect(parseFloat(panel.style.maxHeight)).toBeLessThanOrEqual(top);
    expect(panel).toHaveClass("overflow-y-auto");
    fireEvent.mouseDown(panel);
    expect(screen.getByRole("menu")).toBeInTheDocument();
  });

  it("prefixes a labelled hint when requested", () => {
    render(<BasisMenu basis="couple" setBasis={vi.fn()} labelled />);
    expect(screen.getByText("Who's going")).toBeInTheDocument();
  });

  it("collapses to an icon-only trigger while keeping the basis in its accessible name", () => {
    render(<BasisMenu basis="couple" setBasis={vi.fn()} iconOnly />);
    const trigger = screen.getByRole("button", { name: /Who's going/i });
    // The visible label text is dropped, but the party size stays announced.
    expect(trigger).toHaveAccessibleName("Who's going — Couple");
    expect(trigger).not.toHaveTextContent("Couple");
    // Still a working menu button.
    fireEvent.click(trigger);
    expect(screen.getByRole("menuitemradio", { name: /Solo/i })).toBeInTheDocument();
  });
});
