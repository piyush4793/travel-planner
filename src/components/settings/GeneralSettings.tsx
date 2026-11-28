import type { BudgetBasis } from "../../core/utils/budget";
import HomeCountrySelector from "../shared/HomeCountrySelector";
import BudgetBasisPills from "../shared/BudgetBasisPills";
import { SectionCard } from "./SettingsUI";

type Props = {
  homeCountry: string;
  onHomeCountryChange: (v: string) => void;
  budgetBasis: BudgetBasis;
  onBudgetBasisChange: (b: BudgetBasis) => void;
};

/**
 * General settings: app-wide defaults (home country + budget party size) plus
 * an About block. Budget basis here is the persisted global default that seeds
 * every surface (panel, calendar, filters); Trips keeps a session-local override.
 */
export default function GeneralSettings({
  homeCountry,
  onHomeCountryChange,
  budgetBasis,
  onBudgetBasisChange,
}: Props) {
  return (
    <div className="space-y-4">
      <SectionCard
        title="Home country"
        icon={"\u{1F3E0}"}
        accent="bg-brand-100 text-brand-700"
        desc="Where your trips depart from — used for travel estimates."
      >
        <HomeCountrySelector value={homeCountry} onChange={onHomeCountryChange} variant="light" />
      </SectionCard>

      <SectionCard
        title="Default budget party size"
        icon={"\u{1F4B0}"}
        accent="bg-brand-100 text-brand-600"
        desc="Sets the baseline for costs shown across the app. Trips can be switched temporarily without changing this default."
      >
        <BudgetBasisPills
          value={budgetBasis}
          onChange={onBudgetBasisChange}
          variant="light"
          showLabel
          ariaLabel="Default budget party size"
        />
      </SectionCard>

      <SectionCard
        title="Privacy & data"
        icon={"\u{1F512}"}
        accent="bg-brand-100 text-brand-700"
        desc="No Roamwise account, ads, analytics or paid AI API."
      >
        <details className="text-xs text-ink-body">
          <summary className="focus-ring min-h-[32px] py-2 cursor-pointer rounded-lg font-semibold text-brand-800">Read privacy notice</summary>
          <div className="space-y-3 leading-relaxed pt-2">
            <p>Your trips, notes, preferences and accepted AI edits stay in this browser or app's local storage. They are not encrypted by Roamwise. Other people with access to your unlocked device may be able to read them.</p>
            <p>Cinematic maps contact CARTO. Photos and destination information may contact Wikimedia, Wikipedia and Wikidata. These providers receive your network address and requested place or resource; their own privacy policies apply. Maps do not load until you request Cinematic.</p>
            <p>Ask AI sends your question and the displayed trip context to Google only when you open its link. The URL can appear in browser history. Private notes are excluded. Google may require sign-in; answers must be pasted back manually.</p>
            <p>Sharing and external booking, map or search links send the selected content to the app or provider you choose. Portable backup exports are readable JSON files: store and share them carefully.</p>
            <p>Android may back up or transfer app data under your device settings. On Android 12+, cloud backup is restricted to devices with encryption capabilities. Clearing app/browser storage removes local data, but exported files, device backups and content already shared elsewhere must be deleted separately.</p>
            <p>Roamwise does not request your location, contacts, camera or microphone. You can use offline planning without third-party maps, photos or AI.</p>
            <p>Privacy questions: <a className="focus-ring inline-flex items-center min-h-[32px] min-w-[32px] rounded text-brand-700 underline" href="https://github.com/piyush4793/travel-planner/issues" target="_blank" rel="noopener noreferrer">contact the Roamwise developer</a>. Do not post private trip details in public issues.</p>
          </div>
        </details>
      </SectionCard>

      <div className="flex items-center justify-center gap-2 pt-1 text-[11px] text-ink-4">
        <span className="font-semibold text-ink-2">Roamwise</span>
        <span aria-hidden="true">·</span>
        <span>v{__APP_VERSION__}</span>
        <span aria-hidden="true">·</span>
        <span>{__BUILD_TIME__}</span>
      </div>
    </div>
  );
}
