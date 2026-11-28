import { exportFullBackup, backupToTarget, getBackupTargetKind, setBackupTargetKind, autoBackupIfOverdue } from "@/utils/backup";
import { shareNativeFile } from "@/core/platform/nativeShare";
import { LS_KEYS } from "@/core/lsKeys";

vi.mock("@/core/platform/runtime", () => ({ isNativeApp: () => true }));
vi.mock("@/core/platform/nativeShare", () => ({ shareNativeFile: vi.fn(), shareNativeText: vi.fn() }));
vi.mock("@/core/platform/selectBackupTarget", () => ({
  defaultBackupTargetKind: () => "opfs",
  getBackupTarget: () => ({ isReady: async () => false, write: vi.fn(), readLatest: async () => null }),
}));

describe("backup in the Android app", () => {
  beforeEach(() => {
    vi.mocked(shareNativeFile).mockReset();
    localStorage.setItem(LS_KEYS.SAVED_TRIPS, JSON.stringify([{ id: "t", name: "Goa", stops: [] }]));
  });

  it("shares a manual backup but never treats the hand-off as a confirmed backup", async () => {
    vi.mocked(shareNativeFile).mockResolvedValue(undefined);
    await expect(exportFullBackup()).resolves.toBe("shared");
    expect(shareNativeFile).toHaveBeenCalledWith(expect.any(Blob), expect.stringMatching(/^roamwise-backup-.*\.json$/), { title: "Roamwise backup" });
    expect(localStorage.getItem(LS_KEYS.LAST_BACKUP)).toBeNull();
  });

  it("maps a cancelled share to 'cancelled' and surfaces real failures", async () => {
    vi.mocked(shareNativeFile).mockRejectedValueOnce(new DOMException("Share cancelled", "AbortError"));
    await expect(exportFullBackup()).resolves.toBe("cancelled");
    vi.mocked(shareNativeFile).mockRejectedValueOnce(new Error("No activity found"));
    await expect(exportFullBackup()).rejects.toThrow("No activity found");
    expect(localStorage.getItem(LS_KEYS.LAST_BACKUP)).toBeNull();
  });

  it("keeps silent backups private and reports an unavailable target honestly", async () => {
    setBackupTargetKind("download");
    expect(getBackupTargetKind()).toBe("opfs");
    await expect(backupToTarget()).resolves.toMatchObject({ ok: false });
    expect(autoBackupIfOverdue()).toBe(false);
    expect(localStorage.getItem(LS_KEYS.LAST_BACKUP)).toBeNull();
    expect(shareNativeFile).not.toHaveBeenCalled();
  });
});
