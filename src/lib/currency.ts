import { err, ok, type Result } from './result';

const CURRENCY_ZERO_DECIMAL = new Set(['JPY']);
const MAX_BUDGET_CENTS = 999_999_999;

/**
 * Formats integer minor-unit currency (`*_cents`) in `'en-US'` with
 * `narrowSymbol`, using `0` decimals (divisor `1`) for `JPY` and `2` decimals
 * (divisor `100`) otherwise. Falls back to `'USD'` if `Intl` rejects the code.
 */
export function formatCurrencyCents(amountCents: number, currencyCode: string): string {
  const normalized = (currencyCode || 'USD').trim().toUpperCase();
  const isZeroDecimal = CURRENCY_ZERO_DECIMAL.has(normalized);
  const divisor = isZeroDecimal ? 1 : 100;
  const fractionDigits = isZeroDecimal ? 0 : 2;
  const value = amountCents / divisor;

  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: normalized,
      currencyDisplay: 'narrowSymbol',
      minimumFractionDigits: fractionDigits,
      maximumFractionDigits: fractionDigits,
    }).format(value);
  } catch {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      currencyDisplay: 'narrowSymbol',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amountCents / 100);
  }
}

/**
 * Parses a user-entered currency string into exact integer minor units
 * (`1..999_999_999`), stripping currency symbols, spaces, and commas.
 * Accepts integer-only input for zero-decimal currencies (`JPY`) and up to
 * 2 decimal places otherwise.
 */
export function parseCurrencyInputToCents(raw: string, currencyCode: string): Result<number, string> {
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
  if (minorUnits > MAX_BUDGET_CENTS) {
    return err('Amount exceeds the maximum allowed limit.');
  }

  return ok(minorUnits);
}
