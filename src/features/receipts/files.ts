import * as FileSystem from 'expo-file-system/legacy';
import { SaveFormat, manipulateAsync } from 'expo-image-manipulator';
import { createLogger } from '../../lib/logger';
import { err, ok, type Result } from '../../lib/result';
import { generateUuid } from '../../lib/uuid';

const log = createLogger('receipts');

export const RECEIPTS_DIR_NAME = 'receipts';
export const MAX_RECEIPT_LONG_EDGE_PX = 1600;
export const RECEIPT_JPEG_QUALITY = 0.75;
export const STALE_DRAFT_MAX_AGE_MS = 24 * 60 * 60 * 1000;

export interface ReceiptFileError {
  readonly code: 'IMAGE_IO_ERROR';
  readonly message: string;
  readonly cause?: unknown;
}

/**
 * Ensures VisionCamera `PhotoFile.path` or other local paths carry a `file://`
 * scheme before passing to Expo FileSystem or ImageManipulator.
 */
export function normalizeLocalImageUri(rawUri: string): string {
  const trimmed = rawUri.trim();
  if (!trimmed) {
    return trimmed;
  }
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed)) {
    return trimmed;
  }
  if (trimmed.startsWith('/')) {
    return `file://${trimmed}`;
  }
  return `file:///${trimmed}`;
}

function getDocumentDirectory(): string {
  const dir = FileSystem.documentDirectory;
  if (!dir) {
    throw new Error('FileSystem.documentDirectory is unavailable.');
  }
  return dir.endsWith('/') ? dir : `${dir}/`;
}

function getReceiptsDirectoryUri(): string {
  return `${getDocumentDirectory()}${RECEIPTS_DIR_NAME}/`;
}

async function ensureReceiptsDirectory(): Promise<void> {
  const dirUri = getReceiptsDirectoryUri();
  const info = await FileSystem.getInfoAsync(dirUri);
  if (!info.exists) {
    await FileSystem.makeDirectoryAsync(dirUri, { intermediates: true });
  }
}

/**
 * Resolves a container-safe relative receipt path (`receipts/<id>.jpg`) against
 * the current `FileSystem.documentDirectory`.
 */
export function resolveReceiptFileUri(
  relativeOrAbsoluteUri: string | null | undefined,
): string | null {
  if (!relativeOrAbsoluteUri) {
    return null;
  }
  const trimmed = relativeOrAbsoluteUri.trim();
  if (!trimmed) {
    return null;
  }
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed)) {
    return trimmed;
  }
  const cleanRelative = trimmed.replace(/^\/+/, '');
  return `${getDocumentDirectory()}${cleanRelative}`;
}

/**
 * Resizes an image to `<= 1600px` on its long edge, compresses to JPEG
 * (`quality: 0.75`), and stores it as `receipts/draft_<uuid>.jpg`.
 */
export async function saveDraftReceiptImage(
  sourceUri: string,
): Promise<Result<string, ReceiptFileError>> {
  try {
    const normalizedSource = normalizeLocalImageUri(sourceUri);
    if (!normalizedSource) {
      return err({
        code: 'IMAGE_IO_ERROR',
        message: 'Empty image URI provided.',
      });
    }

    await ensureReceiptsDirectory();

    const probed = await manipulateAsync(normalizedSource, [], {
      compress: 1,
      format: SaveFormat.JPEG,
    });

    const longEdge = Math.max(probed.width, probed.height);
    let finalUri = probed.uri;

    if (longEdge > MAX_RECEIPT_LONG_EDGE_PX) {
      const resizeAction =
        probed.width >= probed.height
          ? { resize: { width: MAX_RECEIPT_LONG_EDGE_PX } }
          : { resize: { height: MAX_RECEIPT_LONG_EDGE_PX } };
      const resized = await manipulateAsync(probed.uri, [resizeAction], {
        compress: RECEIPT_JPEG_QUALITY,
        format: SaveFormat.JPEG,
      });
      finalUri = resized.uri;
      if (probed.uri !== normalizedSource && probed.uri !== finalUri) {
        await FileSystem.deleteAsync(probed.uri, { idempotent: true }).catch(() => {});
      }
    } else {
      const compressed = await manipulateAsync(probed.uri, [], {
        compress: RECEIPT_JPEG_QUALITY,
        format: SaveFormat.JPEG,
      });
      finalUri = compressed.uri;
      if (probed.uri !== normalizedSource && probed.uri !== finalUri) {
        await FileSystem.deleteAsync(probed.uri, { idempotent: true }).catch(() => {});
      }
    }

    const relativeDraftUri = `${RECEIPTS_DIR_NAME}/draft_${generateUuid()}.jpg`;
    const targetUri = resolveReceiptFileUri(relativeDraftUri);
    if (!targetUri) {
      return err({
        code: 'IMAGE_IO_ERROR',
        message: 'Failed to resolve draft receipt path.',
      });
    }

    await FileSystem.copyAsync({
      from: finalUri,
      to: targetUri,
    });

    if (finalUri !== normalizedSource) {
      await FileSystem.deleteAsync(finalUri, { idempotent: true }).catch(() => {});
    }

    return ok(relativeDraftUri);
  } catch (cause) {
    log.warn('Failed to save draft receipt image');
    return err({
      code: 'IMAGE_IO_ERROR',
      message: 'Could not process or save receipt image.',
      cause,
    });
  }
}

/**
 * Promotes a draft receipt image (`receipts/draft_<uuid>.jpg`) to its
 * committed path (`receipts/<receiptId>.jpg`).
 */
export async function commitDraftReceiptImage(
  draftRelativeUri: string,
  receiptId: string,
): Promise<Result<string, ReceiptFileError>> {
  try {
    await ensureReceiptsDirectory();
    const committedRelativeUri = `${RECEIPTS_DIR_NAME}/${receiptId}.jpg`;
    const fromUri = resolveReceiptFileUri(draftRelativeUri);
    const toUri = resolveReceiptFileUri(committedRelativeUri);
    if (!fromUri || !toUri) {
      return err({
        code: 'IMAGE_IO_ERROR',
        message: 'Invalid receipt file path.',
      });
    }

    if (fromUri === toUri) {
      return ok(committedRelativeUri);
    }

    await FileSystem.moveAsync({ from: fromUri, to: toUri });
    return ok(committedRelativeUri);
  } catch (cause) {
    log.warn('Failed to commit draft receipt image');
    return err({
      code: 'IMAGE_IO_ERROR',
      message: 'Could not finalize receipt image.',
      cause,
    });
  }
}

/**
 * Checks whether a relative or absolute receipt image URI exists on disk.
 */
export async function receiptFileExists(
  relativeOrAbsoluteUri: string | null | undefined,
): Promise<boolean> {
  try {
    const resolved = resolveReceiptFileUri(relativeOrAbsoluteUri);
    if (!resolved) {
      return false;
    }
    const info = await FileSystem.getInfoAsync(resolved);
    return info.exists;
  } catch {
    return false;
  }
}

/**
 * Deletes a local receipt image file (best-effort, idempotent).
 */
export async function deleteReceiptFile(
  relativeOrAbsoluteUri: string | null | undefined,
): Promise<void> {
  try {
    const resolved = resolveReceiptFileUri(relativeOrAbsoluteUri);
    if (!resolved) {
      return;
    }
    await FileSystem.deleteAsync(resolved, { idempotent: true });
  } catch {
    // Best-effort cleanup; never block transaction or sync flows.
  }
}

/**
 * Sweeps `receipts/draft_*.jpg` files older than 24 hours on startup.
 */
export async function sweepStaleDrafts(
  nowMs: number = Date.now(),
  maxAgeMs: number = STALE_DRAFT_MAX_AGE_MS,
): Promise<number> {
  try {
    const dirUri = getReceiptsDirectoryUri();
    const dirInfo = await FileSystem.getInfoAsync(dirUri);
    if (!dirInfo.exists) {
      return 0;
    }

    const entries = await FileSystem.readDirectoryAsync(dirUri);
    let deletedCount = 0;

    for (const filename of entries) {
      if (!filename.startsWith('draft_') || !filename.endsWith('.jpg')) {
        continue;
      }
      const fileUri = `${dirUri}${filename}`;
      const info = await FileSystem.getInfoAsync(fileUri);
      if (!info.exists) {
        continue;
      }
      const modMs =
        typeof (info as { modificationTime?: number }).modificationTime === 'number'
          ? (info as { modificationTime: number }).modificationTime * 1000
          : null;
      if (modMs !== null && nowMs - modMs > maxAgeMs) {
        await FileSystem.deleteAsync(fileUri, { idempotent: true });
        deletedCount += 1;
      }
    }

    return deletedCount;
  } catch {
    return 0;
  }
}

/**
 * Deletes the entire local `receipts/` directory during `wipeLocalData()`.
 */
export async function wipeAllReceiptFiles(): Promise<void> {
  try {
    const dirUri = getReceiptsDirectoryUri();
    await FileSystem.deleteAsync(dirUri, { idempotent: true });
  } catch {
    // Best-effort cleanup during local wipe.
  }
}
