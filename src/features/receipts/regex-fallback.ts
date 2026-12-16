import type {
  ParsedReceiptDto,
  ReceiptLineItemDto,
  ReceiptParseMeta,
} from '../../types/receipt';
import { clampAndSerializeLineItems } from './line-items';

export interface RegexFallbackInput {
  readonly redactedText: string;
  readonly householdCurrency: string;
  readonly expenseCategories: readonly string[];
  readonly nowDate?: Date;
}

export interface RegexFallbackOutput {
  readonly parsed: ParsedReceiptDto;
  readonly parseMeta: ReceiptParseMeta;
}

const DOLLAR_CURRENCIES = new Set([
  'USD',
  'CAD',
  'AUD',
  'MXN',
  'NZD',
  'SGD',
  'HKD',
]);

const ZERO_DECIMAL_CURRENCIES = new Set(['JPY', 'KRW']);

const SUMMARY_LINE_PATTERN =
  /\b(SUB[\s-]*TOTAL|TOTAL|AMOUNT\s+DUE|BALANCE\s+DUE|GRAND\s+TOTAL|TAX|VAT|GST|HST|PST|CHANGE|CASH|VISA|MASTERCARD|AMEX|DISCOVER|DEBIT|CREDIT|TENDER|ROUNDING|DISCOUNT|SAVINGS|TIP|GRATUITY)\b/i;

const TOTAL_LINE_PATTERN =
  /\b(GRAND\s+TOTAL|AMOUNT\s+DUE|BALANCE\s+DUE|TOTAL\s+DUE|TOTAL)\b/i;

const SUBTOTAL_LINE_PATTERN = /\bSUB[\s-]*TOTAL\b/i;
const TAX_LINE_PATTERN = /\b(TAX|VAT|GST|HST|PST)\b/i;

const NON_MERCHANT_LINE_PATTERN =
  /^(?:\[CARD\]|\[PHONE\]|\[EMAIL\]|\[CODE\]|RECEIPT|WELCOME|THANK\s+YOU|TEL\b|FAX\b|STORE\s*#|\d{1,2}[./-]\d{1,2}[./-]\d{2,4})/i;

function detectCurrencyCode(text: string, householdCurrency: string): string {
  const isoMatch = text.match(/\b(USD|EUR|GBP|JPY|KRW|CAD|AUD|MXN|NZD|SGD|HKD|CHF)\b/);
  if (isoMatch?.[1]) {
    return isoMatch[1];
  }
  if (text.includes('€')) return 'EUR';
  if (text.includes('£')) return 'GBP';
  if (text.includes('¥')) return 'JPY';
  if (text.includes('$')) {
    return DOLLAR_CURRENCIES.has(householdCurrency) ? householdCurrency : 'USD';
  }
  return householdCurrency;
}

function getCurrencyDecimals(currencyCode: string): number {
  return ZERO_DECIMAL_CURRENCIES.has(currencyCode.toUpperCase()) ? 0 : 2;
}

function parseMoneyTokenToMinorUnits(rawToken: string, decimals: number): number | null {
  let cleaned = rawToken.trim().replace(/^[€£¥$]\s*/, '');
  if (!cleaned || !/\d/.test(cleaned)) {
    return null;
  }

  const lastComma = cleaned.lastIndexOf(',');
  const lastDot = cleaned.lastIndexOf('.');

  if (lastComma !== -1 && lastDot !== -1) {
    if (lastComma > lastDot) {
      // European style: 1.234,50
      cleaned = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      // US style: 1,234.50
      cleaned = cleaned.replace(/,/g, '');
    }
  } else if (lastComma !== -1) {
    const afterComma = cleaned.slice(lastComma + 1);
    if (afterComma.length <= 2) {
      // Decimal comma: 42,50
      cleaned = cleaned.replace(',', '.');
    } else {
      // Thousands comma: 1,234
      cleaned = cleaned.replace(/,/g, '');
    }
  }

  const numeric = Number(cleaned);
  if (!Number.isFinite(numeric) || numeric < 0) {
    return null;
  }

  const factor = Math.pow(10, decimals);
  return Math.round(numeric * factor);
}

const MONEY_TOKEN_PATTERN =
  /(?:[€£¥$]\s*)?\d{1,3}(?:[.,]\d{3})*(?:[.,]\d{1,2})|(?:[€£¥$]\s*)?\d+(?:[.,]\d{1,2})?/g;

function extractLastMoneyCents(line: string, decimals: number): number | null {
  const matches = line.match(MONEY_TOKEN_PATTERN);
  if (!matches || matches.length === 0) {
    return null;
  }
  for (let i = matches.length - 1; i >= 0; i -= 1) {
    const token = matches[i];
    if (!token) continue;
    // Skip bare integers when decimals === 2 unless currency symbol is present,
    // or if it's the only number at the end of a line.
    const hasDecimalOrSymbol = /[.,€£¥$]/.test(token);
    if (decimals === 2 && !hasDecimalOrSymbol && i < matches.length - 1) {
      continue;
    }
    const cents = parseMoneyTokenToMinorUnits(token, decimals);
    if (cents !== null) {
      return cents;
    }
  }
  return null;
}

function toIsoDate(year: number, month: number, day: number): string | null {
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  const d = new Date(year, month - 1, day);
  if (
    d.getFullYear() !== year ||
    d.getMonth() !== month - 1 ||
    d.getDate() !== day
  ) {
    return null;
  }
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function extractPurchaseDateIso(text: string, nowDate: Date): string | null {
  const todayIso = toIsoDate(
    nowDate.getFullYear(),
    nowDate.getMonth() + 1,
    nowDate.getDate(),
  );

  // YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = text.match(/\b(\d{4})[-/](\d{1,2})[-/](\d{1,2})\b/);
  if (isoMatch) {
    const candidate = toIsoDate(
      Number(isoMatch[1]),
      Number(isoMatch[2]),
      Number(isoMatch[3]),
    );
    if (candidate && (!todayIso || candidate <= todayIso)) {
      return candidate;
    }
  }

  // MM/DD/YYYY or DD/MM/YYYY or DD.MM.YYYY
  const slashMatch = text.match(/\b(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})\b/);
  if (slashMatch) {
    const first = Number(slashMatch[1]);
    const second = Number(slashMatch[2]);
    let year = Number(slashMatch[3]);
    if (year < 100) {
      year += 2000;
    }
    // Prefer MM/DD when first <= 12, else DD/MM
    const month = first <= 12 ? first : second;
    const day = first <= 12 ? second : first;
    const candidate = toIsoDate(year, month, day);
    if (candidate && (!todayIso || candidate <= todayIso)) {
      return candidate;
    }
  }

  return null;
}

function extractMerchant(lines: readonly string[]): string {
  for (const rawLine of lines.slice(0, 6)) {
    const line = rawLine.trim();
    if (!line || line.length < 2) continue;
    if (NON_MERCHANT_LINE_PATTERN.test(line)) continue;
    if (/^[€£¥$\d.,\s-]+$/.test(line)) continue;
    return line.slice(0, 120);
  }
  return 'Unknown merchant';
}

function matchCategory(
  merchant: string,
  text: string,
  expenseCategories: readonly string[],
): string | null {
  if (expenseCategories.length === 0) return null;
  const hay = `${merchant}\n${text}`.toLowerCase();
  for (const cat of expenseCategories) {
    const trimmed = cat.trim();
    if (!trimmed) continue;
    if (hay.includes(trimmed.toLowerCase())) {
      return trimmed;
    }
  }
  return null;
}

/**
 * Deterministic local regex parser used when offline, unconfigured, timed out,
 * or when the remote proxy returns any error.
 */
export function parseReceiptFallback(
  input: RegexFallbackInput,
): RegexFallbackOutput {
  const nowDate = input.nowDate ?? new Date();
  const lines = input.redactedText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  const currencyCode = detectCurrencyCode(
    input.redactedText,
    input.householdCurrency,
  );
  const decimals = getCurrencyDecimals(currencyCode);
  const merchant = extractMerchant(lines);
  const purchasedAtIso = extractPurchaseDateIso(input.redactedText, nowDate);

  let totalCents = 0;
  let taxCents: number | null = null;
  let maxMoneyCents = 0;
  const rawItems: ReceiptLineItemDto[] = [];

  for (const line of lines) {
    const cents = extractLastMoneyCents(line, decimals);
    if (cents !== null && cents > maxMoneyCents) {
      maxMoneyCents = cents;
    }

    if (TOTAL_LINE_PATTERN.test(line) && !SUBTOTAL_LINE_PATTERN.test(line)) {
      if (cents !== null && cents > 0) {
        totalCents = cents;
      }
      continue;
    }

    if (TAX_LINE_PATTERN.test(line)) {
      if (cents !== null && cents >= 0) {
        taxCents = (taxCents ?? 0) + cents;
      }
      continue;
    }

    if (SUMMARY_LINE_PATTERN.test(line)) {
      continue;
    }

    // Check if line looks like `<description> <price>`
    const itemMatch = line.match(
      /^(.+?)\s+(?:[€£¥$]\s*)?(\d{1,3}(?:[.,]\d{3})*(?:[.,]\d{1,2})|\d+(?:[.,]\d{1,2}))\s*$/,
    );
    if (itemMatch?.[1] && itemMatch[2]) {
      const desc = itemMatch[1].trim();
      const itemCents = parseMoneyTokenToMinorUnits(itemMatch[2], decimals);
      if (
        desc.length >= 2 &&
        !/^[\d\W]+$/.test(desc) &&
        !desc.includes('[CARD]') &&
        !desc.includes('[PHONE]') &&
        !desc.includes('[EMAIL]') &&
        !desc.includes('[CODE]') &&
        itemCents !== null &&
        itemCents > 0
      ) {
        rawItems.push({
          description: desc,
          quantity: 1,
          unitPriceCents: itemCents,
          totalCents: itemCents,
        });
      }
    }
  }

  if (totalCents === 0 && maxMoneyCents > 0) {
    totalCents = maxMoneyCents;
  }

  const clamped = clampAndSerializeLineItems(rawItems);
  const suggestedCategory = matchCategory(
    merchant,
    input.redactedText,
    input.expenseCategories,
  );

  return {
    parsed: {
      merchant,
      purchasedAtIso,
      currencyCode,
      totalCents,
      taxCents,
      suggestedCategory,
      lineItems: [...clamped.items],
    },
    parseMeta: {
      parseSource: 'fallback_regex',
      modelUsed: null,
      fallbackUsed: true,
    },
  };
}
