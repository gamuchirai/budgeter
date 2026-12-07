/// <reference types="jest" />
import { formatCurrencyCents, parseCurrencyInputToCents } from '../../src/lib/currency';

describe('formatCurrencyCents', () => {
  it('formats standard two-decimal currencies in en-US narrowSymbol', () => {
    expect(formatCurrencyCents(155000, 'USD')).toBe('$1,550.00');
    expect(formatCurrencyCents(0, 'USD')).toBe('$0.00');
    expect(formatCurrencyCents(4250, 'eur')).toBe('€42.50');
  });

  it('formats JPY with 0 decimals and divisor 1', () => {
    expect(formatCurrencyCents(1500, 'JPY')).toBe('¥1,500');
    expect(formatCurrencyCents(0, 'jpy')).toBe('¥0');
  });

  it('falls back to USD when currency code is invalid', () => {
    expect(formatCurrencyCents(1234, 'INVALID')).toBe('$12.34');
  });
});

describe('parseCurrencyInputToCents', () => {
  it('parses formatted two-decimal strings into exact integer minor units', () => {
    expect(parseCurrencyInputToCents('$1,250.50', 'USD')).toEqual({ ok: true, value: 125050 });
    expect(parseCurrencyInputToCents('500', 'USD')).toEqual({ ok: true, value: 50000 });
    expect(parseCurrencyInputToCents('12.5', 'USD')).toEqual({ ok: true, value: 1250 });
    expect(parseCurrencyInputToCents('.75', 'USD')).toEqual({ ok: true, value: 75 });
  });

  it('parses integer JPY and rejects decimals on zero-decimal currencies', () => {
    expect(parseCurrencyInputToCents('¥5,000', 'JPY')).toEqual({ ok: true, value: 5000 });
    expect(parseCurrencyInputToCents('500.50', 'JPY').ok).toBe(false);
  });

  it('rejects empty, zero, negative, malformed, and over-max inputs', () => {
    expect(parseCurrencyInputToCents('', 'USD').ok).toBe(false);
    expect(parseCurrencyInputToCents('0.00', 'USD').ok).toBe(false);
    expect(parseCurrencyInputToCents('-25.00', 'USD').ok).toBe(false);
    expect(parseCurrencyInputToCents('12abc', 'USD').ok).toBe(false);
    expect(parseCurrencyInputToCents('10000000.00', 'USD').ok).toBe(false);
  });
});
