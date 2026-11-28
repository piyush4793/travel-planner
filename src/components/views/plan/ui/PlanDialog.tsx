import type { ReactNode, Ref } from "react";
import ModalShell from "@/components/shared/ModalShell";
import { SheetCloseButton, SheetGrip } from "./sheetChrome";
import { useBackDismiss } from "@/hooks/useBackDismiss";
import { useDeviceBack } from "@/hooks/useDeviceBack";

const ACTION = "focus-ring-emerald inline-flex min-h-[44px] items-center justify-center rounded-xl border px-3 py-2 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50";
export const PLAN_BUTTON = `${ACTION} border-line-strong bg-surface-1 text-brand-800 hover:bg-brand-50`;
export const PLAN_PRIMARY_BUTTON = `${ACTION} border-brand-700 bg-brand-700 text-white hover:bg-brand-800`;
export const PLAN_DANGER_BUTTON = `${ACTION} border-red-600 bg-red-600 text-white hover:bg-red-700`;
export const PLAN_FIELD = "focus-ring-emerald min-h-[44px] w-full rounded-xl border border-line-strong bg-surface-1 px-3 py-2.5 text-base text-ink-1 placeholder:text-ink-4 md:text-sm";

export default function PlanDialog({ children, label, onClose, wide = false, role, describedBy }: {
  children: ReactNode;
  label: string;
  onClose: () => void;
  wide?: boolean;
  role?: "dialog" | "alertdialog";
  describedBy?: string;
}) {
  // ModalShell owns device Back where it applies; elsewhere (desktop web) this
  // guard keeps an open dialog from staying over a planner step changed by Back.
  useBackDismiss(!useDeviceBack(), onClose);
  return (
    <ModalShell
      open
      onClose={onClose}
      label={label}
      role={role}
      describedBy={describedBy}
      backdropClassName="bg-black/40 backdrop-blur-sm"
      className={`safe-bottom relative flex w-full flex-col self-end overflow-hidden rounded-t-3xl border-t border-brand-100 bg-surface-1 text-ink-1 shadow-2xl focus:outline-none motion-safe:animate-[slideUp_0.2s_ease-out] md:self-auto md:rounded-2xl md:border md:max-w-[calc(100vw-2rem)] md:motion-safe:animate-[scaleIn_0.18s_ease-out] ${wide ? "max-h-[92vh] supports-[height:100dvh]:max-h-[92dvh] md:w-[768px]" : "max-h-[85vh] supports-[height:100dvh]:max-h-[85dvh] md:w-[576px]"}`}
    >
      <div className="md:hidden"><SheetGrip /></div>
      {children}
    </ModalShell>
  );
}

export function PlanDialogHeader({ title, subtitle, detail, onClose, closeLabel = "Close", titleRef, closeRef }: {
  title: string;
  subtitle?: string;
  detail?: string;
  onClose: () => void;
  closeLabel?: string;
  titleRef?: Ref<HTMLHeadingElement>;
  closeRef?: Ref<HTMLButtonElement>;
}) {
  return (
    <header className="flex shrink-0 items-center gap-3 border-b border-brand-100 bg-gradient-to-b from-brand-50 to-white px-4 py-3 md:px-5 md:py-4">
      <div className="min-w-0 flex-1">
        <h2 ref={titleRef} tabIndex={-1} className="focus-ring-emerald rounded font-display text-lg font-bold text-brand-950">{title}</h2>
        {subtitle && <p className="mt-1 truncate text-xs text-brand-700" title={subtitle}>{subtitle}</p>}
        {detail && <p className="mt-1 truncate text-[11px] text-ink-3" title={detail}>{detail}</p>}
      </div>
      <SheetCloseButton buttonRef={closeRef} onClick={onClose} label={closeLabel} />
    </header>
  );
}
