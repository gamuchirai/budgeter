import { err, ok, type Result } from '../../lib/result';

export const MAX_LOAN_CENTS = 9_999_999_999;
export const MAX_APR_BPS = 10_000;

const CURRENCY_ZERO_DECIMAL = new Set(['JPY']);

/**
 * Parses a required loan currency string into exact integer minor units (`1..9_999_999_999`)
 * using pure integer digit splitting with zero floating point multiplication.
 */
export function parseCurrencyInputToCents(
  raw: string,
  currencyCode: string,
): Result<number, string> {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return err('Enter an amount.');
  }
  if (trimmed.includes('-')) {
    return err('Amount must be greater than zero.');
  }

  const normalizedCode = (currencyCode || 'USD').trim().toUpperCase();
  const isZeroDecimal = CURRENCY_ZERO_DECIMAL.has(normalizedCode);

  const withoutFormatting = trimmed
    .replace(/[\s,]/g, '')
    .replace(/^[$€£¥₹₩₦₱₫฿₴₸₽₺]+/, '')
    .replace(/^[A-Z]{2,3}\$?/i, '')
    .replace(/[$€£¥₹₩₦₱₫฿₴₸₽₺]+$/, '');

  if (withoutFormatting.length === 0) {
    return err('Enter a valid amount.');
  }

  let minorUnits: number;

  if (isZeroDecimal) {
    if (withoutFormatting.includes('.')) {
      return err(`${normalizedCode} amounts cannot include decimals.`);
    }
    if (!/^\d+$/.test(withoutFormatting)) {
      return err('Enter a valid whole number.');
    }
    minorUnits = Number(withoutFormatting);
  } else {
    if (!/^(?:\d+(?:\.\d{1,2})?|\.\d{1,2})$/.test(withoutFormatting)) {
      return err('Enter a valid amount with up to 2 decimal places.');
    }
    const [wholePart = '0', fracPart = ''] = withoutFormatting.split('.');
    const paddedFrac = fracPart.padEnd(2, '0');
    minorUnits = Number(wholePart || '0') * 100 + Number(paddedFrac);
  }

  if (!Number.isSafeInteger(minorUnits) || minorUnits <= 0) {
    return err('Amount must be greater than zero.');
  }
  if (minorUnits > MAX_LOAN_CENTS) {
    return err('Amount exceeds the maximum allowed limit.');
  }

  return ok(minorUnits);
}

/** Parses an optional currency field, returning `ok(null)` when blank. */
export function parseOptionalCurrencyInputToCents(
  raw: string,
  currencyCode: string,
): Result<number | null, string> {
  if (raw.trim().length === 0) {
    return ok(null);
  }
  return parseCurrencyInputToCents(raw, currencyCode);
}

/** Formats minor units into a clean editable keypad/input string (`"420"` or `"420.50"`, `""` if null). */
export function formatCentsForInput(
  cents: number | null | undefined,
  currencyCode: string,
): string {
  if (cents === null || cents === undefined || !Number.isFinite(cents)) {
    return '';
  }
  const safeCents = Math.max(0, Math.trunc(cents));
  const normalizedCode = (currencyCode || 'USD').trim().toUpperCase();
  if (CURRENCY_ZERO_DECIMAL.has(normalizedCode)) {
    return String(safeCents);
  }
  const whole = Math.floor(safeCents / 100);
  const frac = safeCents % 100;
  if (frac === 0) {
    return String(whole);
  }
  return `${whole}.${String(frac).padStart(2, '0')}`;
}

/**
 * Parses an optional APR percentage string (`0..100.00%`) into integer basis points
 * (`0..10000`), returning `ok(null)` when blank and rejecting `> 2` decimal places.
 */
export function parseAprPercentToBps(raw: string): Result<number | null, string> {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return ok(null);
  }
  if (trimmed.includes('-')) {
    return err('APR cannot be negative.');
  }

  const normalized = trimmed.replace(/\s+/g, '').replace(/%$/, '');
  if (normalized.length === 0) {
    return ok(null);
  }
  if (!/^(?:\d+(?:\.\d{1,2})?|\.\d{1,2})$/.test(normalized)) {
    return err('Enter a valid APR with up to 2 decimal places.');
  }

  const [wholePart = '0', fracPart = ''] = normalized.split('.');
  const bps = Number(wholePart || '0') * 100 + Number(fracPart.padEnd(2, '0'));

  if (!Number.isSafeInteger(bps) || bps < 0) {
    return err('Enter a valid APR.');
  }
  if (bps > MAX_APR_BPS) {
    return err('APR cannot exceed 100%.');
  }

  return ok(bps);
}

/** Formats basis points into an editable APR input string (`"6.25"`, `"0"`, or `""`). */
export function formatBpsForInput(bps: number | null | undefined): string {
  if (bps === null || bps === undefined || !Number.isFinite(bps)) {
    return '';
  }
  const safeBps = Math.max(0, Math.trunc(bps));
  const whole = Math.floor(safeBps / 100);
  const frac = safeBps % 100;
  if (frac === 0) {
    return String(whole);
  }
  return `${whole}.${String(frac).padStart(2, '0').replace(/0$/, '')}`;
}

/** Formats basis points for read-only display (`"0%"` at 0, `"Not set"` when null). */
export function formatAprLabel(bps: number | null | undefined): string {
  if (bps === null || bps === undefined || !Number.isFinite(bps)) {
    return 'Not set';
  }
  return `${formatBpsForInput(bps)}%`;
}
