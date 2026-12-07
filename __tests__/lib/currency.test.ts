/// <reference types="jest" />
import { formatCurrencyCents } from '../../src/lib/currency';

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
