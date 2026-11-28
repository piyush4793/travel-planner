import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import SettingsModal from "@/components/settings/SettingsModal.tsx";
import { LS_KEYS } from "@/core/lsKeys.ts";
import type { BudgetBasis } from "@/core/utils/budget.ts";
import type { Country } from "@/core/types.ts";

const mocks = vi.hoisted(() => ({
  exportFullBackup: vi.fn(),
  exportCountriesCSV: vi.fn(),
  exportCountriesXLSX: vi.fn(),
  importCountriesCSV: vi.fn(),
  parseBackupFile: vi.fn(),
  applyBackup: vi.fn(),
}));

vi.mock("@/utils/backup.ts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/utils/backup.ts")>();
  return {
    ...actual,
    exportFullBackup: mocks.exportFullBackup,
    exportCountriesCSV: mocks.exportCountriesCSV,
    exportCountriesXLSX: mocks.exportCountriesXLSX,
    importCountriesCSV: mocks.importCountriesCSV,
    parseBackupFile: mocks.parseBackupFile,
    applyBackup: mocks.applyBackup,
  };
});

vi.mock("@/core/featureFlags.ts", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/core/featureFlags.ts")>(),
  isEnabled: (flag: string) => flag === "searchableHomeCountry",
}));

const baseProps = {
  open: true,
  onClose: vi.fn(),
  countries: [
    {
      name: "Japan",
      lat: 35.6762,
      lng: 139.6503,
      bestMonths: ["March"],
      budget: "₹2L",
      experiences: ["Food"],
    } satisfies Country,
  ],
  homeCountry: "India",
  onHomeCountryChange: vi.fn(),
  budgetBasis: "couple" as BudgetBasis,
  onBudgetBasisChange: vi.fn(),
};

function renderSettings(overrides: Partial<typeof baseProps> = {}) {
  const props = { ...baseProps, ...overrides };
  return {
    user: userEvent.setup(),
    props,
    ...render(<SettingsModal {...props} />),
  };
}

describe("SettingsModal", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    mocks.exportFullBackup.mockResolvedValue("downloaded");
    mocks.exportCountriesCSV.mockResolvedValue("downloaded");
    mocks.exportCountriesXLSX.mockResolvedValue("saved");
    mocks.importCountriesCSV.mockResolvedValue({ ok: true, countries: [] });
    mocks.parseBackupFile.mockResolvedValue({ ok: false, msg: "bad file" });
    mocks.applyBackup.mockReturnValue({ ok: true, msg: "Restored!" });
  });

  it("renders nothing while closed and shows settings navigation when open", () => {
    const { rerender } = render(<SettingsModal {...baseProps} open={false} />);

    expect(screen.queryByRole("dialog", { name: /settings/i })).not.toBeInTheDocument();

    rerender(<SettingsModal {...baseProps} open />);

    expect(screen.getByRole("dialog", { name: /settings/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /settings/i })).toBeInTheDocument();
    expect(screen.getByRole("tablist", { name: /settings sections/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /general/i })).toHaveAttribute("aria-selected", "true");
    expect(screen.queryByRole("tab", { name: /^ai$/i })).not.toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /backup/i })).toBeInTheDocument();
  });

  it("switches visible panels with SettingsNav clicks and arrow keys", async () => {
    const { user } = renderSettings();

    await user.click(screen.getByRole("tab", { name: /backup/i }));
    expect(screen.getByRole("tabpanel", { name: /backup/i })).toBeInTheDocument();
    expect(screen.getByText(/all your travel data lives in this browser/i)).toBeInTheDocument();

    const backupTab = screen.getByRole("tab", { name: /backup/i });
    backupTab.focus();
    await user.keyboard("{ArrowLeft}");
    expect(screen.getByRole("tab", { name: /general/i })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel", { name: /general/i })).toBeInTheDocument();
  });

  it("does not revive provider setup or read retired secrets when old data exists", async () => {
    localStorage.setItem("tp_features", JSON.stringify({ llmPlanning: true }));
    localStorage.setItem("tp_llm_keys", "retired-local-only-fixture");
    localStorage.setItem("tp_llm_provider", JSON.stringify("gemini"));
    const read = vi.spyOn(localStorage, "getItem");
    const { user } = renderSettings();
    expect(screen.getAllByRole("tab")).toHaveLength(2);
    expect(screen.queryByRole("textbox", { name: /api key/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /provider/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/token pricing/i)).not.toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: /backup/i }));
    expect(screen.getByText(/temporary ask ai drafts are not/i)).toBeInTheDocument();
    expect(read).not.toHaveBeenCalledWith("tp_llm_keys");
    read.mockRestore();
    expect(localStorage.getItem("tp_llm_keys")).toBe("retired-local-only-fixture");
  });

  it("calls budget and home-country change handlers from General settings", async () => {
    const onBudgetBasisChange = vi.fn();
    const onHomeCountryChange = vi.fn();
    const { user } = renderSettings({ onBudgetBasisChange, onHomeCountryChange });

    await user.click(screen.getByRole("radio", { name: /solo/i }));
    expect(onBudgetBasisChange).toHaveBeenCalledWith("solo");

    await user.click(screen.getByRole("button", { name: /home country: india/i }));
    await user.type(screen.getByRole("combobox"), "Canada");
    await user.click(screen.getByRole("option", { name: /canada/i }));

    expect(onHomeCountryChange).toHaveBeenCalledWith("Canada");
  });

  it("updates backup schedule state and shows export errors when there is no country data", async () => {
    const { user } = renderSettings({ countries: [] });

    await user.click(screen.getByRole("tab", { name: /backup/i }));
    await user.click(screen.getByRole("button", { name: "Weekly" }));
    expect(screen.getByText("Every")).toBeInTheDocument();
    expect(localStorage.getItem(LS_KEYS.BACKUP_FREQUENCY)).toBe(JSON.stringify("weekly"));

    await user.click(screen.getByRole("button", { name: /countries csv/i }));
    expect(screen.getByText("No countries to export")).toBeInTheDocument();
  });

  it("exports a full backup and the countries CSV/XLSX when data is present", async () => {
    const { user } = renderSettings();

    await user.click(screen.getByRole("tab", { name: /backup/i }));

    await user.click(screen.getByRole("button", { name: /Full Backup \(JSON\)/i }));
    expect(mocks.exportFullBackup).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(/Full backup downloaded/i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Countries CSV/i }));
    expect(mocks.exportCountriesCSV).toHaveBeenCalledTimes(1);
    expect(await screen.findByText("CSV downloaded!")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Countries XLSX/i }));
    expect(mocks.exportCountriesXLSX).toHaveBeenCalledTimes(1);
    expect(await screen.findByText("XLSX saved!")).toBeInTheDocument();
  });

  it("does not report success when an export is cancelled, and reports real failures", async () => {
    const { user } = renderSettings();
    await user.click(screen.getByRole("tab", { name: /backup/i }));

    mocks.exportFullBackup.mockResolvedValueOnce("cancelled");
    await user.click(screen.getByRole("button", { name: /Full Backup \(JSON\)/i }));
    await waitFor(() => expect(mocks.exportFullBackup).toHaveBeenCalledTimes(1));
    expect(screen.queryByText(/Full backup (saved|downloaded|shared)/i)).not.toBeInTheDocument();

    mocks.exportFullBackup.mockRejectedValueOnce(new Error("disk full"));
    await user.click(screen.getByRole("button", { name: /Full Backup \(JSON\)/i }));
    expect(await screen.findByText("Export failed. Please try again.")).toBeInTheDocument();

    mocks.exportFullBackup.mockResolvedValueOnce("shared");
    await user.click(screen.getByRole("button", { name: /Full Backup \(JSON\)/i }));
    expect(await screen.findByText(/Full backup shared\. Make sure you saved it somewhere safe\./)).toBeInTheDocument();
  });

  it("ignores a second export tap while the first is still open", async () => {
    const { user } = renderSettings();
    await user.click(screen.getByRole("tab", { name: /backup/i }));
    let finish!: (v: string) => void;
    mocks.exportFullBackup.mockImplementationOnce(() => new Promise((r) => { finish = r; }));

    const button = screen.getByRole("button", { name: /Full Backup \(JSON\)/i });
    await user.click(button);
    await user.click(button);
    expect(mocks.exportFullBackup).toHaveBeenCalledTimes(1);
    finish("cancelled");
  });

  it("previews a restore file and applies the backup on confirmation", async () => {
    mocks.parseBackupFile.mockResolvedValue({
      ok: true,
      raw: { data: true },
      exportedAt: "2024-01-01T10:00:00Z",
      countryCount: 2,
      tripCount: 1,
      customTripCount: 2,
      totalKeys: 5,
    });
    const { user } = renderSettings();

    await user.click(screen.getByRole("tab", { name: /backup/i }));

    const restoreInput = document.querySelector('input[type="file"][accept=".json"]') as HTMLInputElement;
    const file = new File(['{"data":true}'], "backup.json", { type: "application/json" });
    await user.upload(restoreInput, file);

    expect(await screen.findByRole("heading", { name: /Restore Backup/i })).toBeInTheDocument();
    expect(screen.getByText(/2 countries/i)).toBeInTheDocument();
    expect(screen.getByText(/2 custom trip versions/i)).toBeInTheDocument();

    const confirmation = screen.getByRole("alertdialog", { name: /restore backup/i });
    const restoreButton = within(confirmation).getByRole("button", { name: /restore now/i });
    restoreButton.focus();
    fireEvent.keyDown(document, { key: "Tab" });
    expect(within(confirmation).getByRole("button", { name: "Cancel" })).toHaveFocus();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(baseProps.onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "Settings" })).toBeInTheDocument();
    await user.upload(restoreInput, file);
    await screen.findByRole("alertdialog", { name: /restore backup/i });

    await user.click(screen.getByRole("button", { name: /Restore Now/i }));
    expect(mocks.applyBackup).toHaveBeenCalledWith({ data: true });
    expect(await screen.findByText("Restored!")).toBeInTheDocument();
  });

  it("shows an error when the restore file cannot be parsed", async () => {
    mocks.parseBackupFile.mockResolvedValue({ ok: false, msg: "Corrupt backup file" });
    const { user } = renderSettings();

    await user.click(screen.getByRole("tab", { name: /backup/i }));
    const restoreInput = document.querySelector('input[type="file"][accept=".json"]') as HTMLInputElement;
    await user.upload(restoreInput, new File(["nope"], "bad.json", { type: "application/json" }));

    expect(await screen.findByText("Corrupt backup file")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /Restore Backup/i })).not.toBeInTheDocument();
  });

  it("merges imported countries from a CSV file into custom storage", async () => {
    mocks.importCountriesCSV.mockResolvedValue({
      ok: true,
      countries: [{ name: "Japan", lat: 35, lng: 139, bestMonths: [], budget: "₹1L", experiences: [] } as Country],
    });
    localStorage.setItem(LS_KEYS.CUSTOMS, JSON.stringify([{ name: "Japan", lat: 0, lng: 0, bestMonths: [], budget: "₹0", experiences: [] }]));
    const { user } = renderSettings();

    await user.click(screen.getByRole("tab", { name: /backup/i }));
    const importInput = document.querySelector('input[type="file"][accept=".csv"]') as HTMLInputElement;
    await user.upload(importInput, new File(["csv"], "countries.csv", { type: "text/csv" }));

    expect(mocks.importCountriesCSV).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(/Imported 1 countries/i)).toBeInTheDocument();
    const stored = JSON.parse(localStorage.getItem(LS_KEYS.CUSTOMS)!) as Country[];
    expect(stored).toHaveLength(1);
    expect(stored[0].budget).toBe("₹1L");
  });

  it("persists the weekly backup weekday through the schedule selector", async () => {
    const { user } = renderSettings();

    await user.click(screen.getByRole("tab", { name: /backup/i }));
    await user.click(screen.getByRole("button", { name: "Weekly" }));
    await user.selectOptions(screen.getByRole("combobox", { name: "Weekly backup day" }), "Wednesday");

    const stored = JSON.parse(localStorage.getItem(LS_KEYS.BACKUP_SCHEDULE)!) as { weekday: number };
    expect(stored.weekday).toBe(3);
  });

  it("calls onClose from the close button", async () => {
    const onClose = vi.fn();
    const { user } = renderSettings({ onClose });

    await user.click(screen.getByRole("button", { name: /close settings/i }));

    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
