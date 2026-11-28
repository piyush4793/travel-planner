import { useState, useRef } from "react";
import type { Country } from "../../core/types";
import { loadLS, saveLS } from "../../core/storage";
import { LS_KEYS } from "../../core/lsKeys";
import {
  exportFullBackup,
  exportCountriesCSV, importCountriesCSV, exportCountriesXLSX,
  getBackupFrequency, setBackupFrequency,
  getBackupSchedule, setBackupSchedule,
  getLastBackupLabel, getNextBackupLabel,
  parseBackupFile, applyBackup,
  type BackupFrequency, type BackupSchedule, type BackupPreview,
} from "../../utils/backup";
import type { BudgetBasis } from "../../core/utils/budget";
import ModalShell from "../shared/ModalShell";
import SettingsNav, { type SettingsNavItem } from "./SettingsNav";
import GeneralSettings from "./GeneralSettings";
import { SectionCard, StatusBanner, FieldLabel } from "./SettingsUI";
import StorageLocationCard from "./StorageLocationCard";
import { isNativeApp } from "../../core/platform/runtime";
import type { FileSaveOutcome } from "../../core/platform/fileExport";

type SettingsSection = "general" | "backup";
type Props = {
  open: boolean;
  onClose: () => void;
  countries?: Country[];
  homeCountry: string;
  onHomeCountryChange: (v: string) => void;
  budgetBasis: BudgetBasis;
  onBudgetBasisChange: (b: BudgetBasis) => void;
};

export default function SettingsModal({ open, onClose, countries, homeCountry, onHomeCountryChange, budgetBasis, onBudgetBasisChange }: Props) {
  const [section, setSection] = useState<SettingsSection>("general");
  const [backupFreq, setBackupFreq] = useState<BackupFrequency>(getBackupFrequency);
  const [backupSched, setBackupSched] = useState<BackupSchedule>(getBackupSchedule);
  const [backupStatus, setBackupStatus] = useState<{ ok: boolean; msg: string } | null>(null);
  const [restorePreview, setRestorePreview] = useState<BackupPreview | null>(null);
  const restoreRef = useRef<HTMLInputElement>(null);
  const importRef = useRef<HTMLInputElement>(null);
  const exportLock = useRef(false);
  const native = isNativeApp();

  if (!open) return null;

  /** One export at a time; success copy depends on what actually happened. */
  async function runExport(action: () => Promise<FileSaveOutcome>, what: string) {
    if (exportLock.current) return;
    exportLock.current = true;
    setBackupStatus(null);
    try {
      const outcome = await action();
      if (outcome === "saved") setBackupStatus({ ok: true, msg: `${what} saved!` });
      else if (outcome === "downloaded") setBackupStatus({ ok: true, msg: `${what} downloaded!` });
      else if (outcome === "shared") setBackupStatus({ ok: true, msg: `${what} shared. Make sure you saved it somewhere safe.` });
    } catch {
      setBackupStatus({ ok: false, msg: "Export failed. Please try again." });
    } finally {
      exportLock.current = false;
    }
  }

  async function handleRestoreFile(file: File) {
    setBackupStatus(null);
    const preview = await parseBackupFile(file);
    if (preview.ok) {
      setRestorePreview(preview);
    } else {
      setBackupStatus({ ok: false, msg: preview.msg });
    }
  }

  function confirmRestore() {
    if (!restorePreview || !restorePreview.ok) return;
    const result = applyBackup(restorePreview.raw);
    setBackupStatus(result);
    setRestorePreview(null);
  }

  async function handleImportCSV(file: File) {
    setBackupStatus(null);
    const result = await importCountriesCSV(file);
    if (result.ok && result.countries?.length) {
      const existing = loadLS<Country[]>(LS_KEYS.CUSTOMS, []);
      const existingNames = new Set(existing.map((c) => c.name));
      const merged = [...existing];
      for (const c of result.countries) {
        if (existingNames.has(c.name)) {
          const idx = merged.findIndex((e) => e.name === c.name);
          if (idx >= 0) merged[idx] = c;
        } else {
          merged.push(c);
        }
      }
      if (!saveLS(LS_KEYS.CUSTOMS, merged)) {
        setBackupStatus({ ok: false, msg: "Could not save the imported countries: storage is full or unavailable." });
        return;
      }
      setBackupStatus({ ok: true, msg: "Imported " + result.countries.length + " countries. Reload to see changes." });
    } else {
      setBackupStatus(result);
    }
  }

  function handleFreqChange(f: BackupFrequency) {
    setBackupFreq(f);
    setBackupFrequency(f);
  }

  function handleSchedChange(update: Partial<BackupSchedule>) {
    const next = { ...backupSched, ...update };
    setBackupSched(next);
    setBackupSchedule(next);
  }

  const navItems: SettingsNavItem<SettingsSection>[] = [
    { key: "general", icon: "\u2699\uFE0F", label: "General" },
    { key: "backup", icon: "\u{1F4BE}", label: "Backup" },
  ];

  return (
    <>
    <ModalShell
      open={open}
      onClose={onClose}
      preventClose={restorePreview?.ok === true}
      label="Settings"
      className="bg-surface-1 md:rounded-2xl shadow-2xl w-full max-w-none md:max-w-2xl md:mx-4 h-dvh md:h-[600px] md:max-h-[88vh] flex flex-col overflow-hidden"
      backdropClassName="bg-black/40 backdrop-blur-sm"
    >
        {/* Hero header */}
        <div className="relative overflow-hidden bg-gradient-to-br from-brand-700 via-brand-800 to-brand-950 px-5 md:px-6 py-5 text-white">
          <div aria-hidden="true" className="pointer-events-none absolute -right-10 -top-16 h-40 w-40 rounded-full bg-white/15 blur-2xl" />
          <div aria-hidden="true" className="pointer-events-none absolute -bottom-20 left-1/3 h-40 w-40 rounded-full bg-brand-300/20 blur-2xl" />
          <div className="relative flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="flex items-center justify-center w-11 h-11 rounded-2xl bg-white/15 ring-1 ring-white/25 text-xl backdrop-blur-sm shadow-inner" aria-hidden="true">{"\u2699\uFE0F"}</span>
              <div>
                <h2 className="text-lg font-bold leading-tight tracking-tight">Settings</h2>
                <p className="text-[11px] text-brand-100/90">Preferences &amp; backups</p>
              </div>
            </div>
            <button onClick={onClose} className="text-white/80 hover:text-white hover:bg-white/15 text-lg leading-none p-1.5 min-w-[32px] min-h-[32px] rounded-xl focus-ring transition-colors" aria-label="Close settings">{"\u2715"}</button>
          </div>
        </div>

        {/* Sidebar + content */}
        <div className="flex flex-col md:flex-row flex-1 min-h-0 bg-surface-2 px-4 md:px-5 pt-4">
          <SettingsNav items={navItems} active={section} onSelect={setSection} />

          <div className="flex-1 min-h-0 overflow-y-auto md:pl-5 pb-5 md:pb-6 space-y-4">
        {/* General */}
        {section === "general" && (
          <div role="tabpanel" id="settings-panel-general" aria-labelledby="settings-tab-general">
            <GeneralSettings
              homeCountry={homeCountry}
              onHomeCountryChange={onHomeCountryChange}
              budgetBasis={budgetBasis}
              onBudgetBasisChange={onBudgetBasisChange}
            />
          </div>
        )}

        {/* Backup */}
        {section === "backup" && (
          <div className="space-y-4" role="tabpanel" id="settings-panel-backup" aria-labelledby="settings-tab-backup">
            <p className="text-[11px] text-ink-2 leading-relaxed px-0.5">
              All your travel data lives {native ? "on this device" : "in this browser"}. Export backups to keep it safe.
            </p>

            {/* Status hero */}
            <div className="rounded-2xl bg-gradient-to-br from-brand-900 to-brand-950 text-white p-4 md:p-5 shadow-sm">
              <div className="flex items-center gap-3">
                <span className="flex items-center justify-center w-10 h-10 rounded-xl bg-white/10 text-xl" aria-hidden="true">{"\u{1F4BE}"}</span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] text-brand-200/80">{native ? "Last private backup" : "Last backup"}</span>
                    <span className="text-[11px] font-semibold text-white">{getLastBackupLabel()}</span>
                  </div>
                  {backupFreq !== "never" && (
                    <div className="flex items-center justify-between gap-2 mt-1">
                      <span className="text-[11px] text-brand-200/80">Next auto-backup</span>
                      <span className="text-[11px] font-semibold text-brand-300">{getNextBackupLabel()}</span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <StorageLocationCard onStatus={setBackupStatus} />

            <SectionCard title="Export" icon={"\u{1F4E4}"} accent="bg-brand-100 text-brand-700" desc="Back up saved trips, custom versions and preferences. CSV/XLSX export only countries (human-editable).">
              <div className="space-y-2">
                <button
                  onClick={() => runExport(exportFullBackup, "Full backup")}
                  className="w-full px-3 py-2.5 min-h-[32px] bg-brand-700 hover:bg-brand-600 text-white text-[11px] font-semibold rounded-xl transition-colors focus-ring flex items-center justify-center gap-2"
                >
                  {"\u{1F4E6}"} Full Backup (JSON)
                </button>
                <div className="flex gap-2">
                  <button
                    onClick={() => countries?.length ? runExport(() => exportCountriesCSV(countries), "CSV") : setBackupStatus({ ok: false, msg: "No countries to export" })}
                    className="flex-1 px-3 py-2 min-h-[32px] bg-surface-track hover:bg-line text-ink-body text-[11px] font-semibold rounded-xl transition-colors focus-ring ring-1 ring-line"
                  >
                    {"\u{1F4C4}"} Countries CSV
                  </button>
                  <button
                    onClick={() => countries?.length ? runExport(() => exportCountriesXLSX(countries), "XLSX") : setBackupStatus({ ok: false, msg: "No countries to export" })}
                    className="flex-1 px-3 py-2 min-h-[32px] bg-surface-track hover:bg-line text-ink-body text-[11px] font-semibold rounded-xl transition-colors focus-ring ring-1 ring-line"
                  >
                    {"\u{1F4CA}"} Countries XLSX
                  </button>
                </div>
              </div>
            </SectionCard>

            <SectionCard title="Restore" icon={"\u{1F4E5}"} accent="bg-accent-100 text-accent-600">
              <div className="flex gap-2">
                <button
                  onClick={() => restoreRef.current?.click()}
                  className="flex-1 px-3 py-2 min-h-[32px] bg-surface-track hover:bg-line text-ink-body text-[11px] font-semibold rounded-xl transition-colors focus-ring ring-1 ring-line"
                >
                  {"\u{1F4E6}"} Restore Backup (JSON)
                </button>
                <button
                  onClick={() => importRef.current?.click()}
                  className="flex-1 px-3 py-2 min-h-[32px] bg-surface-track hover:bg-line text-ink-body text-[11px] font-semibold rounded-xl transition-colors focus-ring ring-1 ring-line"
                >
                  {"\u{1F4C4}"} Import (CSV)
                </button>
              </div>
              <input ref={restoreRef} type="file" accept={native ? undefined : ".json"} className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) handleRestoreFile(f); e.target.value = ""; }} />
              <input ref={importRef} type="file" accept={native ? undefined : ".csv"} className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) handleImportCSV(f); e.target.value = ""; }} />
            </SectionCard>

            <SectionCard title="Auto-backup schedule" icon={"\u23F0"} accent="bg-brand-100 text-brand-700">
              <div className="flex gap-1.5">
                {(["daily", "weekly", "monthly", "never"] as BackupFrequency[]).map((f) => (
                  <button
                    key={f}
                    onClick={() => handleFreqChange(f)}
                    className={"flex-1 px-2 py-2 min-h-[32px] text-[11px] font-semibold rounded-xl transition-colors focus-ring " + (backupFreq === f ? "bg-brand-700 text-white shadow-sm" : "bg-surface-track text-ink-2 hover:bg-line ring-1 ring-line")}
                  >
                    {f.charAt(0).toUpperCase() + f.slice(1)}
                  </button>
                ))}
              </div>

              {backupFreq === "weekly" && (
                <div className="flex items-center gap-2 pt-2.5">
                  <FieldLabel>Every</FieldLabel>
                  <select
                    aria-label="Weekly backup day"
                    value={backupSched.weekday ?? 0}
                    onChange={(e) => handleSchedChange({ weekday: parseInt(e.target.value) })}
                    className="bg-surface-2 border border-line rounded-lg px-2 py-1.5 text-[11px] text-ink-body appearance-none cursor-pointer focus:outline-none focus:border-brand-500"
                  >
                    {["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"].map((day, i) => (
                      <option key={i} value={i}>{day}</option>
                    ))}
                  </select>
                </div>
              )}

              {backupFreq === "monthly" && (
                <div className="flex items-center gap-2 pt-2.5">
                  <FieldLabel>Day of month</FieldLabel>
                  <select
                    aria-label="Monthly backup day of month"
                    value={backupSched.monthDay ?? 1}
                    onChange={(e) => handleSchedChange({ monthDay: parseInt(e.target.value) })}
                    className="bg-surface-2 border border-line rounded-lg px-2 py-1.5 text-[11px] text-ink-body appearance-none cursor-pointer focus:outline-none focus:border-brand-500"
                  >
                    {Array.from({ length: 28 }, (_, i) => (
                      <option key={i + 1} value={i + 1}>{i + 1}</option>
                    ))}
                  </select>
                </div>
              )}

              <p className="text-[9px] text-ink-4 mt-2.5">
                {backupFreq === "never"
                  ? "Auto-backup disabled. Use the buttons above to back up manually."
                  : native ? "Private backups run when the app is open and a backup is overdue."
                  : "A backup file will auto-download to your browser\u2019s download folder when overdue."}
              </p>
            </SectionCard>

            <StatusBanner status={backupStatus} />

            <div className="bg-brand-50 border border-brand-200 rounded-xl px-3 py-2.5 space-y-1.5">
              <p className="text-[10px] text-brand-700/80 leading-relaxed">
                {"\u{1F4A1}"} Saved custom trip versions are included. Temporary Ask AI drafts are not.
                Reload the page after restoring a backup.
              </p>
              {native ? (
                <p className="text-[10px] text-brand-700/80 leading-relaxed">
                  Manual exports open Android{"\u2019"}s share sheet. Save the file outside Roamwise
                  so uninstalling or clearing app data cannot remove it.
                </p>
              ) : (<>
                <p className="text-[10px] text-brand-700/80 leading-relaxed">
                  {"\u{1F4C2}"} Manual exports open a <span className="text-brand-800 font-medium">Save As</span> dialog so you can choose where to save.
                  Auto-backups download silently to your browser{"\u2019"}s default folder.
                </p>
                <div className="flex items-start gap-1.5 mt-1 bg-brand-100/60 rounded-md px-2 py-1.5">
                  <span className="text-[10px] leading-none mt-px">{"\u{1F4C1}"}</span>
                  <div className="text-[10px] text-brand-800 leading-relaxed">
                    <span className="font-medium">Default download location:</span>{" "}
                    <code className="bg-brand-100 px-1 py-0.5 rounded text-[9px] font-mono">
                      {navigator.platform?.toLowerCase().includes("mac")
                        ? "~/Downloads"
                        : navigator.platform?.toLowerCase().includes("win")
                        ? "C:\\Users\\{you}\\Downloads"
                        : "~/Downloads"}
                    </code>
                    <br />
                    <span className="text-brand-700/70">
                      Change it in your browser{"\u2019"}s{" "}
                      <span className="font-medium">Settings {"\u2192"} Downloads</span>
                      {" "}or enable {"\u201C"}Ask where to save{"\u201D"} for every download.
                    </span>
                  </div>
                </div>
              </>)}
            </div>
          </div>
        )}

        {/* Restore confirmation dialog */}
        {restorePreview && restorePreview.ok && (
          <ModalShell
            open
            onClose={() => setRestorePreview(null)}
            role="alertdialog"
            labelledBy="restore-backup-title"
            describedBy="restore-backup-warning"
            className="bg-surface-1 rounded-2xl shadow-2xl w-full max-w-sm max-h-[90dvh] overflow-y-auto"
            backdropClassName="p-4 bg-black/50"
          >
              <div className="px-5 py-4 border-b">
                <h3 id="restore-backup-title" className="text-sm font-bold text-ink-1">📦 Restore Backup</h3>
              </div>
              <div className="px-5 py-4 space-y-3">
                <div className="bg-surface-2 rounded-xl p-3 space-y-1.5">
                  <p className="text-[11px] text-ink-2">Backup from</p>
                  <p className="text-xs font-semibold text-ink-1">
                    {new Date(restorePreview.exportedAt).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit" })}
                  </p>
                  <div className="flex flex-wrap gap-2 mt-2">
                    {restorePreview.countryCount > 0 && (
                      <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-brand-50 text-brand-700">
                        🌍 {restorePreview.countryCount} countries
                      </span>
                    )}
                    {restorePreview.tripCount > 0 && (
                      <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-brand-50 text-brand-600">
                        ✈️ {restorePreview.tripCount} trips
                      </span>
                    )}
                    {restorePreview.customTripCount > 0 && (
                      <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-brand-50 text-brand-700">
                        {restorePreview.customTripCount} custom trip versions
                      </span>
                    )}
                    <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-surface-track text-ink-2">
                      {restorePreview.totalKeys} data keys
                    </span>
                  </div>
                </div>
                <div className="bg-accent-50 border border-accent-200 rounded-lg px-3 py-2.5">
                  <p id="restore-backup-warning" className="text-[11px] text-accent-700 font-medium leading-relaxed">
                    ⚠️ All changes not backed up will be lost upon restore. This cannot be undone.
                  </p>
                </div>
              </div>
              <div className="flex gap-2 px-5 py-3 border-t">
                <button
                  onClick={() => setRestorePreview(null)}
                  className="focus-ring min-h-[32px] min-w-[32px] flex-1 px-3 py-2 text-xs font-medium text-ink-body bg-surface-track hover:bg-line rounded-lg transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={confirmRestore}
                  className="focus-ring min-h-[32px] min-w-[32px] flex-1 px-3 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors"
                >
                  Restore Now
                </button>
              </div>
          </ModalShell>
        )}
          </div>
        </div>
    </ModalShell>
    </>
  );
}
