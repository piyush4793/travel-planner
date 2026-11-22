import { useState, useRef, useEffect, useCallback, useId, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { useBackDismiss } from "@/hooks/useBackDismiss";
import { useBreakpoint } from "@/hooks/useBreakpoint";
import { SheetGrip, SheetCloseButton } from "./sheetChrome";
import ModalShell from "@/components/shared/ModalShell";

type Props = {
  /** Trigger button content (label / flag / caret handled by caller). */
  trigger: ReactNode;
  ariaLabel: string;
  /** Preferred menu width in px; clamped to the viewport. */
  width?: number;
  triggerClassName?: string;
  /** Heading for the mobile bottom-sheet (defaults to {@link ariaLabel}). */
  title?: string;
  /** Small glyph shown in the mobile sheet's header tile. */
  icon?: ReactNode;
  onOpen?: () => void;
  description?: string;
  triggerRef?: RefObject<HTMLButtonElement>;
  children: (close: () => void) => ReactNode;
};

/**
 * Theme-matched, portal-based menu for the Plan surface — shared by the country
 * switcher, sort control and basis picker so all behave identically. Two
 * responsive presentations behind one API: an edge-aware anchored dropdown on
 * tablet/desktop (viewport collision, outside-click close) and a branded
 * bottom-sheet with a dimming scrim on mobile — mirroring the sheet pattern used
 * by every other Plan overlay so a menu never floats over undimmed content.
 * Shared across both: Escape + mobile Back close, focus into the panel, and WAI
 * roving keyboard navigation. Portalled to `document.body` so it is never
 * clipped by an `overflow-hidden` ancestor.
 */
export default function PlanMenu({ trigger, ariaLabel, width = 260, triggerClassName, title, icon, onOpen, description, triggerRef, children }: Props) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top?: number; bottom?: number; left: number; width: number; maxHeight: number }>({ top: 0, left: 0, width, maxHeight: 0 });
  const internalRef = useRef<HTMLButtonElement>(null);
  const btnRef = triggerRef ?? internalRef;
  const descriptionId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const bp = useBreakpoint();
  const isMobile = bp === "mobile";

  const close = useCallback(() => {
    setOpen(false);
    btnRef.current?.focus();
  }, [btnRef]);

  useBackDismiss(open && !isMobile, close);

  const place = useCallback(() => {
    const r = btnRef.current?.getBoundingClientRect();
    if (!r) return;
    const w = Math.min(width, window.innerWidth - 24);
    let left = r.left;
    if (left + w > window.innerWidth - 12) left = window.innerWidth - w - 12;
    if (left < 12) left = 12;
    const below = Math.max(0, window.innerHeight - r.bottom - 12);
    const above = Math.max(0, r.top - 12);
    const flip = below < 340 && above > below;
    setPos({ left, width: w, maxHeight: flip ? above : below, ...(flip ? { bottom: window.innerHeight - r.top + 6 } : { top: r.bottom + 6 }) });
  }, [width]);

  function toggle() {
    if (!open) onOpen?.();
    if (!open && !isMobile) place();
    setOpen((o) => !o);
  }

  // Roving keyboard navigation for the menu items (WAI-ARIA menu pattern), shared
  // by every PlanMenu consumer so the country switcher and basis menu behave
  // identically. Items are real buttons (Tab-reachable); arrows/Home/End move
  // focus without leaving the open menu.
  const onPanelKey = useCallback((e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
    const items = Array.from(
      panelRef.current?.querySelectorAll<HTMLElement>('[role="menuitemradio"],[role="menuitem"],button') ?? [],
    );
    if (items.length === 0) return;
    e.preventDefault();
    const idx = items.indexOf(document.activeElement as HTMLElement);
    const next =
      e.key === "Home" ? 0
      : e.key === "End" ? items.length - 1
      : e.key === "ArrowDown" ? (idx + 1 + items.length) % items.length
      : (idx - 1 + items.length) % items.length;
    items[next]?.focus();
  }, []);

  useEffect(() => {
    if (!open) return;
    const raf = requestAnimationFrame(() => {
      const selected = panelRef.current?.querySelector<HTMLElement>('[aria-checked="true"]');
      (selected ?? panelRef.current?.querySelector<HTMLElement>('[role="menuitemradio"], button, [tabindex]'))?.focus();
    });
    if (isMobile) return () => cancelAnimationFrame(raf);
    place();
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") { setOpen(false); btnRef.current?.focus(); }
    }
    document.addEventListener("keydown", onKey);
    // Outside-click dismiss + reflow only apply to the anchored desktop dropdown;
    // the mobile sheet is dismissed by its scrim and Back button instead.
    function onDown(e: MouseEvent) {
      if (!btnRef.current?.contains(e.target as Node) && !popupRef.current?.contains(e.target as Node)) setOpen(false);
    }
    const onReflow = () => place();
    document.addEventListener("mousedown", onDown);
    window.addEventListener("resize", onReflow);
    window.addEventListener("scroll", onReflow, true);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("resize", onReflow);
      window.removeEventListener("scroll", onReflow, true);
    };
  }, [open, isMobile, place]);

  const menuItems = (
    <div ref={panelRef} role="menu" aria-label={ariaLabel} onKeyDown={onPanelKey}>
      {children(close)}
    </div>
  );

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        onClick={toggle}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={ariaLabel}
        aria-describedby={description ? descriptionId : undefined}
        title={description}
        className={triggerClassName}
      >
        {trigger}
        {description && <span id={descriptionId} className="sr-only">{description}</span>}
      </button>

      {open && isMobile && (
        <ModalShell open onClose={close} label={ariaLabel} returnFocusRef={btnRef} backdropClassName="bg-black/40" className="relative flex max-h-[70vh] supports-[height:100dvh]:max-h-[70dvh] w-full flex-col self-end overflow-hidden rounded-t-3xl border-t border-brand-100 bg-surface-1 shadow-2xl safe-bottom motion-safe:animate-[slideUp_0.2s_ease-out]">
            <SheetGrip />
            <div className="flex shrink-0 items-center gap-2.5 border-b border-brand-100 bg-gradient-to-b from-brand-50 to-white px-4 py-3">
              {icon != null && (
                <span
                  aria-hidden="true"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-surface-1 text-base shadow-sm ring-1 ring-brand-100"
                >
                  {icon}
                </span>
              )}
              <h3 className="min-w-0 flex-1 font-display text-[15px] font-bold leading-tight tracking-tight text-brand-950">
                {title ?? ariaLabel}
              </h3>
              <SheetCloseButton onClick={close} />
            </div>
            <div className="min-h-0 overflow-y-auto pb-4">{menuItems}</div>
        </ModalShell>
      )}

      {open && !isMobile && createPortal(
        <div
          ref={popupRef}
          style={{ position: "fixed", top: pos.top, bottom: pos.bottom, left: pos.left, width: pos.width, maxHeight: pos.maxHeight, zIndex: 99999 }}
          className="overflow-y-auto overscroll-contain rounded-2xl border border-line bg-surface-1 shadow-xl motion-safe:animate-[fadeInUp_0.12s_ease-out]"
        >
          {menuItems}
        </div>,
        document.body,
      )}
    </>
  );
}
