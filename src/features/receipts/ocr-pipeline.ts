export interface OcrFrame {
  readonly top: number;
  readonly left: number;
  readonly width: number;
  readonly height: number;
}

export interface OcrLineLike {
  readonly text: string;
  readonly frame?: OcrFrame | null;
}

export interface OcrBlockLike {
  readonly text?: string;
  readonly lines?: readonly OcrLineLike[];
}

export interface TextRecognitionResultLike {
  readonly text?: string;
  readonly blocks?: readonly OcrBlockLike[];
}

export interface OcrPipelineResult {
  readonly clusteredText: string;
  readonly redactedText: string;
  readonly redactionCount: number;
  readonly hasText: boolean;
}

interface FramedLine {
  readonly text: string;
  readonly top: number;
  readonly left: number;
  readonly bottom: number;
  readonly height: number;
  readonly midpoint: number;
}

interface ClusteredRow {
  readonly seedTop: number;
  readonly seedBottom: number;
  readonly seedHeight: number;
  readonly items: FramedLine[];
}

const MIN_VERTICAL_OVERLAP_RATIO = 0.5;

/**
 * Checks whether a digit string passes the Luhn mod-10 checksum.
 */
export function isValidLuhn(digits: string): boolean {
  if (!/^\d{13,19}$/.test(digits)) {
    return false;
  }
  let sum = 0;
  let shouldDouble = false;
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    let digit = Number(digits[i]);
    if (shouldDouble) {
      digit *= 2;
      if (digit > 9) {
        digit -= 9;
      }
    }
    sum += digit;
    shouldDouble = !shouldDouble;
  }
  return sum % 10 === 0;
}

function hasPositiveFrame(line: OcrLineLike): line is OcrLineLike & { frame: OcrFrame } {
  if (!line.frame) {
    return false;
  }
  return (
    Number.isFinite(line.frame.top) &&
    Number.isFinite(line.frame.left) &&
    Number.isFinite(line.frame.height) &&
    line.frame.height > 0
  );
}

/**
 * Clusters ML Kit OCR lines into reading-order rows by vertical midpoint and
 * `>= 50%` vertical overlap of the shorter line height against each row's seed.
 */
export function clusterOcrLines(result: TextRecognitionResultLike): string {
  const blocks = result.blocks ?? [];
  const framed: FramedLine[] = [];
  const unframed: string[] = [];

  for (const block of blocks) {
    const lines = block.lines ?? [];
    for (const line of lines) {
      const text = line.text.trim();
      if (!text) {
        continue;
      }
      if (hasPositiveFrame(line)) {
        const { top, left, height } = line.frame;
        framed.push({
          text,
          top,
          left,
          bottom: top + height,
          height,
          midpoint: top + height / 2,
        });
      } else {
        unframed.push(text);
      }
    }
  }

  if (framed.length === 0 && unframed.length === 0) {
    return (result.text ?? '').trim();
  }

  framed.sort((a, b) => a.midpoint - b.midpoint || a.left - b.left);

  const rows: ClusteredRow[] = [];
  for (const line of framed) {
    let matchedRow: ClusteredRow | null = null;
    for (const row of rows) {
      const overlap = Math.min(row.seedBottom, line.bottom) - Math.max(row.seedTop, line.top);
      const minHeight = Math.min(row.seedHeight, line.height);
      if (overlap >= MIN_VERTICAL_OVERLAP_RATIO * minHeight) {
        matchedRow = row;
        break;
      }
    }

    if (matchedRow) {
      matchedRow.items.push(line);
    } else {
      rows.push({
        seedTop: line.top,
        seedBottom: line.bottom,
        seedHeight: line.height,
        items: [line],
      });
    }
  }

  const outputLines = rows.map((row) =>
    [...row.items]
      .sort((a, b) => a.left - b.left)
      .map((item) => item.text)
      .join(' '),
  );

  for (const text of unframed) {
    outputLines.push(text);
  }

  return outputLines.join('\n').trim();
}

const PAN_CANDIDATE_PATTERN = /(?<!\d)(?:\d[ -]?){11,18}\d(?!\d)/g;
const MASKED_PAN_PATTERN =
  /\b(?:(?:VISA|MC|MASTERCARD|AMEX|DISCOVER|CARD|ACCT|ACCOUNT|DEBIT|CREDIT)\b[^A-Za-z0-9\n]{0,12}(?:[*Xx#]{2,}[\s-]*)?\d{4}|[*Xx#]{4,}[\s-]*(?:[*Xx#]{4,}[\s-]*){0,2}\d{4})\b/gi;
const EMAIL_PATTERN = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const PHONE_PATTERN =
  /(?<!\d)(?:\+\d{1,3}[\s.-]?)?(?:\(\d{2,4}\)[\s.-]?\d{3,4}[\s.-]?\d{4}|\d{3}[\s.-]\d{3}[\s.-]\d{4})(?!\d)/g;
const AUTH_LOYALTY_PATTERN =
  /\b(AUTH(?:\s*CODE)?|APPROVAL(?:\s*CODE)?|LOYALTY(?:\s*(?:ID|NO|NUM|#))?|MEMBER(?:\s*(?:ID|NO|NUM|#))?|REWARDS?(?:\s*(?:ID|NO|NUM|#))?)\s*[:#-]?\s*([A-Z0-9][A-Z0-9-]{3,19})\b/gi;

/**
 * Scrubs sensitive payment card, contact, and auth/loyalty PII locally in
 * memory while preserving bare non-Luhn 12-13 digit product barcodes.
 */
export function redactReceiptPii(clusteredText: string): {
  readonly redactedText: string;
  readonly redactionCount: number;
} {
  let redactionCount = 0;

  // 1. Luhn-valid or separator-grouped 13-19 digit PANs -> [CARD]
  let text = clusteredText.replace(PAN_CANDIDATE_PATTERN, (match) => {
    const digits = match.replace(/[\s-]/g, '');
    if (digits.length < 13 || digits.length > 19) {
      return match;
    }
    const hasSeparator = /[\s-]/.test(match);
    if (hasSeparator || isValidLuhn(digits)) {
      redactionCount += 1;
      return '[CARD]';
    }
    // Preserve bare non-Luhn 12-13 digit product barcodes (e.g. EAN-13).
    return match;
  });

  // 2. Keyword or mask anchored 4-digit PAN hints -> [CARD]
  text = text.replace(MASKED_PAN_PATTERN, () => {
    redactionCount += 1;
    return '[CARD]';
  });

  // 3. Email addresses -> [EMAIL]
  text = text.replace(EMAIL_PATTERN, () => {
    redactionCount += 1;
    return '[EMAIL]';
  });

  // 4. Phone numbers (excluding decimal prices and timestamps) -> [PHONE]
  text = text.replace(PHONE_PATTERN, () => {
    redactionCount += 1;
    return '[PHONE]';
  });

  // 5. AUTH / APPROVAL / LOYALTY / MEMBER / REWARDS codes -> [CODE]
  text = text.replace(AUTH_LOYALTY_PATTERN, (_match, label: string) => {
    redactionCount += 1;
    return `${label}: [CODE]`;
  });

  return {
    redactedText: text,
    redactionCount,
  };
}

/**
 * Runs row clustering and PII redaction over an ML Kit text recognition result.
 */
export function processOcrResult(
  result: TextRecognitionResultLike,
): OcrPipelineResult {
  const clusteredText = clusterOcrLines(result);
  if (!clusteredText) {
    return {
      clusteredText: '',
      redactedText: '',
      redactionCount: 0,
      hasText: false,
    };
  }
  const { redactedText, redactionCount } = redactReceiptPii(clusteredText);
  return {
    clusteredText,
    redactedText,
    redactionCount,
    hasText: redactedText.trim().length > 0,
  };
}
