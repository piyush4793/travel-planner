import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import catalogData from "../../../data/worldCatalog.json";
import type { CatalogEntry } from "../../core/types";
import { isEnabled } from "../../core/featureFlags";
import { useBackDismiss } from "../../hooks/useBackDismiss";
import { useDeviceBack } from "../../hooks/useDeviceBack";

const CATALOG = catalogData as CatalogEntry[];
const MAX_VISIBLE = 10;

type Variant = "header" | "light";
type Props = { value: string; onChange: (v: string) => void; variant?: Variant };

export default function HomeCountrySelector({ value, onChange, variant = "header" }: Props) {
  const searchable = isEnabled("searchableHomeCountry");

  if (searchable) {
    return <SearchableSelector value={value} onChange={onChange} variant={variant} />;
  }
  const staticClass = variant === "light"
    ? "flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-ink-body bg-surface-track rounded-lg border border-line"
    : "flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-white/10 rounded-full border border-white/15";
  return (
    <span
      className={staticClass}
      aria-label={`Home country: ${value}`}
    >
      📍 {value}
    </span>
  );
}

function SearchableSelector({ value, onChange, variant = "header" }: Props) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [activeIndex, setActiveIndex] = useState(-1);
  const [alignRight, setAlignRight] = useState(true);
  const ref = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const listId = "home-country-listbox";
  const deviceBack = useDeviceBack();
  const close = useCallback((restoreFocus = false) => {
    setOpen(false);
    setSearch("");
    setActiveIndex(-1);
    if (restoreFocus) triggerRef.current?.focus();
  }, []);

  // On phones and in the Android app, let device Back close the dropdown first.
  useBackDismiss(open && deviceBack, () => close(true));

  const allCountries = useMemo(
    () => CATALOG.map((c) => c.name).sort(),
    [],
  );

  const filtered = useMemo(() => {
    if (!search.trim()) return allCountries;
    const q = search.toLowerCase();
    return allCountries.filter((n) => n.toLowerCase().includes(q));
  }, [allCountries, search]);

  const visible = filtered.slice(0, MAX_VISIBLE);
  const hasMore = filtered.length > MAX_VISIBLE;

  useEffect(() => {
    if (!open) return;
    const handle = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) {
        close();
      }
    };
    document.addEventListener("mousedown", handle);
    return () => document.removeEventListener("mousedown", handle);
  }, [open, close]);

  useEffect(() => {
    if (open) {
      inputRef.current?.focus();
      setActiveIndex(-1);
    }
  }, [open]);

  // Flip the dropdown's horizontal anchor to whichever side won't clip the viewport.
  useEffect(() => {
    if (!open) return;
    const PANEL_WIDTH = 208; // min-w-52
    const measure = () => {
      const rect = ref.current?.getBoundingClientRect();
      if (!rect) return;
      const rightAlignedFits = rect.right >= PANEL_WIDTH;
      const leftAlignedFits = rect.left + PANEL_WIDTH <= window.innerWidth;
      setAlignRight(rightAlignedFits ? true : !leftAlignedFits);
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [open]);

  // Reset active index when filtered list changes
  useEffect(() => { setActiveIndex(-1); }, [filtered.length]);

  const selectCountry = (name: string) => {
    onChange(name);
    close(true);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!open) {
      if (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        setOpen(true);
      }
      return;
    }
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        setActiveIndex((i) => Math.min(i + 1, visible.length - 1));
        break;
      case "ArrowUp":
        e.preventDefault();
        setActiveIndex((i) => visible.length ? Math.max(i - 1, 0) : -1);
        break;
      case "Enter":
        e.preventDefault();
        if (activeIndex >= 0 && activeIndex < visible.length) {
          selectCountry(visible[activeIndex]);
        }
        break;
      case "Escape":
        e.preventDefault();
        close(true);
        break;
    }
  };

  // Scroll active option into view
  useEffect(() => {
    if (activeIndex < 0 || !listRef.current) return;
    const option = listRef.current.children[activeIndex] as HTMLElement | undefined;
    option?.scrollIntoView?.({ block: "nearest" });
  }, [activeIndex]);

  return (
    <div ref={ref} className="relative" onKeyDown={handleKeyDown}>
      <TriggerButton buttonRef={triggerRef} value={value} open={open} variant={variant} onClick={() => setOpen((o) => !o)} />
      {open && (
        <div className={`absolute ${alignRight ? "right-0" : "left-0"} top-full mt-1 bg-surface-1 rounded-xl shadow-xl border border-line z-50 min-w-52 max-w-[calc(100vw-1rem)] overflow-hidden`}>
          <div className="p-2 border-b border-line">
            <input
              ref={inputRef}
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search countries…"
              aria-label="Search home countries"
              className="focus-ring min-h-[32px] w-full px-2.5 py-1.5 text-xs rounded-lg border border-line bg-surface-2 focus:bg-surface-1 focus:border-brand-300 transition-colors"
              role="combobox"
              aria-expanded={true}
              aria-controls={listId}
              aria-activedescendant={activeIndex >= 0 ? `hc-opt-${activeIndex}` : undefined}
              aria-autocomplete="list"
            />
          </div>
          <div ref={listRef} className="max-h-[280px] overflow-y-auto py-1" role="listbox" id={listId}>
            {visible.map((c, i) => (
              <CountryOption
                key={c}
                id={`hc-opt-${i}`}
                name={c}
                selected={c === value}
                active={i === activeIndex}
                onClick={() => selectCountry(c)}
              />
            ))}
            {hasMore && (
              <div className="px-3 py-1.5 text-[10px] text-ink-3 text-center">
                {filtered.length - MAX_VISIBLE} more — type to narrow
              </div>
            )}
            {filtered.length === 0 && (
              <div className="px-3 py-3 text-xs text-ink-3 text-center">
                No countries match "{search}"
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function TriggerButton({ buttonRef, value, open, variant = "header", onClick }: { buttonRef: React.RefObject<HTMLButtonElement>; value: string; open: boolean; variant?: Variant; onClick: () => void }) {
  const cls = variant === "light"
    ? "flex items-center gap-1 px-2.5 py-1.5 bg-surface-track hover:bg-line rounded-lg text-xs font-semibold transition-colors border border-line text-ink-body focus-ring"
    : "flex items-center gap-1 px-2.5 py-1.5 bg-white/15 hover:bg-white/25 rounded-full text-xs font-semibold transition-colors border border-white/20 text-white focus-ring";
  const chevronCls = variant === "light" ? "text-ink-3" : "text-white/60";
  return (
    <button
      ref={buttonRef}
      type="button"
      onClick={onClick}
      className={`min-h-[32px] min-w-[32px] ${cls}`}
      aria-expanded={open}
      aria-haspopup="listbox"
      aria-label={`Home country: ${value}`}
    >
      📍 {value}
      <span className={`${chevronCls} text-[10px] transition-transform inline-block ${open ? "rotate-180" : ""}`}>▾</span>
    </button>
  );
}

function CountryOption({ id, name, selected, active, onClick }: { id: string; name: string; selected: boolean; active: boolean; onClick: () => void }) {
  return (
    <button
      id={id}
      role="option"
      aria-selected={selected}
      onClick={onClick}
      className={`w-full text-left px-3 py-2 min-h-[36px] text-xs transition-colors focus-ring ${
        active ? "bg-brand-50 text-brand-700" :
        selected ? "text-brand-600 font-bold bg-brand-50/50" : "text-ink-body hover:bg-surface-2"
      }`}
    >
      {selected ? "✓ " : "  "}{name}
    </button>
  );
}
