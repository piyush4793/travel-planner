import { useEffect, useMemo, useRef, useState } from "react";
import PlanDialog, { PlanDialogHeader, PLAN_BUTTON, PLAN_FIELD, PLAN_PRIMARY_BUTTON } from "../ui/PlanDialog";
import { buildRefinementGoogleUrl, buildRefinementPrompt, parseRefinementResponse, refinementDays, type RefinementContext, type RefinementResult, type RefinementStop, type VersionWriteResult } from "@/core/utils/tripRefinement";
import { readRefinementDraft, saveRefinementDraft } from "./refinementDraft";

type Props = {
  context: RefinementContext;
  currentVersionName: string;
  currentVersionId?: string;
  suggestedName?: string;
  canCreate: boolean;
  onAccept: (name: string, stops: RefinementStop[], replaceId?: string) => VersionWriteResult;
  onClose: () => void;
  onDiscard?: () => void;
};

const button = PLAN_BUTTON;
const field = PLAN_FIELD;
const chip = "focus-ring-emerald min-h-[44px] rounded-full border border-brand-200 bg-brand-50/50 px-3 py-2 text-[11px] font-semibold text-brand-800 transition-colors hover:bg-brand-100";

export default function TripRefinementDialog({ context, currentVersionName, currentVersionId, suggestedName, canCreate, onAccept, onClose, onDiscard }: Props) {
  const [initial] = useState(() => readRefinementDraft(context.id, currentVersionId));
  const defaultName = suggestedName ?? (currentVersionId ? `${currentVersionName.slice(0, 48)} revised` : "Custom trip 1");
  const [question, setQuestion] = useState(initial?.question ?? "");
  const [response, setResponse] = useState(initial?.response ?? "");
  const [responding, setResponding] = useState(!!initial?.response);
  const [name, setName] = useState(initial?.name ?? defaultName);
  const [update, setUpdate] = useState(initial?.update ?? false);
  const newNameRef = useRef(initial?.update ? defaultName : name);
  const dirty = useRef(false);
  const [parsed, setParsed] = useState<Extract<RefinementResult, { ok: true }> | null>(null);
  const [error, setError] = useState("");
  const [copyStatus, setCopyStatus] = useState("");
  const [manualCopy, setManualCopy] = useState(false);
  const [draftWarning, setDraftWarning] = useState(false);
  const mounted = useRef(true);
  const questionRef = useRef<HTMLTextAreaElement>(null);
  const responseRef = useRef<HTMLTextAreaElement>(null);
  const previewRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const prompt = useMemo(() => buildRefinementPrompt(context, question), [context, question]);
  const googleUrl = useMemo(() => buildRefinementGoogleUrl(prompt), [prompt]);
  const days = refinementDays(context);
  const target = context.day ? days.find((d) => d.number === context.day) : null;
  const title = target ? `Ask AI about day ${context.day}` : "Ask AI about the whole trip";
  const scope = target ? `${target.day.label} · ${target.stop}` : "Entire trip";

  useEffect(() => {
    if (parsed) previewRef.current?.focus();
    else if (responding) responseRef.current?.focus();
  }, [parsed, responding]);

  useEffect(() => {
    if (!dirty.current) return;
    setDraftWarning(!saveRefinementDraft({
      contextId: context.id, routeKey: context.routeKey, day: context.day, baseVersionId: currentVersionId,
      question, response, name, update, savedAt: Date.now(),
    }));
  }, [context.id, context.routeKey, context.day, currentVersionId, question, response, name, update]);

  function preview() {
    const result = parseRefinementResponse(response, context);
    setParsed(result.ok ? result : null);
    setError(result.ok ? "" : result.error);
  }

  function accept() {
    if (!parsed) return;
    const result = onAccept(name, parsed.stops, update ? currentVersionId : undefined);
    if (!result.ok) setError(result.error);
    else onClose();
  }

  function copyPrompt() {
    if (!navigator.clipboard?.writeText) { setManualCopy(true); setCopyStatus("Select and copy the prompt below."); return; }
    void navigator.clipboard.writeText(prompt).then(
      () => { if (mounted.current) setCopyStatus("Prompt copied. Paste it in Google, then return with the complete reply."); },
      () => { if (mounted.current) { setManualCopy(true); setCopyStatus("Clipboard unavailable. Select and copy the prompt below."); } },
    );
  }

  function changeQuestion(value: string) {
    dirty.current = true;
    setQuestion(value);
    setCopyStatus("");
    setParsed(null);
  }

  function changeUpdate(checked: boolean) {
    dirty.current = true;
    setUpdate(checked);
    if (checked) { newNameRef.current = name; setName(currentVersionName); }
    else setName(newNameRef.current);
  }

  function editQuestion() {
    setResponding(false);
    setParsed(null);
    setError("");
    requestAnimationFrame(() => questionRef.current?.focus());
  }

  return (
    <PlanDialog onClose={onClose} label={title} wide={!!parsed}>
      <PlanDialogHeader title={parsed ? "Your updated itinerary" : "Ask AI"} titleRef={previewRef} subtitle={scope} detail={`Based on ${currentVersionName}`} onClose={onClose} closeLabel="Close AI assistant" />
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 md:p-5">
        {!canCreate && !parsed && <p className="rounded-lg bg-accent-50 p-3 text-xs text-accent-800">All four custom slots are used. {currentVersionId ? "You can update this version after previewing." : "Choose an existing version to update, or remove one in Manage versions."}</p>}
        {draftWarning && <p role="status" className="text-xs text-accent-800">This draft could not be saved. Keep this window open or copy the answer somewhere safe before leaving. Older drafts are kept.</p>}
        {!responding && !parsed && <section className="space-y-3">
          <label className="block text-sm font-bold" htmlFor="refinement-question">What would you like to change?</label>
          <textarea ref={questionRef} id="refinement-question" className={field} rows={3} maxLength={2000} value={question} onChange={(e) => changeQuestion(e.target.value)} placeholder="We started late. Keep the highlights and use public transport." />
          <div className="flex flex-wrap gap-1.5">
            <button type="button" className={chip} onClick={() => changeQuestion("We have no vehicle. Plan an efficient public transport and walking route, with realistic transfers and official timetable links.")}>Public transport</button>
            <button type="button" className={chip} onClick={() => changeQuestion("We are starting at noon. Prioritise the best experiences, remove unrealistic stops, and explain what to skip.")}>Late start</button>
            <button type="button" className={chip} onClick={() => changeQuestion("Allow a relaxed pace, breaks and vegetarian meal options. Keep the highlights and make timings realistic.")}>Take it easy</button>
          </div>
          <p className="text-xs leading-relaxed text-ink-2">Open your prepared question and itinerary in Google, then copy its complete reply back here to preview changes.</p>
          <p className="text-[11px] text-ink-3">Shares this itinerary and your question with Google. Private notes and keys stay out.</p>
          {!googleUrl && <p role="status" className="text-xs leading-relaxed text-accent-800">This request is too long for a prefilled Google link. Ask about one day or shorten your question to avoid copying. Otherwise, copy and open the full prompt below; nothing is shortened.</p>}
          <a className={PLAN_PRIMARY_BUTTON} href={googleUrl ?? "https://www.google.com/aimode"} target="_blank" rel="noopener noreferrer" aria-describedby={!googleUrl ? "refinement-link-limit" : undefined} onClick={() => { if (!googleUrl) copyPrompt(); setResponding(true); }}>{googleUrl ? "Open Google AI Mode" : "Copy & open Google"}</a>
          {!googleUrl && <span id="refinement-link-limit" className="sr-only">Long request: paste the copied prompt into Google, then copy its reply back here.</span>}
          <button type="button" className="focus-ring ml-3 min-h-[44px] rounded-lg text-xs font-semibold text-brand-800 underline" onClick={() => setResponding(true)}>I have Google&apos;s answer</button>
        </section>}
        {responding && !parsed && <section className="space-y-3">
          <div className="flex items-start justify-between gap-3">
            <p className="min-w-0 text-xs leading-relaxed text-ink-2">{question || "Make this itinerary practical, enjoyable and efficient."}</p>
            <button type="button" className="focus-ring min-h-[44px] shrink-0 rounded-lg px-2 text-xs font-semibold text-brand-800 underline" onClick={editQuestion}>Edit question</button>
          </div>
          {copyStatus && <p role="status" className="text-xs text-brand-800">{copyStatus}</p>}
          <label className="block text-sm font-bold" htmlFor="refinement-response">Google&apos;s answer</label>
          <p className="text-xs text-ink-2">Copy Google's complete reply, including the structured plan, and paste it here. Nothing changes until you preview and accept.</p>
          {googleUrl && <a className="focus-ring inline-flex min-h-[44px] items-center rounded-lg text-xs font-semibold text-brand-800 underline" href={googleUrl} target="_blank" rel="noopener noreferrer">Open Google again</a>}
          <textarea ref={responseRef} id="refinement-response" className={field} rows={5} maxLength={100_000} value={response} onChange={(e) => { dirty.current = true; setResponse(e.target.value); setParsed(null); setError(""); }} placeholder="Paste the complete reply here." />
          <button type="button" onClick={preview} className={PLAN_PRIMARY_BUTTON} disabled={!response.trim()}>Preview changes</button>
        </section>}
        {parsed && <section aria-label="Changes preview" className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm text-ink-2">{parsed.changes.length} {parsed.changes.length === 1 ? "day updated" : "days updated"} · Other days stay the same</p>
            <button type="button" className="focus-ring min-h-[44px] shrink-0 rounded-lg px-2 text-xs font-semibold text-brand-800 underline" onClick={() => { setParsed(null); setError(""); }}>Edit answer</button>
          </div>
          <details className="text-sm text-ink-2">
            <summary className="focus-ring cursor-pointer rounded py-2 font-semibold">Why these changes?</summary>
            <p className="whitespace-pre-line break-words pb-2 leading-relaxed">{parsed.summary}</p>
          </details>
          {parsed.changes.map((change) => {
            const original = days[change.day - 1];
            return <article key={change.day} className="overflow-hidden rounded-xl border border-line">
              <header className="border-b border-brand-100 bg-brand-50 px-4 py-3">
                <p className="text-xs text-brand-700">{original.stop}</p>
                <h3 className="break-words text-base font-bold text-brand-900">{change.label}</h3>
              </header>
              <div className="space-y-4 p-4">
                {change.theme && <p className="break-words text-sm font-semibold text-brand-800">{change.theme}</p>}
                <ol aria-label={`Updated activities for day ${change.day}`} className="list-decimal space-y-3 break-words pl-5 text-sm leading-relaxed marker:font-semibold marker:text-brand-700">{change.activities.map((a, i) => <li key={i} className="pl-1">{a}</li>)}</ol>
                {change.planNote && <div className="rounded-lg bg-surface-2 p-3 text-sm leading-relaxed"><p className="mb-1 font-semibold text-ink-2">Plan notes</p><p className="whitespace-pre-line break-words">{change.planNote}</p></div>}
                <details className="border-t border-line pt-2 text-sm text-ink-2">
                  <summary className="focus-ring min-h-[44px] cursor-pointer rounded py-3 font-semibold">Compare with current plan</summary>
                  {original.day.theme && <p className="mb-3 break-words font-semibold">{original.day.theme}</p>}
                  <ol aria-label={`Current activities for day ${change.day}`} className="list-decimal space-y-3 break-words pl-5 leading-relaxed">{original.day.activities.map((a, i) => <li key={i} className="pl-1">{a}</li>)}</ol>
                  {original.day.planNote && <p className="mt-3 whitespace-pre-line break-words">{original.day.planNote}</p>}
                </details>
              </div>
            </article>;
          })}
        </section>}
        {!parsed && <details open={manualCopy} className="border-t border-line pt-2">
          <summary className="focus-ring cursor-pointer rounded-lg py-2 text-[11px] font-semibold text-ink-2">Prompt &amp; privacy details</summary>
          <div className="space-y-3 pt-2">
            <p className="text-xs leading-relaxed text-ink-2">Only opening Google shares your itinerary and question under Google&apos;s terms. Prefilled questions are included in the URL and may appear in browser history. Google may require sign-in, show ordinary Search instead of AI Mode, or ignore the prefilled question. This is not an API connection: the answer must be copied back manually. If needed, copy the full prompt below. Closing keeps this draft on this device for up to 24 hours.</p>
            {copyStatus && !responding && <p role="status" className="text-xs text-brand-800">{copyStatus}</p>}
            <label className="block text-xs font-semibold">Prompt to copy<textarea className={`${field} mt-2 font-mono text-xs`} rows={5} readOnly value={prompt} onFocus={(e) => e.target.select()} /></label>
            <button type="button" className={button} onClick={copyPrompt}>Copy prompt</button>
          </div>
        </details>}
      </div>
      <footer className="shrink-0 space-y-3 border-t border-brand-100 bg-surface-1 px-4 py-3 md:px-5">
        {error && <p role="alert" className="rounded-lg border border-accent-200 bg-accent-50 p-3 text-sm text-accent-800">{error}</p>}
        {parsed ? <>
          {currentVersionId && <label className="flex min-h-[44px] items-center gap-2 text-xs"><input type="checkbox" className="focus-ring" checked={update} onChange={(e) => changeUpdate(e.target.checked)} />Update &quot;{currentVersionName}&quot; instead of making a new version</label>}
          {!canCreate && !update && <p id="refinement-limit" role="status" className="text-xs text-accent-800">All four custom slots are used. {currentVersionId ? "Select Update above to save to this version." : "Close this assistant and choose an existing version to update, or remove one in Manage."}</p>}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <label className="block min-w-0 flex-1 text-xs font-semibold">Version name<input className={`${field} mt-1`} maxLength={60} value={name} onChange={(e) => { dirty.current = true; setName(e.target.value); }} /></label>
            <button type="button" className={`${PLAN_PRIMARY_BUTTON} shrink-0`} aria-describedby={!canCreate && !update ? "refinement-limit" : undefined} disabled={!name.trim() || (!canCreate && !update)} onClick={accept}>Accept changes</button>
          </div>
          <p className="text-[11px] leading-relaxed text-ink-2">System Trip stays unchanged. Costs are original estimates; verify transfers, opening hours and bookings.</p>
        </> : <div className="flex items-center justify-between gap-3 text-[11px] text-ink-3"><span>{draftWarning ? "Draft not saved on this device" : "Draft kept on this device · 24h"}</span>{onDiscard && <button type="button" className="focus-ring min-h-[44px] rounded-lg px-2 underline" onClick={onDiscard}>Discard draft</button>}</div>}
      </footer>
    </PlanDialog>
  );
}
