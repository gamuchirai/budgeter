/// <reference types="jest" />
import {
  MAX_AMOUNT_CENTS,
  addQuickChipAmount,
  applyKeypadKey,
  formatLiveKeypadDisplay,
  formatMinorUnitsToRawInput,
  getCurrencyDecimals,
  getQuickAddChips,
  parseRawInputToMinorUnits,
} from '../../../src/features/transactions/keypad';

describe('transactions/keypad', () => {
  it('resolves currency decimals and quick chips for USD vs JPY', () => {
    expect(getCurrencyDecimals('USD')).toBe(2);
    expect(getCurrencyDecimals('jpy')).toBe(0);

    expect(getQuickAddChips('USD').map((c) => c.label)).toEqual(['+10', '+25', '+50', '+100']);
    expect(getQuickAddChips('JPY').map((c) => c.label)).toEqual([
      '+500',
      '+1000',
      '+5000',
      '+10000',
    ]);
  });

  it('enforces max 7 integer + 2 decimal digits for USD and preserves trailing dot/.X', () => {
    let raw = '';
    for (const ch of ['1', '2', '3', '4', '5', '6', '7', '8'] as const) {
      raw = applyKeypadKey(raw, ch, 2);
    }
    expect(raw).toBe('1234567');
    expect(formatLiveKeypadDisplay(raw, 'USD')).toBe('$1,234,567');

    raw = applyKeypadKey(raw, '.', 2);
    expect(raw).toBe('1234567.');
    expect(formatLiveKeypadDisplay(raw, 'USD')).toBe('$1,234,567.');

    raw = applyKeypadKey(raw, '5', 2);
    expect(raw).toBe('1234567.5');
    expect(formatLiveKeypadDisplay(raw, 'USD')).toBe('$1,234,567.5');

    raw = applyKeypadKey(raw, '9', 2);
    raw = applyKeypadKey(raw, '1', 2);
    expect(raw).toBe('1234567.59');
    expect(parseRawInputToMinorUnits(raw, 2)).toBe(123_456_759);

    expect(applyKeypadKey(raw, 'backspace', 2)).toBe('1234567.5');
    expect(applyKeypadKey(raw, 'clear', 2)).toBe('');
  });

  it('ignores decimal point and allows up to 9 integer digits for JPY', () => {
    let raw = '';
    raw = applyKeypadKey(raw, '.', 0);
    expect(raw).toBe('');

    for (const ch of ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'] as const) {
      raw = applyKeypadKey(raw, ch, 0);
    }
    expect(raw).toBe('123456789');
    expect(formatLiveKeypadDisplay(raw, 'JPY')).toBe('¥123,456,789');
  });

  it('adds quick chips additively and clamps at 999,999,999 minor units', () => {
    const first = addQuickChipAmount('', 2500, 2);
    expect(first).toEqual({ nextRawInput: '25', amountCents: 2500, capped: false });

    const second = addQuickChipAmount('9999990', 10000, 2);
    expect(second.amountCents).toBe(MAX_AMOUNT_CENTS);
    expect(second.capped).toBe(true);
    expect(second.nextRawInput).toBe('9999999.99');
  });

  it('strips .00 when formatting minor units for edit prefill', () => {
    expect(formatMinorUnitsToRawInput(2500, 2)).toBe('25');
    expect(formatMinorUnitsToRawInput(2550, 2)).toBe('25.50');
    expect(formatMinorUnitsToRawInput(1500, 0)).toBe('1500');
    expect(formatMinorUnitsToRawInput(0, 2)).toBe('');
  });
});
