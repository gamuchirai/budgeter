const CURRENCY_ZERO_DECIMAL = new Set(['JPY']);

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
