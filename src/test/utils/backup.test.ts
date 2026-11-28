import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  autoBackupIfOverdue,
  csvCell,
  csvEscape,
  exportCountriesCSV,
  exportCountriesXLSX,
  exportFullBackup,
  getBackupFrequency,
  getBackupSchedule,
  getLastBackupLabel,
  hasAnyLocalData,
  getNextBackupLabel,
  importCountriesCSV,
  importFullBackup,
  isBackupOverdue,
  parseBackupFile,
  applyBackup,
  MAX_BACKUP_FILE_BYTES,
  MAX_CSV_FILE_BYTES,
  setBackupFrequency,
  setBackupSchedule,
} from "@/utils/backup.ts";
import { LS_KEYS } from "@/core/lsKeys.ts";
import type { Country } from "@/core/types.ts";
import { tripStructure } from "@/core/utils/tripRefinement";
import { getStorageAdapter, setStorageAdapter } from "@/core/storage";

function createFile(content: string, name = "test.json"): File {
  return new File([content], name, { type: "application/json" });
}

function installSavePicker() {
  const blobs: Blob[] = [];
  const write = vi.fn(async (blob: Blob) => {
    blobs.push(blob);
  });
  const close = vi.fn(async () => {});
  const createWritable = vi.fn(async () => ({ write, close }));
  const showSaveFilePicker = vi.fn(async () => ({ createWritable }));

  Object.defineProperty(window, "showSaveFilePicker", {
    configurable: true,
    writable: true,
    value: showSaveFilePicker,
  });

  return { blobs, write, close, createWritable, showSaveFilePicker };
}

function readBlobAsText(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(blob);
  });
}

function readBlobAsBytes(blob: Blob): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(blob);
  });
}

describe("backup import/export helpers — P0", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([
    ["preview", parseBackupFile],
    ["restore", importFullBackup],
    ["CSV import", importCountriesCSV],
  ] as const)("reports a file read failure during %s without changing existing data", async (_, read) => {
    localStorage.setItem(LS_KEYS.MY_LIST, JSON.stringify(["Peru"]));
    vi.spyOn(FileReader.prototype, "readAsText").mockImplementation(function (this: FileReader) {
      this.dispatchEvent(new ProgressEvent("error"));
    });

    await expect(read(createFile("unreadable"))).resolves.toEqual({ ok: false, msg: "Failed to read file" });
    expect(JSON.parse(localStorage.getItem(LS_KEYS.MY_LIST)!)).toEqual(["Peru"]);
    expect(localStorage.getItem(LS_KEYS.LAST_BACKUP)).toBeNull();
  });

  it.each([
    ["missing version", JSON.stringify({ data: {} }), /Unsupported backup version \(unknown\)/],
    ["future version", JSON.stringify({ version: 999, data: {} }), /Unsupported backup version \(999\)/],
    ["malformed JSON", "{truncated", /invalid JSON/],
  ])("rejects %s on direct file restore without overwriting local data", async (_, content, message) => {
    localStorage.setItem(LS_KEYS.MY_LIST, JSON.stringify(["Peru"]));
    await expect(importFullBackup(createFile(content))).resolves.toEqual({ ok: false, msg: expect.stringMatching(message) });
    expect(JSON.parse(localStorage.getItem(LS_KEYS.MY_LIST)!)).toEqual(["Peru"]);
    expect(localStorage.getItem(LS_KEYS.LAST_BACKUP)).toBeNull();
  });

  it("previews a legacy undated backup but rejects one without a version", async () => {
    await expect(parseBackupFile(createFile('{"version":1,"data":{}}'))).resolves.toMatchObject({
      ok: true, exportedAt: "Unknown", totalKeys: 0,
    });
    await expect(parseBackupFile(createFile('{"data":{}}'))).resolves.toEqual({
      ok: false, msg: expect.stringContaining("Unsupported backup version (unknown)"),
    });
  });

  it("exports corrupt raw values for recovery without silently converting or deleting them", async () => {
    localStorage.setItem(LS_KEYS.CUSTOMS, "{truncated");
    const picker = installSavePicker();
    await exportFullBackup();
    const exported = JSON.parse(await readBlobAsText(picker.blobs[0]));
    expect(exported.data[LS_KEYS.CUSTOMS]).toBe("{truncated");
    const result = await importFullBackup(createFile(JSON.stringify(exported)));
    expect(result.msg).toContain("1 skipped");
    expect(localStorage.getItem(LS_KEYS.CUSTOMS)).toBe("{truncated");
  });

  it("handles null data arrays and a corrupt backup timestamp without hiding the overdue state", () => {
    for (const key of [LS_KEYS.MY_LIST, LS_KEYS.CUSTOMS, LS_KEYS.SAVED_TRIPS]) {
      localStorage.setItem(key, "null");
    }
    expect(hasAnyLocalData()).toBe(false);
    expect(isBackupOverdue()).toBe(false);
    expect(autoBackupIfOverdue()).toBe(false);
    localStorage.setItem(LS_KEYS.LAST_BACKUP, JSON.stringify("invalid-date"));
    expect(getLastBackupLabel()).toBe("Never");
    expect(isBackupOverdue()).toBe(true);
  });

  it.each([
    ["weekly", {}, "2026-06-17T08:00:00", false],
    ["weekly", {}, "2026-06-09T12:00:00", true],
    ["weekly", {}, "2026-06-15T12:00:00", false],
    ["weekly", {}, "2026-06-13T12:00:00", true],
    ["monthly", { monthDay: 20 }, "2026-05-19T12:00:00", true],
    ["monthly", { monthDay: 20 }, "2026-05-21T12:00:00", false],
    ["monthly", {}, "2026-05-31T12:00:00", true],
  ] as const)("checks %s schedule %j against last backup %s", (frequency, schedule, last, overdue) => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-17T12:00:00"));
    setBackupFrequency(frequency);
    setBackupSchedule(schedule);
    localStorage.setItem(LS_KEYS.LAST_BACKUP, JSON.stringify(last));
    expect(isBackupOverdue()).toBe(overdue);
  });

  it("uses default schedule fields for the next backup, including a full week when today is due", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 5, 14, 12));
    setBackupSchedule({});
    setBackupFrequency("weekly");
    expect(getNextBackupLabel()).toBe(`Sun, ${new Date(2026, 5, 21).toLocaleDateString(undefined, { month: "short", day: "numeric" })}`);
    setBackupFrequency("monthly");
    expect(getNextBackupLabel()).toBe(new Date(2026, 6, 1).toLocaleDateString(undefined, { month: "short", day: "numeric" }));
  });

  it("backs up and restores validated custom versions and their active selection, but not a pending handoff", async () => {
    const stops = [{ name: "Norway", plan: { duration: "1 day", days: [{ label: "Day 1 — Oslo", activities: ["Tram to the park"] }], costPerPerson: "₹20K", note: "" } }];
    const store = { schemaVersion: 1, routes: [{ routeKey: "route", activeId: "v1", versions: [{ id: "v1", name: "Car-free", createdAt: "2026-11-22T00:00:00.000Z", updatedAt: "2026-11-22T00:00:00.000Z", structure: tripStructure(stops), stops }] }] };
    localStorage.setItem(LS_KEYS.TRIP_VERSIONS, JSON.stringify(store));
    expect(hasAnyLocalData()).toBe(true);
    expect(isBackupOverdue()).toBe(true);
    localStorage.setItem(LS_KEYS.REFINEMENT_DRAFT, JSON.stringify({ question: "Temporary draft" }));
    const picker = installSavePicker();
    await exportFullBackup();
    const exported = JSON.parse(await readBlobAsText(picker.blobs[0]));
    expect(exported.data[LS_KEYS.TRIP_VERSIONS]).toEqual(store);
    expect(exported.data[LS_KEYS.REFINEMENT_DRAFT]).toBeUndefined();
    localStorage.clear();
    const preview = await parseBackupFile(createFile(JSON.stringify(exported)));
    expect(preview.ok && preview.customTripCount).toBe(1);
    const restored = await importFullBackup(createFile(JSON.stringify(exported)));
    expect(restored.ok).toBe(true);
    expect(JSON.parse(localStorage.getItem(LS_KEYS.TRIP_VERSIONS) ?? "{}")).toEqual(store);
    const invalid = { ...exported, data: { [LS_KEYS.TRIP_VERSIONS]: { schemaVersion: 99, routes: [] } } };
    await importFullBackup(createFile(JSON.stringify(invalid)));
    expect(JSON.parse(localStorage.getItem(LS_KEYS.TRIP_VERSIONS) ?? "{}")).toEqual(store);
  });

  it("restores localStorage data from a valid full backup file", async () => {
    const backup = {
      version: 1,
      exportedAt: "2026-06-15T00:00:00.000Z",
      data: {
        [LS_KEYS.MY_LIST]: ["Japan", "Vietnam"],
        [LS_KEYS.CUSTOMS]: [{ name: "Brazil", lat: -14.2, lng: -51.9, bestMonths: [], budget: "", experiences: [] }],
      },
    };

    const result = await importFullBackup(createFile(JSON.stringify(backup), "backup.json"));

    expect(result).toEqual({
      ok: true,
      msg: "Restored 2 items. Reload the page to see changes.",
    });
    expect(JSON.parse(localStorage.getItem(LS_KEYS.MY_LIST) ?? "[]")).toEqual(["Japan", "Vietnam"]);
    expect(JSON.parse(localStorage.getItem(LS_KEYS.CUSTOMS) ?? "[]")).toEqual([
      { name: "Brazil", lat: -14.2, lng: -51.9, bestMonths: [], budget: "", experiences: [] },
    ]);
    expect(localStorage.getItem(LS_KEYS.LAST_BACKUP)).not.toBeNull();
  });

  it("returns an error for an invalid full backup file", async () => {
    const result = await importFullBackup(createFile(JSON.stringify({ version: 1 }), "backup.json"));

    expect(result).toEqual({
      ok: false,
      msg: "Invalid backup file — missing data field",
    });
  });

  it("previews supported fields from an old backup without counting retired plans", async () => {
    const backup = {
      version: 1,
      exportedAt: "2026-06-15T00:00:00.000Z",
      data: {
        [LS_KEYS.MY_LIST]: ["Japan", "Vietnam", "Peru"],
        [LS_KEYS.CUSTOMS]: [{ name: "Brazil" }],
        [LS_KEYS.SAVED_TRIPS]: [{ id: "t1", name: "Japan", stops: [] }],
        tp_ai_plans: { Japan: [{ id: "a" }, { id: "b" }], Peru: [{ id: "c" }] },
      },
    };

    const preview = await parseBackupFile(createFile(JSON.stringify(backup), "backup.json"));

    expect(preview.ok).toBe(true);
    if (!preview.ok) return;
    expect(preview.countryCount).toBe(3);
    expect(preview.tripCount).toBe(1);
    expect(preview.customTripCount).toBe(0);
    expect(preview.totalKeys).toBe(3);
    expect(preview.exportedAt).toBe("2026-06-15T00:00:00.000Z");
  });

  it("rejects a backup preview with a missing data field or a future version", async () => {
    const noData = await parseBackupFile(createFile(JSON.stringify({ version: 1 }), "b.json"));
    expect(noData).toEqual({ ok: false, msg: "Invalid backup file — missing data field" });

    const future = await parseBackupFile(createFile(JSON.stringify({ version: 999, data: {} }), "b.json"));
    expect(future.ok).toBe(false);
    if (!future.ok) expect(future.msg).toMatch(/Unsupported backup version/);
  });

  it("previews and restores supported fields from the complete original 11-key format", async () => {
    const data = {
      tp_my_list: ["Japan", "Vietnam"],
      tp_customs: [{ name: "Brazil" }],
      tp_deleted: ["Peru"],
      tp_home_country: "India",
      tp_features: { llmPlanning: true, pdfExport: false },
      tp_visited: ["Japan"],
      tp_favorites: ["Vietnam"],
      tp_trip_customs: [],
      tp_trip_deleted: [],
      tp_llm_provider: "gemini",
      tp_ai_plans: { Japan: [{}] },
    };
    const preview = await parseBackupFile(createFile(JSON.stringify({
      version: 1, exportedAt: "2026-06-15T00:00:00.000Z", data,
    }), "original-backup.json"));
    expect(preview.ok).toBe(true);
    if (!preview.ok) return;
    expect(preview.totalKeys).toBe(5);
    expect(preview.countryCount).toBe(2);
    expect(applyBackup(preview.raw).msg).toMatch(/Restored 5 items/);
    expect(JSON.parse(localStorage.getItem(LS_KEYS.MY_LIST)!)).toEqual(data.tp_my_list);
    expect(JSON.parse(localStorage.getItem(LS_KEYS.CUSTOMS)!)).toEqual(data.tp_customs);
    expect(JSON.parse(localStorage.getItem(LS_KEYS.DELETED)!)).toEqual(data.tp_deleted);
    expect(JSON.parse(localStorage.getItem(LS_KEYS.HOME_COUNTRY)!)).toBe("India");
    expect(JSON.parse(localStorage.getItem(LS_KEYS.FEATURES)!)).toEqual({ pdfExport: false });
    for (const key of ["tp_visited", "tp_favorites", "tp_trip_customs", "tp_trip_deleted", "tp_llm_provider", "tp_ai_plans"]) {
      expect(localStorage.getItem(key)).toBeNull();
    }
  });

  it("rejects a backup preview with too many unknown keys or invalid JSON", async () => {
    const junk = { version: 1, data: { a: 1, b: 2, c: 3, d: 4, e: 5, f: 6 } };
    const tooMany = await parseBackupFile(createFile(JSON.stringify(junk), "b.json"));
    expect(tooMany).toEqual({ ok: false, msg: "Backup contains too many unrecognized keys — may be corrupted" });

    const bad = await parseBackupFile(createFile("{not json", "b.json"));
    expect(bad).toEqual({ ok: false, msg: "Could not parse backup file — invalid JSON" });
  });

  it("applies a valid backup to storage and rejects an unsupported version", () => {
    const ok = applyBackup({
      version: 1,
      exportedAt: "2026-06-15T00:00:00.000Z",
      data: { [LS_KEYS.MY_LIST]: ["Japan"], [LS_KEYS.HOME_COUNTRY]: "India" },
    });
    expect(ok.ok).toBe(true);
    expect(ok.msg).toMatch(/Restored 2 items/);
    expect(JSON.parse(localStorage.getItem(LS_KEYS.MY_LIST) ?? "[]")).toEqual(["Japan"]);
    expect(localStorage.getItem(LS_KEYS.LAST_BACKUP)).not.toBeNull();

    const bad = applyBackup({ version: 999, exportedAt: "", data: {} } as never);
    expect(bad.ok).toBe(false);
    expect(bad.msg).toMatch(/Unsupported backup version/);
  });

  it("restores supported old-backup fields without reviving or deleting retired data", () => {
    localStorage.setItem("tp_llm_keys", "retired-local-only-fixture");
    localStorage.setItem("tp_ai_plans", "inert-existing-plan-fixture");
    const result = applyBackup({
      version: 1, exportedAt: "",
      data: {
        [LS_KEYS.MY_LIST]: ["Japan"],
        [LS_KEYS.FEATURES]: { llmPlanning: true, tripRefinement: false, pdfExport: "false" },
        tp_ai_plans: { Japan: [{}] },
        tp_llm_keys: { retired: "do-not-import-fixture" },
        tp_llm_provider: "gemini",
      },
    });
    expect(result.ok).toBe(true);
    expect(JSON.parse(localStorage.getItem(LS_KEYS.MY_LIST)!)).toEqual(["Japan"]);
    expect(JSON.parse(localStorage.getItem(LS_KEYS.FEATURES)!)).toEqual({ tripRefinement: false });
    expect(localStorage.getItem("tp_llm_keys")).toBe("retired-local-only-fixture");
    expect(localStorage.getItem("tp_ai_plans")).toBe("inert-existing-plan-fixture");
    expect(localStorage.getItem("tp_llm_provider")).toBeNull();
  });

  it("skips malformed keys on apply so corrupt data can't poison storage", () => {
    localStorage.setItem(LS_KEYS.DELETED, JSON.stringify(["Japan"]));
    const result = applyBackup({
      version: 1,
      exportedAt: "2026-06-15T00:00:00.000Z",
      data: {
        [LS_KEYS.MY_LIST]: ["Japan", "Peru"],          // valid string[]
        [LS_KEYS.DELETED]: { not: "an array" },        // invalid — must be skipped
        [LS_KEYS.CUSTOMS]: [{ noName: true }],         // invalid — entries need a name
        [LS_KEYS.BUDGET_BASIS]: "bogus",               // invalid — not a known basis
      },
    });
    expect(result.ok).toBe(true);
    expect(result.msg).toMatch(/Restored 1 items \(3 skipped — invalid format\)/);
    // Valid key written; malformed keys left untouched
    expect(JSON.parse(localStorage.getItem(LS_KEYS.MY_LIST) ?? "[]")).toEqual(["Japan", "Peru"]);
    expect(JSON.parse(localStorage.getItem(LS_KEYS.DELETED) ?? "[]")).toEqual(["Japan"]);
    expect(localStorage.getItem(LS_KEYS.CUSTOMS)).toBeNull();
    expect(localStorage.getItem(LS_KEYS.BUDGET_BASIS)).toBeNull();
  });

  it("skips malformed keys on file import", async () => {
    const backup = {
      version: 1,
      exportedAt: "2026-06-15T00:00:00.000Z",
      data: {
        [LS_KEYS.MY_LIST]: ["Japan"],
        [LS_KEYS.SAVED_TRIPS]: "corrupt-string",
      },
    };
    const result = await importFullBackup(createFile(JSON.stringify(backup), "backup.json"));
    expect(result.ok).toBe(true);
    expect(result.msg).toMatch(/Restored 1 items \(1 skipped — invalid format\)/);
    expect(localStorage.getItem(LS_KEYS.SAVED_TRIPS)).toBeNull();
  });

  it("gets and sets backup frequency with a monthly default", () => {
    expect(getBackupFrequency()).toBe("monthly");

    setBackupFrequency("daily");

    expect(getBackupFrequency()).toBe("daily");
    expect(localStorage.getItem(LS_KEYS.BACKUP_FREQUENCY)).toBe(JSON.stringify("daily"));
  });

  it("gets and sets backup schedule with sensible defaults", () => {
    expect(getBackupSchedule()).toEqual({ weekday: 0, monthDay: 1 });

    setBackupSchedule({ weekday: 3, monthDay: 15 });

    expect(getBackupSchedule()).toEqual({ weekday: 3, monthDay: 15 });
    expect(JSON.parse(localStorage.getItem(LS_KEYS.BACKUP_SCHEDULE) ?? "{}")).toEqual({
      weekday: 3,
      monthDay: 15,
    });
  });

  it("treats never frequency as never overdue", () => {
    setBackupFrequency("never");
    localStorage.setItem(LS_KEYS.CUSTOMS, JSON.stringify([{ name: "Japan" }]));

    expect(isBackupOverdue()).toBe(false);
  });

  it("does not nag when there is no last backup and no user data", () => {
    setBackupFrequency("monthly");

    expect(isBackupOverdue()).toBe(false);
  });

  it("is overdue when there is no last backup but user customs data exists", () => {
    setBackupFrequency("monthly");
    localStorage.setItem(LS_KEYS.CUSTOMS, JSON.stringify([{ name: "Japan" }]));

    expect(isBackupOverdue()).toBe(true);
  });

  it("checks daily backup schedules across the 24-hour threshold", () => {
    setBackupFrequency("daily");

    localStorage.setItem(
      LS_KEYS.LAST_BACKUP,
      JSON.stringify(new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString()),
    );
    expect(isBackupOverdue()).toBe(true);

    localStorage.setItem(
      LS_KEYS.LAST_BACKUP,
      JSON.stringify(new Date(Date.now() - 23 * 60 * 60 * 1000).toISOString()),
    );
    expect(isBackupOverdue()).toBe(false);
  });

  it("formats last and next backup labels", () => {
    expect(getLastBackupLabel()).toBe("Never");

    const dateSpy = vi.spyOn(Date.prototype, "toLocaleDateString").mockReturnValue("Jun 15, 2026, 09:00 PM");
    localStorage.setItem(LS_KEYS.LAST_BACKUP, JSON.stringify("2026-06-15T15:30:00.000Z"));
    expect(getLastBackupLabel()).toBe("Jun 15, 2026, 09:00 PM");

    setBackupFrequency("never");
    expect(getNextBackupLabel()).toBe("Disabled");

    setBackupFrequency("daily");
    expect(getNextBackupLabel()).toBe("Tomorrow");

    dateSpy.mockRestore();
  });

  it("handles weekly and monthly overdue schedules", () => {
    vi.useFakeTimers();

    vi.setSystemTime(new Date("2026-06-17T12:00:00.000Z"));
    setBackupFrequency("weekly");
    setBackupSchedule({ weekday: 1, monthDay: 15 });
    localStorage.setItem(LS_KEYS.LAST_BACKUP, JSON.stringify("2026-06-14T08:00:00.000Z"));
    expect(isBackupOverdue()).toBe(true);
    expect(getNextBackupLabel()).toContain("Mon, ");

    setBackupFrequency("monthly");
    setBackupSchedule({ monthDay: 15, weekday: 1 });
    localStorage.setItem(LS_KEYS.LAST_BACKUP, JSON.stringify("2026-06-10T08:00:00.000Z"));
    expect(isBackupOverdue()).toBe(true);

    localStorage.setItem(LS_KEYS.LAST_BACKUP, JSON.stringify("2026-06-16T08:00:00.000Z"));
    expect(isBackupOverdue()).toBe(false);

    // Monthly next-label branches: before the target day (this month) and after it (next month)
    setBackupSchedule({ monthDay: 20, weekday: 1 });
    vi.setSystemTime(new Date("2026-06-10T12:00:00.000Z"));
    expect(getNextBackupLabel()).toBeTruthy();
    vi.setSystemTime(new Date("2026-06-25T12:00:00.000Z"));
    expect(getNextBackupLabel()).toBeTruthy();

    vi.useRealTimers();
  });

  it("escapes commas, quotes, and newlines for CSV output", () => {
    expect(csvEscape("Tokyo, Japan")).toBe('"Tokyo, Japan"');
    expect(csvEscape('He said "hello"')).toBe('"He said ""hello"""');
    expect(csvEscape("Line 1\nLine 2")).toBe('"Line 1\nLine 2"');
  });

  it("converts arrays, objects, undefined values, and cities into CSV-safe cells", () => {
    const country: Country = {
      name: "India",
      lat: 20.5937,
      lng: 78.9629,
      bestMonths: ["October", "November"],
      budget: "₹120K",
      experiences: ["Food", "Culture"],
      cities: [{ name: "Delhi", lat: 28.6139, lng: 77.209 }],
      notes: "Great food, busy streets",
    };

    expect(csvCell(country, "bestMonths")).toBe("October; November");
    expect(csvCell(country, "experiences")).toBe("Food; Culture");
    expect(csvCell(country, "cities")).toBe('"[{""name"":""Delhi"",""lat"":28.6139,""lng"":77.209}]"');
    expect(csvCell({ ...country, meta: { label: "Guide", url: "https://example.com" } } as Country, "meta")).toBe(
      '"{""label"":""Guide"",""url"":""https://example.com""}"',
    );
    expect(csvCell(country, "unknownColumn")).toBe("");
  });

  it("parses quoted CSV rows and maps them into country objects", async () => {
    const csv = [
      "name,region,lat,lng,bestMonths,worstMonths,budget,experiences,combo,avoid,landmark,stopoverNote,notes,cities",
      'Japan,Asia,35.6762,139.6503,"March; April","June; July",₹180K,"Food; Temples","South Korea; Taiwan","Typhoon season",Fuji,"Great stopover","Line 1, with comma\nLine 2","[{""name"":""Tokyo"",""lat"":35.6,""lng"":139.7,""bestMonths"":[""March""],""notes"":""Big city""}]"',
      ',Asia,0,0,,,,,,,,,,',
    ].join("\n");

    const result = await importCountriesCSV(createFile(csv, "countries.csv"));

    expect(result).toEqual({
      ok: true,
      msg: "Parsed 1 countries",
      countries: [
        {
          name: "Japan",
          region: "Asia",
          lat: 35.6762,
          lng: 139.6503,
          bestMonths: ["March", "April"],
          worstMonths: ["June", "July"],
          budget: "₹180K",
          experiences: ["Food", "Temples"],
          combo: ["South Korea", "Taiwan"],
          avoid: ["Typhoon season"],
          landmark: "Fuji",
          stopoverNote: "Great stopover",
          notes: "Line 1, with comma\nLine 2",
          cities: [{ name: "Tokyo", lat: 35.6, lng: 139.7, bestMonths: ["March"], notes: "Big city" }],
        },
      ],
    });
  });

  it("exports full backups, CSV, and XLSX files through the save picker", async () => {
    const picker = installSavePicker();
    localStorage.setItem(LS_KEYS.MY_LIST, JSON.stringify(["Japan"]));
    localStorage.setItem(LS_KEYS.CUSTOMS, JSON.stringify([{ name: "Japan" }]));
    localStorage.setItem(LS_KEYS.BUDGET_BASIS, JSON.stringify("family4"));
    localStorage.setItem("tp_llm_keys", JSON.stringify({ retired: "local-only-fixture" }));
    localStorage.setItem("tp_ai_plans", JSON.stringify({ Japan: [{}] }));
    localStorage.setItem("tp_llm_provider", JSON.stringify("gemini"));
    localStorage.setItem(LS_KEYS.FEATURES, JSON.stringify({ llmPlanning: true, tripRefinement: false }));

    const country: Country = {
      name: "Japan",
      region: "Asia",
      lat: 35.6762,
      lng: 139.6503,
      bestMonths: ["March"],
      budget: "₹180K",
      experiences: ["Food"],
      cities: [{ name: "Tokyo", lat: 35.6, lng: 139.7 }],
    };

    await exportFullBackup();
    await exportCountriesCSV([country]);
    await exportCountriesXLSX([country]);

    expect(picker.showSaveFilePicker).toHaveBeenCalledTimes(3);
    expect(localStorage.getItem(LS_KEYS.LAST_BACKUP)).not.toBeNull();

    const backupJson = JSON.parse(await readBlobAsText(picker.blobs[0])) as {
      data: Record<string, unknown>;
    };
    expect(backupJson.data[LS_KEYS.MY_LIST]).toEqual(["Japan"]);
    expect(backupJson.data[LS_KEYS.CUSTOMS]).toEqual([{ name: "Japan" }]);
    expect(backupJson.data[LS_KEYS.BUDGET_BASIS]).toBe("family4");
    expect(backupJson.data.tp_llm_keys).toBeUndefined();
    expect(backupJson.data.tp_ai_plans).toBeUndefined();
    expect(backupJson.data.tp_llm_provider).toBeUndefined();
    expect(backupJson.data[LS_KEYS.FEATURES]).toEqual({ tripRefinement: false });

    const csvText = await readBlobAsText(picker.blobs[1]);
    expect(csvText).toContain("name,region,lat,lng");
    expect(csvText).toContain("Japan,Asia,35.6762,139.6503");

    const xlsxBytes = await readBlobAsBytes(picker.blobs[2]);
    expect(picker.blobs[2].type).toBe(
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    expect(Array.from(xlsxBytes.slice(0, 4))).toEqual([80, 75, 3, 4]);
  });

  it("triggers an automatic download when overdue", () => {
    vi.useFakeTimers();
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      writable: true,
      value: vi.fn(() => "blob:test"),
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      configurable: true,
      writable: true,
      value: vi.fn(),
    });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    localStorage.setItem(LS_KEYS.CUSTOMS, JSON.stringify([{ name: "Japan" }]));
    setBackupFrequency("monthly");

    expect(autoBackupIfOverdue()).toBe(true);
    expect(URL.createObjectURL).toHaveBeenCalled();
    expect(click).toHaveBeenCalled();
    expect(document.querySelectorAll("a[download]").length).toBe(1);

    vi.runAllTimers();

    expect(document.querySelectorAll("a[download]").length).toBe(0);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:test");
  });

  it("returns an error when the CSV is missing the name column", async () => {
    const csv = "region,lat,lng\nAsia,35.6762,139.6503";

    const result = await importCountriesCSV(createFile(csv, "countries.csv"));

    expect(result).toEqual({
      ok: false,
      msg: "CSV must have a 'name' column",
    });
  });

  it("returns an error for an empty CSV file", async () => {
    const result = await importCountriesCSV(createFile("", "countries.csv"));

    expect(result).toEqual({
      ok: false,
      msg: "CSV has no data rows",
    });
  });

  it("does not record a backup when the Save-As picker is cancelled", async () => {
    Object.defineProperty(window, "showSaveFilePicker", {
      configurable: true,
      writable: true,
      value: vi.fn(async () => { throw new DOMException("The user aborted a request.", "AbortError"); }),
    });
    localStorage.setItem(LS_KEYS.MY_LIST, JSON.stringify(["Japan"]));

    await expect(exportFullBackup()).resolves.toBe("cancelled");
    expect(localStorage.getItem(LS_KEYS.LAST_BACKUP)).toBeNull();
    await expect(exportCountriesCSV([{ name: "Japan" } as Country])).resolves.toBe("cancelled");
  });

  it("rejects oversized backup and CSV picks before reading them", async () => {
    const read = vi.spyOn(FileReader.prototype, "readAsText");
    const huge = (cap: number, name: string) => {
      const file = createFile("{}", name);
      Object.defineProperty(file, "size", { value: cap + 1 });
      return file;
    };

    await expect(parseBackupFile(huge(MAX_BACKUP_FILE_BYTES, "video.mp4"))).resolves.toMatchObject({ ok: false, msg: expect.stringContaining("too large") });
    await expect(importFullBackup(huge(MAX_BACKUP_FILE_BYTES, "video.mp4"))).resolves.toMatchObject({ ok: false });
    await expect(importCountriesCSV(huge(MAX_CSV_FILE_BYTES, "big.csv"))).resolves.toMatchObject({ ok: false });
    expect(read).not.toHaveBeenCalled();
  });
});

describe("backup restore atomicity", () => {
  const original = getStorageAdapter();
  afterEach(() => setStorageAdapter(original));

  function droppingAdapter(dropKey: string) {
    const backing = new Map<string, string>([
      [LS_KEYS.MY_LIST, JSON.stringify(["Peru"])],
      [LS_KEYS.SAVED_TRIPS, JSON.stringify([{ id: "old", name: "Peru", stops: [] }])],
    ]);
    setStorageAdapter({
      getItem: (k) => backing.get(k) ?? null,
      // Mirrors the web adapter: a quota failure is swallowed, the value is not stored.
      setItem: (k, v) => { if (k !== dropKey) backing.set(k, v); },
      removeItem: (k) => { backing.delete(k); },
    });
    return backing;
  }

  const backup = {
    version: 1,
    exportedAt: "2026-11-01T00:00:00.000Z",
    data: {
      [LS_KEYS.MY_LIST]: ["Japan"],
      [LS_KEYS.HOME_COUNTRY]: "Germany",
      [LS_KEYS.SAVED_TRIPS]: [{ id: "new", name: "Japan", stops: [] }],
    },
  };

  it("rolls back every restored key and reports failure when a write is dropped", () => {
    const backing = droppingAdapter(LS_KEYS.SAVED_TRIPS);

    const result = applyBackup(backup);

    expect(result.ok).toBe(false);
    expect(result.msg).toContain("existing data was kept");
    expect(JSON.parse(backing.get(LS_KEYS.MY_LIST)!)).toEqual(["Peru"]);
    expect(backing.has(LS_KEYS.HOME_COUNTRY)).toBe(false);
    expect(backing.has(LS_KEYS.LAST_BACKUP)).toBe(false);
  });

  it("does not claim a file import succeeded when storage drops a write", async () => {
    droppingAdapter(LS_KEYS.HOME_COUNTRY);

    const result = await importFullBackup(createFile(JSON.stringify(backup)));

    expect(result).toEqual({ ok: false, msg: expect.stringContaining("Could not restore") });
  });

  it("rolls back earlier writes when an adapter throws midway through restore", () => {
    const backing = droppingAdapter(LS_KEYS.SAVED_TRIPS);
    setStorageAdapter({
      getItem: (key) => backing.get(key) ?? null,
      setItem: (key, value) => {
        if (key === LS_KEYS.SAVED_TRIPS) throw new DOMException("Quota", "QuotaExceededError");
        backing.set(key, value);
      },
      removeItem: (key) => { backing.delete(key); },
    });
    expect(applyBackup(backup)).toMatchObject({ ok: false, msg: expect.stringContaining("existing data was kept") });
    expect(JSON.parse(backing.get(LS_KEYS.MY_LIST)!)).toEqual(["Peru"]);
    expect(backing.has(LS_KEYS.HOME_COUNTRY)).toBe(false);
  });

  it("reports incomplete rollback rather than claiming the original data is intact", () => {
    const backing = droppingAdapter(LS_KEYS.SAVED_TRIPS);
    setStorageAdapter({
      getItem: (key) => backing.get(key) ?? null,
      setItem: (key, value) => {
        if (key === LS_KEYS.SAVED_TRIPS || value === JSON.stringify(["Peru"])) return;
        backing.set(key, value);
      },
      removeItem: (key) => { backing.delete(key); },
    });
    expect(applyBackup(backup)).toMatchObject({ ok: false, msg: expect.stringContaining("some previous data could not be put back") });
    expect(backing.has(LS_KEYS.LAST_BACKUP)).toBe(false);
  });

  it("continues recovery when rollback operations throw and reports the failure", () => {
    const backing = droppingAdapter(LS_KEYS.SAVED_TRIPS);
    setStorageAdapter({
      getItem: (key) => backing.get(key) ?? null,
      setItem: (key, value) => {
        if (key === LS_KEYS.SAVED_TRIPS || value === JSON.stringify(["Peru"])) throw new Error("storage unavailable");
        backing.set(key, value);
      },
      removeItem: () => { throw new Error("remove unavailable"); },
    });
    expect(applyBackup(backup)).toMatchObject({ ok: false, msg: expect.stringContaining("some previous data could not be put back") });
  });

  it("does not claim rollback is intact when storage becomes unreadable after a write", () => {
    const originalList = JSON.stringify(["Peru"]);
    const backing = new Map<string, string>([[LS_KEYS.MY_LIST, originalList]]);
    let unreadable = false;
    setStorageAdapter({
      getItem: (key) => {
        if (unreadable) throw new Error("storage access revoked");
        return backing.get(key) ?? null;
      },
      setItem: (key, value) => {
        backing.set(key, value);
        unreadable = true;
      },
      removeItem: (key) => { backing.delete(key); },
    });

    expect(applyBackup(backup)).toEqual({
      ok: false, msg: expect.stringContaining("some previous data could not be put back"),
    });
    expect(backing.get(LS_KEYS.MY_LIST)).toBe(originalList);
    expect(backing.has(LS_KEYS.LAST_BACKUP)).toBe(false);
  });
});
