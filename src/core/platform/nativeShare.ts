import type { ShareOptions } from "@capacitor/share";

const SHARE_DIR = "roamwise-shares";
const SHARE_TTL_MS = 24 * 60 * 60 * 1000;
let busy = false;
const BUSY_MESSAGES = new Set(["Share canceled", "Can't share while sharing is in progress"]);

async function exclusive<T>(task: () => Promise<T>): Promise<T> {
  if (busy) throw new DOMException("A share is already open", "AbortError");
  busy = true;
  try {
    return await task();
  } catch (error) {
    if (error instanceof Error && BUSY_MESSAGES.has(error.message)) {
      throw new DOMException("Share cancelled", "AbortError");
    }
    throw error;
  } finally {
    busy = false;
  }
}

async function openShareSheet(options: ShareOptions): Promise<void> {
  const { Share } = await import("@capacitor/share");
  await Share.share(options);
}

/** Open the Android share sheet. Cancellation surfaces as an AbortError, like navigator.share. */
export function shareNativeText(options: ShareOptions): Promise<void> {
  return exclusive(() => openShareSheet(options));
}

function base64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.onerror = () => reject(reader.error ?? new Error("Could not read file"));
    reader.onabort = () => reject(new DOMException("File reading cancelled", "AbortError"));
    reader.readAsDataURL(blob);
  });
}

/**
 * Write a blob to a private cache folder and offer it through the share sheet.
 * Each export gets its own UUID folder so the receiving app sees a clean file
 * name; folders older than a day are pruned on later exports (the receiver may
 * still be reading the file after the chooser closes).
 */
export function shareNativeFile(
  blob: Blob, filename: string, options: Pick<ShareOptions, "title" | "text"> = {},
): Promise<void> {
  // The whole read-write-share sequence is exclusive so a double tap cannot
  // write two files or open two choosers.
  return exclusive(() => writeAndShare(blob, filename, options));
}

async function writeAndShare(
  blob: Blob, filename: string, options: Pick<ShareOptions, "title" | "text">,
): Promise<void> {
  const { Filesystem, Directory } = await import("@capacitor/filesystem");
  try {
    const { files } = await Filesystem.readdir({ path: SHARE_DIR, directory: Directory.Cache });
    await Promise.all(files.filter((file) => file.mtime < Date.now() - SHARE_TTL_MS).map((file) =>
      Filesystem.rmdir({ path: `${SHARE_DIR}/${file.name}`, directory: Directory.Cache, recursive: true }),
    ));
  } catch { /* cache directory may not exist yet */ }
  const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-100) || "export.bin";
  const result = await Filesystem.writeFile({
    path: `${SHARE_DIR}/${crypto.randomUUID()}/${safeName}`,
    directory: Directory.Cache,
    data: await base64(blob),
    recursive: true,
  });
  await openShareSheet({ ...options, files: [result.uri] });
}
