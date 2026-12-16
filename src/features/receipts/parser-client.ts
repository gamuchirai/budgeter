import { getApp } from '@react-native-firebase/app';
import TextRecognition from '@react-native-ml-kit/text-recognition';
import { Platform } from 'react-native';
import { z } from 'zod';
import { createLogger } from '../../lib/logger';
import type { ParsedReceiptDto, ReceiptParseMeta } from '../../types/receipt';
import { receiptLineItemDtoSchema } from '../sync/schemas';
import { clampAndSerializeLineItems } from './line-items';
import { processOcrResult, type OcrPipelineResult } from './ocr-pipeline';
import { parseReceiptFallback } from './regex-fallback';

const log = createLogger('ocr');

export const PARSE_RECEIPT_TIMEOUT_MS = 8_000;
export const MAX_REMOTE_REDACTED_TEXT_BYTES = 16_384;
export const MAX_REMOTE_EXPENSE_CATEGORIES = 50;

const remoteResponseSchema = z.object({
  parsed: z.object({
    merchant: z.string().min(1),
    purchasedAtIso: z.string().nullable(),
    currencyCode: z.string().length(3),
    totalCents: z.number().int().nonnegative(),
    taxCents: z.number().int().nonnegative().nullable(),
    suggestedCategory: z.string().min(1).nullable(),
    lineItems: z.array(receiptLineItemDtoSchema),
  }),
  parseMeta: z.object({
    parseSource: z.enum(['gemini', 'fallback_regex']),
    modelUsed: z.string().nullable(),
    fallbackUsed: z.boolean(),
  }),
});

export interface ParseReceiptClientParams {
  readonly redactedText: string;
  readonly householdCurrency: string;
  readonly expenseCategories: readonly string[];
  readonly isOnline: boolean;
  readonly getIdToken: (forceRefresh?: boolean) => Promise<string | null>;
  readonly signal?: AbortSignal;
  readonly fetchImpl?: typeof fetch;
  readonly nowDate?: Date;
}

export interface ParseReceiptClientResult {
  readonly parsed: ParsedReceiptDto;
  readonly parseMeta: ReceiptParseMeta;
  readonly lineItemsTruncated: boolean;
  readonly fallbackNotice: string | null;
}

function utf8ByteLength(value: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(value).length;
  }
  return unescape(encodeURIComponent(value)).length;
}

function clampUtf8Bytes(value: string, maxBytes: number): string {
  if (utf8ByteLength(value) <= maxBytes) {
    return value;
  }
  let end = value.length;
  while (end > 0 && utf8ByteLength(value.slice(0, end)) > maxBytes) {
    const step = Math.max(1, Math.floor((end * 0.1)));
    end -= step;
  }
  while (end < value.length && utf8ByteLength(value.slice(0, end + 1)) <= maxBytes) {
    end += 1;
  }
  return value.slice(0, end);
}

/**
 * Resolves the Cloud Function URL for `POST /parseReceipt`.
 */
export function resolveParseReceiptUrl(): string | null {
  const dynamicEnv = process.env as Record<string, string | undefined>;
  const explicit =
    (
      dynamicEnv['EXPO_PUBLIC_RECEIPT_PARSER_URL'] ??
      process.env.EXPO_PUBLIC_RECEIPT_PARSER_URL
    )?.trim() ?? '';
  if (explicit) {
    return explicit;
  }
  const useEmulator =
    dynamicEnv['EXPO_PUBLIC_USE_FUNCTIONS_EMULATOR'] ??
    process.env.EXPO_PUBLIC_USE_FUNCTIONS_EMULATOR;
  if (__DEV__ && useEmulator === 'true') {
    try {
      const projectId = getApp().options.projectId?.trim();
      if (projectId) {
        const host = Platform.OS === 'android' ? '10.0.2.2' : '127.0.0.1';
        return `http://${host}:5001/${projectId}/us-central1/parseReceipt`;
      }
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * Runs on-device ML Kit OCR, row clustering, and PII redaction for a local
 * receipt image URI.
 */
export async function runReceiptOcr(
  resolvedImageUri: string,
): Promise<OcrPipelineResult> {
  const recognition = await TextRecognition.recognize(resolvedImageUri);
  return processOcrResult(recognition);
}

async function fetchWithAttemptTimeout(params: {
  readonly url: string;
  readonly token: string;
  readonly body: string;
  readonly outerSignal?: AbortSignal;
  readonly fetchImpl: typeof fetch;
}): Promise<globalThis.Response> {
  const controller = new AbortController();
  const onOuterAbort = () => controller.abort();

  if (params.outerSignal?.aborted) {
    controller.abort();
  } else {
    params.outerSignal?.addEventListener('abort', onOuterAbort, { once: true });
  }

  const timer = setTimeout(() => {
    controller.abort();
  }, PARSE_RECEIPT_TIMEOUT_MS);

  try {
    return await params.fetchImpl(params.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${params.token}`,
      },
      body: params.body,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
    params.outerSignal?.removeEventListener('abort', onOuterAbort);
  }
}

/**
 * Parses redacted receipt text via the authenticated Cloud Function proxy when
 * online and configured, degrading automatically to `parseReceiptFallback`.
 */
export async function parseRedactedReceipt(
  params: ParseReceiptClientParams,
): Promise<ParseReceiptClientResult> {
  const fallback = (notice: string): ParseReceiptClientResult => {
    const result = parseReceiptFallback({
      redactedText: params.redactedText,
      householdCurrency: params.householdCurrency,
      expenseCategories: params.expenseCategories,
      nowDate: params.nowDate,
    });
    const clamped = clampAndSerializeLineItems(result.parsed.lineItems);
    return {
      parsed: {
        ...result.parsed,
        lineItems: [...clamped.items],
      },
      parseMeta: result.parseMeta,
      lineItemsTruncated: clamped.truncated,
      fallbackNotice: notice,
    };
  };

  const url = resolveParseReceiptUrl();
  if (!params.isOnline || !url) {
    return fallback(
      !params.isOnline
        ? 'Offline mode: used basic on-device receipt matching.'
        : 'Parser proxy unconfigured: used basic on-device receipt matching.',
    );
  }

  const token = await params.getIdToken(false).catch(() => null);
  if (!token) {
    return fallback('Session unavailable: used basic on-device receipt matching.');
  }

  const clampedText = clampUtf8Bytes(
    params.redactedText,
    MAX_REMOTE_REDACTED_TEXT_BYTES,
  );
  const clampedCategories = params.expenseCategories
    .map((c) => c.trim())
    .filter((c) => c.length > 0)
    .slice(0, MAX_REMOTE_EXPENSE_CATEGORIES);

  const body = JSON.stringify({
    redactedText: clampedText,
    householdCurrency: params.householdCurrency.trim().toUpperCase(),
    expenseCategories: clampedCategories,
  });

  const fetchImpl = params.fetchImpl ?? fetch;

  try {
    let response = await fetchWithAttemptTimeout({
      url,
      token,
      body,
      outerSignal: params.signal,
      fetchImpl,
    });

    if (response.status === 401 && !params.signal?.aborted) {
      const refreshedToken = await params.getIdToken(true).catch(() => null);
      if (refreshedToken) {
        response = await fetchWithAttemptTimeout({
          url,
          token: refreshedToken,
          body,
          outerSignal: params.signal,
          fetchImpl,
        });
      }
    }

    if (!response.ok) {
      log.warn('Receipt proxy returned non-2xx status', {
        statusCode: response.status,
      });
      return fallback(
        response.status === 429
          ? 'Daily parse limit reached: used basic on-device matching.'
          : 'Smart parser unavailable: used basic on-device matching.',
      );
    }

    const rawJson: unknown = await response.json();
    const validated = remoteResponseSchema.safeParse(rawJson);
    if (!validated.success) {
      log.warn('Receipt proxy returned invalid JSON payload');
      return fallback('Smart parser response invalid: used basic on-device matching.');
    }

    const clamped = clampAndSerializeLineItems(validated.data.parsed.lineItems);
    return {
      parsed: {
        ...validated.data.parsed,
        merchant: validated.data.parsed.merchant.trim().slice(0, 120) || 'Unknown merchant',
        lineItems: [...clamped.items],
      },
      parseMeta: validated.data.parseMeta,
      lineItemsTruncated: clamped.truncated,
      fallbackNotice: null,
    };
  } catch {
    if (params.signal?.aborted) {
      throw Object.assign(new Error('Receipt parse aborted'), {
        name: 'AbortError',
      });
    }
    log.warn('Receipt proxy request failed; falling back to local regex');
    return fallback('Connection timed out: used basic on-device matching.');
  }
}
