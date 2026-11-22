import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useState } from "react";
import TripVersionsBar from "@/components/views/plan/review/TripVersionsBar";
import type { CustomTripVersion } from "@/core/utils/tripVersions";
import { tripStructure } from "@/core/utils/tripRefinement";

const stops = [{ name: "Norway", plan: { duration: "1 day", costPerPerson: "", note: "", days: [{ label: "Day 1 — Oslo", activities: ["Walk"] }] } }];
const version: CustomTripVersion = { id: "v1", name: "Car-free", structure: tripStructure(stops), createdAt: "", updatedAt: "", stops };

function openManager() {
  fireEvent.click(screen.getByRole("button", { name: "Trip version" }));
  fireEvent.click(screen.getByRole("menuitem", { name: "Manage versions" }));
}

describe("custom version management", () => {
  it("selects System Trip, renames and confirms deletion", async () => {
    const onSelect = vi.fn(() => ({ ok: true as const }));
    const onRename = vi.fn(() => ({ ok: true as const }));
    const onRemove = vi.fn(() => ({ ok: true as const }));
    render(<TripVersionsBar versions={[version]} activeId="v1" structure={version.structure} onSelect={onSelect} onRename={onRename} onRemove={onRemove} />);
    fireEvent.click(screen.getByRole("button", { name: "Trip version" }));
    fireEvent.click(screen.getByRole("menuitemradio", { name: /^System Trip/ }));
    expect(onSelect).toHaveBeenCalledWith(null);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Trip version" })).toHaveFocus();
    openManager();
    fireEvent.change(screen.getByLabelText("Name for Car-free"), { target: { value: "Rainy day" } });
    fireEvent.click(screen.getByRole("button", { name: "Save name" }));
    expect(onRename).toHaveBeenCalledWith(version, "Rainy day");
    fireEvent.click(screen.getByRole("button", { name: "Delete Car-free" }));
    const confirm = screen.getByRole("alertdialog", { name: "Delete custom version?" });
    fireEvent.click(within(confirm).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(onRemove).toHaveBeenCalledWith("v1"));
  });

  it("keeps incompatible versions visible but unavailable for selection", () => {
    const onSelect = vi.fn(() => ({ ok: false as const, error: "Could not persist" }));
    render(<TripVersionsBar versions={[version]} structure="changed" onSelect={onSelect} onRename={() => ({ ok: true })} onRemove={() => ({ ok: true })} />);
    fireEvent.click(screen.getByRole("button", { name: "Trip version" }));
    const incompatible = screen.getByRole("menuitemradio", { name: /Car-free.*Earlier day\/city settings/ });
    expect(incompatible).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(incompatible);
    expect(onSelect).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("menuitemradio", { name: /^System Trip/ }));
    expect(screen.getByRole("alert")).toHaveTextContent("Could not persist");
    expect(screen.getByRole("menu")).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: "Trip version" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("marks the active custom trip and supports keyboard selection without a native dropdown", () => {
    const onSelect = vi.fn(() => ({ ok: true as const }));
    render(<TripVersionsBar versions={[version]} activeId="v1" structure={version.structure} onSelect={onSelect} onRename={() => ({ ok: true })} onRemove={() => ({ ok: true })} />);
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    const trigger = screen.getByRole("button", { name: "Trip version" });
    expect(trigger).toHaveTextContent("Car-free");
    fireEvent.click(trigger);
    const current = screen.getByRole("menuitemradio", { name: /^Car-free/ });
    expect(current).toHaveAttribute("aria-checked", "true");
    current.focus();
    fireEvent.keyDown(current, { key: "Home" });
    const system = screen.getByRole("menuitemradio", { name: /^System Trip/ });
    expect(system).toHaveFocus();
    fireEvent.click(system);
    expect(onSelect).toHaveBeenCalledWith(null);
    expect(trigger).toHaveFocus();
  });

  it("uses a focus-trapped, scroll-locking mobile sheet and restores focus on dismissal", () => {
    const matchMedia = window.matchMedia;
    window.matchMedia = (query) => ({ ...matchMedia(query), matches: false });
    try {
      render(<TripVersionsBar versions={[version]} structure={version.structure} onSelect={() => ({ ok: true })} onRename={() => ({ ok: true })} onRemove={() => ({ ok: true })} />);
      const trigger = screen.getByRole("button", { name: "Trip version" });
      fireEvent.click(trigger);
      const drawer = screen.getByRole("dialog", { name: "Trip version" });
      expect(document.body.style.overflow).toBe("hidden");
      const first = within(drawer).getByRole("button", { name: "Close" });
      const last = within(drawer).getByRole("menuitem", { name: "Manage versions" });
      last.focus();
      fireEvent.keyDown(last, { key: "Tab" });
      expect(first).toHaveFocus();
      fireEvent.keyDown(first, { key: "Tab", shiftKey: true });
      expect(last).toHaveFocus();
      fireEvent.keyDown(document, { key: "Escape" });
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(document.body.style.overflow).not.toBe("hidden");
      expect(trigger).toHaveFocus();
    } finally { window.matchMedia = matchMedia; }
  });

  it("cancels only the deletion on Escape and restores focus after deletion, including the last row", async () => {
    function Harness() {
      const [versions, setVersions] = useState([version, { ...version, id: "v2", name: "Relaxed" }]);
      return <div data-trip-review-workspace tabIndex={-1} aria-label="Trip itinerary"><TripVersionsBar versions={versions} structure={version.structure} onSelect={() => ({ ok: true })} onRename={() => ({ ok: true })} onRemove={(id) => { setVersions((current) => current.filter((v) => v.id !== id)); return { ok: true }; }} /></div>;
    }
    render(<Harness />);
    openManager();
    fireEvent.change(screen.getByLabelText("Name for Relaxed"), { target: { value: "Unsaved rename" } });
    fireEvent.click(screen.getByRole("button", { name: "Delete Car-free" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus());
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.getByRole("dialog", { name: "Manage custom versions" })).toBeInTheDocument();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Name for Relaxed")).toHaveValue("Unsaved rename");
    await waitFor(() => expect(screen.getByRole("button", { name: "Delete Car-free" })).toHaveFocus());
    fireEvent.click(screen.getByRole("button", { name: "Delete Car-free" }));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Close" })).toHaveFocus());
    fireEvent.click(screen.getByRole("button", { name: "Delete Relaxed" }));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(screen.getByLabelText("Trip itinerary")).toHaveFocus());
    expect(screen.queryByLabelText("Trip version")).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Manage versions" })).not.toBeInTheDocument();
  });

  it("does not show an empty System Trip selector before any custom version exists", () => {
    const { container } = render(<TripVersionsBar versions={[]} structure={version.structure} onSelect={() => ({ ok: true })} onRename={() => ({ ok: true })} onRemove={() => ({ ok: true })} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("keeps the complete selected name accessible and returns focus to the picker after management", async () => {
    const name = "A relaxed public transport route with plenty of lunch breaks";
    render(<TripVersionsBar versions={[{ ...version, name }]} activeId="v1" structure={version.structure} onSelect={() => ({ ok: true })} onRename={() => ({ ok: true })} onRemove={() => ({ ok: true })} />);
    const picker = screen.getByRole("button", { name: "Trip version" });
    expect(picker).toHaveAccessibleDescription(name);
    expect(picker).toHaveAttribute("title", name);
    expect(screen.queryByRole("button", { name: "Manage versions" })).not.toBeInTheDocument();
    openManager();
    expect(screen.getByLabelText(`Name for ${name}`)).toHaveValue(name);
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(picker).toHaveFocus());
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });
});
