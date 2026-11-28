import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import HomeCountrySelector from "@/components/shared/HomeCountrySelector.tsx";

const { isEnabledMock } = vi.hoisted(() => ({
  isEnabledMock: vi.fn(),
}));

vi.mock("@/core/featureFlags.ts", () => ({
  isEnabled: isEnabledMock,
}));

describe("HomeCountrySelector", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("moves through options with the keyboard, selects and returns focus", () => {
    isEnabledMock.mockReturnValue(true);
    const onChange = vi.fn();
    render(<HomeCountrySelector value="India" variant="light" onChange={onChange} />);
    const trigger = screen.getByRole("button", { name: "Home country: India" });
    fireEvent.keyDown(trigger, { key: "x" });
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    fireEvent.keyDown(trigger, { key: "ArrowDown" });
    const input = screen.getByRole("combobox");
    expect(input).toHaveFocus();
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "ArrowUp" });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(onChange).toHaveBeenCalledExactlyOnceWith("Afghanistan");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it.each(["Enter", " "])("opens on %j and Escape clears the query and restores the trigger", (key) => {
    isEnabledMock.mockReturnValue(true);
    render(<HomeCountrySelector value="India" onChange={vi.fn()} />);
    const trigger = screen.getByRole("button", { name: "Home country: India" });
    fireEvent.keyDown(trigger, { key });
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "Japan" } });
    fireEvent.keyDown(screen.getByRole("combobox"), { key: "Escape" });

    expect(trigger).toHaveFocus();
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(trigger);
    expect(screen.getByRole("combobox")).toHaveValue("");
  });

  it("never exposes a nonexistent active option when an empty search receives arrow keys", () => {
    isEnabledMock.mockReturnValue(true);
    const onChange = vi.fn();
    render(<HomeCountrySelector value="India" onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: "Home country: India" }));
    const input = screen.getByRole("combobox");
    fireEvent.change(input, { target: { value: "no-country-has-this-name" } });
    fireEvent.keyDown(input, { key: "ArrowUp" });
    expect(input).not.toHaveAttribute("aria-activedescendant");
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.queryByRole("option")).not.toBeInTheDocument();
    expect(screen.getByText(/No countries match/)).toBeInTheDocument();
  });

  it("keeps inside clicks open, marks the selected result and clears after an outside click", () => {
    isEnabledMock.mockReturnValue(true);
    render(<HomeCountrySelector value="India" onChange={vi.fn()} />);
    const trigger = screen.getByRole("button", { name: "Home country: India" });
    fireEvent.click(trigger);
    const input = screen.getByRole("combobox");
    fireEvent.change(input, { target: { value: "India" } });
    fireEvent.mouseDown(input);
    expect(screen.getByRole("option", { name: /India/ })).toHaveAttribute("aria-selected", "true");
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    fireEvent.click(trigger);
    expect(screen.getByRole("combobox")).toHaveValue("");
  });

  it("repositions its horizontal anchor when the viewport becomes constrained", () => {
    isEnabledMock.mockReturnValue(true);
    const rect = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect");
    rect.mockReturnValue({ left: 0, right: 100 } as DOMRect);
    vi.stubGlobal("innerWidth", 375);
    render(<HomeCountrySelector value="India" onChange={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Home country: India" }));
    const popup = screen.getByRole("listbox").parentElement;
    expect(popup).toHaveClass("left-0");
    rect.mockReturnValue({ left: 300, right: 500 } as DOMRect);
    fireEvent.resize(window);
    expect(popup).toHaveClass("right-0");
    vi.stubGlobal("innerWidth", 100);
    rect.mockReturnValue({ left: 30, right: 60 } as DOMRect);
    fireEvent.resize(window);
    expect(popup).toHaveClass("right-0");
  });

  it("renders compact static pill when searchable selector is disabled", () => {
    isEnabledMock.mockReturnValue(false);

    render(<HomeCountrySelector value="India" onChange={vi.fn()} />);

    expect(screen.getByText("📍 India")).toBeInTheDocument();
    expect(screen.queryByPlaceholderText("Search countries…")).not.toBeInTheDocument();
  });

  it("supports searchable selection flow when flag is enabled", async () => {
    isEnabledMock.mockReturnValue(true);
    const user = userEvent.setup();
    const onChange = vi.fn();

    render(<HomeCountrySelector value="India" onChange={onChange} />);

    await user.click(screen.getByRole("button", { name: /India/ }));
    const input = screen.getByPlaceholderText("Search countries…");
    await user.type(input, "jap");
    await user.click(screen.getByRole("option", { name: /Japan/i }));

    expect(onChange).toHaveBeenCalledWith("Japan");
    expect(screen.queryByPlaceholderText("Search countries…")).not.toBeInTheDocument();
  });
});
