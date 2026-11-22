import { useEffect, useRef, useState } from "react";
import PlanMenu from "../ui/PlanMenu";
import PlanDialog, { PlanDialogHeader, PLAN_BUTTON, PLAN_DANGER_BUTTON, PLAN_FIELD } from "../ui/PlanDialog";
import { isCompatibleTripVersion, type CustomTripVersion } from "@/core/utils/tripVersions";
import { MAX_CUSTOM_TRIPS, type VersionWriteResult } from "@/core/utils/tripRefinement";

type Props = {
  versions: CustomTripVersion[];
  activeId?: string;
  structure: string;
  onSelect: (id: string | null) => VersionWriteResult;
  onRename: (version: CustomTripVersion, name: string) => VersionWriteResult;
  onRemove: (id: string) => VersionWriteResult;
};

export default function TripVersionsBar({ versions, activeId, structure, onSelect, onRename, onRemove }: Props) {
  const [managing, setManaging] = useState(false);
  const [error, setError] = useState("");
  const [selectionError, setSelectionError] = useState("");
  const [pendingDelete, setPendingDelete] = useState<CustomTripVersion | null>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const pickerRef = useRef<HTMLButtonElement>(null);
  const deleteFocusId = useRef<string | null>(null);
  const deleteButtons = useRef(new Map<string, HTMLButtonElement>());
  const editedNames = useRef(new Map<string, string>());
  const report = (result: VersionWriteResult) => setError(result.ok ? "" : result.error);
  useEffect(() => {
    if (!managing) return;
    if (!versions.length) {
      setPendingDelete(null);
      setManaging(false);
      requestAnimationFrame(() => returnFocusRef.current?.focus());
    } else {
      const deleteButton = deleteFocusId.current ? deleteButtons.current.get(deleteFocusId.current) : null;
      (pendingDelete ? cancelRef.current : deleteButton ?? closeRef.current)?.focus();
      if (!pendingDelete) deleteFocusId.current = null;
    }
  }, [managing, pendingDelete, versions.length]);
  function dismissManager() {
    if (pendingDelete) setPendingDelete(null);
    else {
      setManaging(false);
      requestAnimationFrame(() => pickerRef.current?.focus());
    }
  }
  function remove() {
    if (!pendingDelete) return;
    const result = onRemove(pendingDelete.id);
    report(result);
    if (result.ok) setPendingDelete(null);
  }
  if (!versions.length && !managing) return null;
  const active = versions.find((v) => v.id === activeId);
  const choices = [
    { id: null, name: "System Trip", compatible: true },
    ...versions.map((v) => ({ id: v.id, name: v.name, compatible: isCompatibleTripVersion(v, structure) })),
  ];
  return (
    <>
      <div ref={(node) => { if (node) returnFocusRef.current = node.closest<HTMLElement>("[data-trip-review-workspace]"); }} className="ml-auto flex min-w-0 max-w-[45%] shrink-0 items-center">
          <PlanMenu
            ariaLabel="Trip version"
            description={active?.name ?? "System Trip"}
            triggerRef={pickerRef}
            title="Trip versions"
            onOpen={() => setSelectionError("")}
            width={320}
            triggerClassName="focus-ring-emerald flex min-h-[34px] min-w-0 max-w-full items-center gap-1 rounded-full border border-line-strong bg-surface-1 px-2.5 py-1 text-left text-[11px] text-ink-1 transition-colors hover:border-brand-500 hover:bg-brand-50"
            trigger={<><span className="max-w-[9ch] truncate font-semibold md:max-w-[18ch]">{active?.name ?? "System"}</span><svg className="h-3 w-3 shrink-0 text-brand-700" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg></>}
          >
            {(close) => <div className="py-1">
              <p className="px-4 py-2 text-[11px] font-semibold text-ink-3">{versions.length} of {MAX_CUSTOM_TRIPS} custom versions</p>
              {choices.map((choice) => {
                const selected = choice.id === (activeId ?? null);
                return <button key={choice.id ?? "system"} type="button" role="menuitemradio" aria-checked={selected} aria-disabled={!choice.compatible} onClick={() => {
                  if (!choice.compatible) return;
                  const result = onSelect(choice.id);
                  setSelectionError(result.ok ? "" : result.error);
                  if (result.ok) close();
                }} className={`focus-ring-emerald flex min-h-[60px] w-full items-center gap-3 px-4 py-3 text-left transition-colors ${!choice.compatible ? "cursor-not-allowed opacity-50" : selected ? "bg-brand-50 text-brand-900" : "text-ink-body hover:bg-brand-50/60"}`}>
                  <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${selected ? "border-brand-600 bg-brand-600 text-white" : "border-line-strong"}`} aria-hidden="true">{selected && <svg className="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><path d="m5 12 4 4L19 6" /></svg>}</span>
                  <span className="min-w-0"><span className="block break-words text-[13px] font-semibold">{choice.name}</span><span className="mt-0.5 block text-[11px] text-ink-3">{!choice.compatible ? "Earlier day/city settings" : choice.id ? "Custom itinerary" : "Original offline itinerary"}</span></span>
                </button>;
              })}
              <button type="button" role="menuitem" aria-haspopup="dialog" className="focus-ring-emerald mt-1 flex min-h-[44px] w-full items-center gap-2 border-t border-line px-4 py-3 text-left text-xs font-semibold text-brand-800 transition-colors hover:bg-brand-50" onClick={() => { close(); editedNames.current.clear(); setError(""); setManaging(true); }}>
                <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M4 7h16M4 17h16" /><circle cx="9" cy="7" r="3" className="fill-surface-1" /><circle cx="15" cy="17" r="3" className="fill-surface-1" /></svg>
                Manage versions
              </button>
              {selectionError && <p role="alert" className="px-4 py-2 text-xs text-accent-800">{selectionError}</p>}
            </div>}
          </PlanMenu>
      </div>
      {managing && versions.length > 0 && <PlanDialog key={pendingDelete ? "confirm" : "manage"} onClose={dismissManager} role={pendingDelete ? "alertdialog" : "dialog"} label={pendingDelete ? "Delete custom version?" : "Manage custom versions"} describedBy={pendingDelete ? "version-delete-description" : undefined}>
        {pendingDelete ? <>
          <PlanDialogHeader title="Delete custom version?" onClose={dismissManager} />
          <div className="space-y-3 overflow-y-auto p-4 md:p-5">
          <p id="version-delete-description" className="break-words text-sm leading-relaxed">Delete &quot;{pendingDelete.name}&quot;? System Trip and other versions are kept.</p>
          {error && <p role="alert" className="text-xs text-accent-800">{error}</p>}
          </div>
          <footer className="flex shrink-0 justify-end gap-2 border-t border-brand-100 px-4 py-3 md:px-5"><button ref={cancelRef} type="button" className={PLAN_BUTTON} onClick={() => setPendingDelete(null)}>Cancel</button><button type="button" className={PLAN_DANGER_BUTTON} onClick={remove}>Delete</button></footer>
        </> : <>
        <PlanDialogHeader title="Custom versions" subtitle={`${versions.length} of ${MAX_CUSTOM_TRIPS} custom versions`} detail="System Trip always stays unchanged" onClose={dismissManager} closeRef={closeRef} />
        <div className="min-h-0 space-y-3 overflow-y-auto p-4 md:p-5">
          {versions.map((v) => <VersionRow key={v.id} version={v} initialName={editedNames.current.get(v.id)} onNameChange={(name) => { editedNames.current.set(v.id, name); }} deleteRef={(node) => { if (node) deleteButtons.current.set(v.id, node); else deleteButtons.current.delete(v.id); }} onRename={(name) => report(onRename(v, name))} onRemove={() => { deleteFocusId.current = v.id; setError(""); setPendingDelete(v); }} />)}
          {error && <p role="alert" className="text-xs text-accent-800">{error}</p>}
        </div>
        </>}
      </PlanDialog>}
    </>
  );
}

function VersionRow({ version, initialName, onNameChange, deleteRef, onRename, onRemove }: { version: CustomTripVersion; initialName?: string; onNameChange: (name: string) => void; deleteRef: (node: HTMLButtonElement | null) => void; onRename: (name: string) => void; onRemove: () => void }) {
  const [name, setName] = useState(initialName ?? version.name);
  return <div className="space-y-2 rounded-xl border border-line p-3">
    <label className="block break-words text-xs font-semibold text-ink-2">Name for {version.name}<input className={`${PLAN_FIELD} mt-2`} maxLength={60} value={name} onChange={(e) => { setName(e.target.value); onNameChange(e.target.value); }} /></label>
    <div className="flex flex-wrap gap-2"><button type="button" className={PLAN_BUTTON} disabled={!name.trim() || name.trim() === version.name} onClick={() => onRename(name)}>Save name</button><button ref={deleteRef} type="button" className="focus-ring-emerald min-h-[44px] rounded-xl px-3 text-xs font-semibold text-red-700 transition-colors hover:bg-red-50" aria-label={`Delete ${version.name}`} onClick={onRemove}>Delete</button></div>
  </div>;
}
