import { isNativeApp } from "./runtime";
import { shareNativeFile } from "./nativeShare";

/**
 * Outcome of a user-initiated file export:
 * - "saved": written through the Save-As picker (close() resolved);
 * - "downloaded": handed to the browser's download manager (the web cannot
 *   observe a download failing afterwards);
 * - "shared": handed to the Android share sheet — the receiving app decides
 *   whether it is stored, so this is not proof of a durable backup;
 * - "cancelled": the traveller dismissed the picker or share sheet.
 */
export type FileSaveOutcome = "saved" | "downloaded" | "shared" | "cancelled";

const isAbort = (error: unknown) => error instanceof DOMException && error.name === "AbortError";

type SaveFilePicker = (opts: unknown) => Promise<FileSystemFileHandle>;

async function saveOnWeb(blob: Blob, filename: string, mimeType: string): Promise<FileSaveOutcome> {
  const picker = (window as unknown as { showSaveFilePicker?: SaveFilePicker }).showSaveFilePicker;
  if (typeof picker === "function") {
    try {
      const ext = filename.split(".").pop() ?? "";
      const handle = await picker.call(window, {
        suggestedName: filename,
        types: [{ description: ext.toUpperCase() + " file", accept: { [mimeType]: ["." + ext] } }],
      });
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      return "saved";
    } catch (err) {
      if (isAbort(err)) return "cancelled";
      // Picker unavailable for this file/permission: fall back to a download.
    }
  }
  downloadFile(blob, filename);
  return "downloaded";
}

/** Manual export: Save-As picker or download on the web, share sheet in the Android app. */
export async function saveFile(
  blob: Blob, filename: string, mimeType: string, shareTitle?: string,
): Promise<FileSaveOutcome> {
  if (!isNativeApp()) return saveOnWeb(blob, filename, mimeType);
  try {
    await shareNativeFile(blob, filename, shareTitle ? { title: shareTitle } : {});
    return "shared";
  } catch (error) {
    if (isAbort(error)) return "cancelled";
    throw error;
  }
}

/**
 * Silent browser download used by web auto-backup. Returns false where silent
 * downloads do not exist (the Android WebView has no download manager).
 */
export function downloadFile(blob: Blob, filename: string): boolean {
  if (isNativeApp()) return false;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  // Delay revocation so the browser has time to start the download.
  setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 500);
  return true;
}
