import { opfsBackupTarget } from "@/core/adapters/backup/opfsBackupTarget";

describe("opfsBackupTarget.readLatest", () => {
  const storage = navigator.storage;
  afterEach(() => {
    Object.defineProperty(navigator, "storage", { configurable: true, value: storage });
  });

  it("returns null instead of rejecting when private storage access fails", async () => {
    Object.defineProperty(navigator, "storage", {
      configurable: true,
      value: { getDirectory: () => Promise.reject(new DOMException("denied", "SecurityError")) },
    });

    await expect(opfsBackupTarget.readLatest()).resolves.toBeNull();
  });
});
