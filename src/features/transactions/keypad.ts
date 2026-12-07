export const MAX_AMOUNT_CENTS = 999_999_999;

const CURRENCY_ZERO_DECIMAL = new Set(['JPY']);

export type KeypadKey =
  | '0'
  | '1'
  | '2'
  | '3'
  | '4'
  | '5'
  | '6'
  | '7'
  | '8'
  | '9'
  | '.'
  | 'backspace'
  | 'clear';

export interface QuickAddChipOption {
  readonly label: string;
  readonly majorAmount: number;
  readonly minorUnits: number;
}

export interface QuickAddChipResult {
  readonly nextRawInput: string;
  readonly amountCents: number;
  readonly capped: boolean;
}

/** Returns `0` for zero-decimal currencies (`JPY`) and `2` otherwise. */
export function getCurrencyDecimals(currencyCode: string): 0 | 2 {
  const normalized = (currencyCode || 'USD').trim().toUpperCase();
  return CURRENCY_ZERO_DECIMAL.has(normalized) ? 0 : 2;
}

/** Returns the 4 currency-scaled quick add chip definitions. */
export function getQuickAddChips(
  currencyCode: string,
): readonly [QuickAddChipOption, QuickAddChipOption, QuickAddChipOption, QuickAddChipOption] {
  const decimals = getCurrencyDecimals(currencyCode);
  if (decimals === 0) {
    return [
      { label: '+500', majorAmount: 500, minorUnits: 500 },
      { label: '+1000', majorAmount: 1000, minorUnits: 1000 },
      { label: '+5000', majorAmount: 5000, minorUnits: 5000 },
      { label: '+10000', majorAmount: 10000, minorUnits: 10000 },
    ];
  }
  return [
    { label: '+10', majorAmount: 10, minorUnits: 1000 },
    { label: '+25', majorAmount: 25, minorUnits: 2500 },
    { label: '+50', majorAmount: 50, minorUnits: 5000 },
    { label: '+100', majorAmount: 100, minorUnits: 10000 },
  ];
}

/** Applies a single keypad press to `rawInput` respecting currency decimal rules. */
export function applyKeypadKey(rawInput: string, key: KeypadKey, decimals: 0 | 2): string {
  if (key === 'clear') {
    return '';
  }
  if (key === 'backspace') {
    return rawInput.slice(0, -1);
  }
  if (key === '.') {
    if (decimals === 0 || rawInput.includes('.')) {
      return rawInput;
    }
    return rawInput === '' ? '0.' : `${rawInput}.`;
  }

  // Digit '0'..'9'
  const dotIndex = rawInput.indexOf('.');
  if (dotIndex !== -1) {
    const decPart = rawInput.slice(dotIndex + 1);
    if (decPart.length >= decimals) {
      return rawInput;
    }
    return `${rawInput}${key}`;
  }

  const maxIntDigits = decimals === 0 ? 9 : 7;
  if (rawInput === '0') {
    return key === '0' ? '0' : key;
  }
  if (rawInput.length >= maxIntDigits) {
    return rawInput;
  }
  return `${rawInput}${key}`;
}

/** Parses a live keypad string into integer minor units clamped to `MAX_AMOUNT_CENTS`. */
export function parseRawInputToMinorUnits(rawInput: string, decimals: 0 | 2): number {
  if (!rawInput || rawInput === '.') {
    return 0;
  }
  const [intStr = '', decStr = ''] = rawInput.split('.');
  const intVal = intStr === '' ? 0 : Number.parseInt(intStr, 10);
  if (!Number.isFinite(intVal) || intVal < 0) {
    return 0;
  }
  if (decimals === 0) {
    return Math.min(MAX_AMOUNT_CENTS, intVal);
  }
  const paddedDec = `${decStr}00`.slice(0, 2);
  const decVal = Number.parseInt(paddedDec, 10);
  const safeDec = Number.isFinite(decVal) && decVal >= 0 ? decVal : 0;
  return Math.min(MAX_AMOUNT_CENTS, intVal * 100 + safeDec);
}

/** Formats integer minor units into an editable keypad string, stripping `.00` for whole amounts. */
export function formatMinorUnitsToRawInput(amountCents: number, decimals: 0 | 2): string {
  if (!Number.isFinite(amountCents) || amountCents <= 0) {
    return '';
  }
  const clamped = Math.min(MAX_AMOUNT_CENTS, Math.trunc(amountCents));
  if (decimals === 0) {
    return String(clamped);
  }
  const intPart = Math.floor(clamped / 100);
  const decPart = clamped % 100;
  if (decPart === 0) {
    return String(intPart);
  }
  return `${intPart}.${String(decPart).padStart(2, '0')}`;
}

/** Adds a quick-chip minor-unit amount to `rawInput`, clamping at `MAX_AMOUNT_CENTS`. */
export function addQuickChipAmount(
  rawInput: string,
  chipMinorUnits: number,
  decimals: 0 | 2,
): QuickAddChipResult {
  const current = parseRawInputToMinorUnits(rawInput, decimals);
  const sum = current + Math.max(0, Math.trunc(chipMinorUnits));
  const capped = sum > MAX_AMOUNT_CENTS;
  const clamped = Math.min(MAX_AMOUNT_CENTS, sum);
  return {
    nextRawInput: formatMinorUnitsToRawInput(clamped, decimals),
    amountCents: clamped,
    capped,
  };
}

function getCurrencyNarrowSymbol(currencyCode: string): string {
  const normalized = (currencyCode || 'USD').trim().toUpperCase();
  try {
    const parts = new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: normalized,
      currencyDisplay: 'narrowSymbol',
    }).formatToParts(0);
    return parts.find((p) => p.type === 'currency')?.value ?? '$';
  } catch {
    return '$';
  }
}

/**
 * Formats the live keypad string with the household currency symbol while
 * preserving trailing `.` and `.X` during active entry.
 */
export function formatLiveKeypadDisplay(rawInput: string, currencyCode: string): string {
  const symbol = getCurrencyNarrowSymbol(currencyCode);
  if (rawInput === '') {
    return `${symbol}0`;
  }
  const dotIndex = rawInput.indexOf('.');
  const intStr = dotIndex === -1 ? rawInput : rawInput.slice(0, dotIndex);
  const intVal = intStr === '' ? 0 : Number.parseInt(intStr, 10);
  const formattedInt = Number.isFinite(intVal) ? intVal.toLocaleString('en-US') : '0';

  if (dotIndex === -1) {
    return `${symbol}${formattedInt}`;
  }
  const decPart = rawInput.slice(dotIndex + 1);
  return `${symbol}${formattedInt}.${decPart}`;
}
