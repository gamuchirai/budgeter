import { z } from 'zod';
import { UUID_V4_REGEX } from '../../lib/uuid';
import type { ReceiptLineItemDto } from '../../types/receipt';

export const MAX_RECEIPT_LINE_ITEMS_BYTES = 32768;

const uuidSchema = z.string().regex(UUID_V4_REGEX, 'Expected UUIDv4');
const categoryIdSchema = z
  .string()
  .regex(
    /^(?:[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}|[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}_loan_envelope)$/i,
    'Expected UUIDv4 or deterministic loan envelope ID',
  );
const monthKeySchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Expected YYYY-MM');
const currencyCodeSchema = z.string().regex(/^[A-Z]{3}$/, 'Expected 3 uppercase ISO letters');
const hexColorSchema = z.string().regex(/^#[0-9A-Fa-f]{6}$/, 'Expected #RRGGBB');

export const receiptLineItemDtoSchema: z.ZodType<ReceiptLineItemDto> = z.object({
  description: z.string().min(1),
  quantity: z.number().positive(),
  unitPriceCents: z.number().int().nonnegative(),
  totalCents: z.number().int().nonnegative(),
});

export function utf8ByteLength(value: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(value).length;
  }
  return unescape(encodeURIComponent(value)).length;
}

export const lineItemsJsonSchema = z
  .string()
  .refine((raw) => utf8ByteLength(raw) <= MAX_RECEIPT_LINE_ITEMS_BYTES, {
    message: `lineItemsJson must be at most ${MAX_RECEIPT_LINE_ITEMS_BYTES} bytes`,
  })
  .refine(
    (raw) => {
      try {
        const parsed: unknown = JSON.parse(raw);
        return z.array(receiptLineItemDtoSchema).safeParse(parsed).success;
      } catch {
        return false;
      }
    },
    { message: 'lineItemsJson must be a valid JSON array of ReceiptLineItemDto' },
  );

export const householdDocSchema = z.object({
  id: uuidSchema,
  name: z.string().min(1).max(60),
  baseCurrency: currencyCodeSchema,
  budgetResetDay: z.number().int().min(1).max(31),
  inviteCode: z.string().length(6),
  inviteCodeUpdatedAtMs: z.number().int().nonnegative(),
  envelopeModeEnabledAtMs: z.number().int().nonnegative().nullable().optional().default(null),
  loanEnvelopeCategoryId: categoryIdSchema.nullable().optional().default(null),
  createdAtMs: z.number().int().nonnegative(),
  updatedAtMs: z.number().int().nonnegative(),
  deletedAtMs: z.number().int().nonnegative().nullable(),
});

export const householdClientUpdatePayloadSchema = z
  .object({
    name: z.string().min(1).max(60).optional(),
    baseCurrency: currencyCodeSchema.optional(),
    budgetResetDay: z.number().int().min(1).max(31).optional(),
    envelopeModeEnabledAtMs: z.number().int().nonnegative().nullable().optional(),
    loanEnvelopeCategoryId: categoryIdSchema.nullable().optional(),
    updatedAtMs: z.number().int().nonnegative(),
    deletedAtMs: z.number().int().nonnegative().nullable(),
  })
  .strict();

export const memberDocSchema = z.object({
  id: uuidSchema,
  householdId: uuidSchema,
  userId: z.string().min(1),
  displayName: z.string().min(1).max(60),
  avatarColor: hexColorSchema,
  role: z.enum(['admin', 'member']),
  alert80PctEnabled: z.boolean(),
  billDueAlertsEnabled: z.boolean(),
  createdAtMs: z.number().int().nonnegative(),
  updatedAtMs: z.number().int().nonnegative(),
  deletedAtMs: z.number().int().nonnegative().nullable(),
});

export const memberClientUpdatePayloadSchema = z
  .object({
    displayName: z.string().min(1).max(60).optional(),
    avatarColor: hexColorSchema.optional(),
    alert80PctEnabled: z.boolean().optional(),
    billDueAlertsEnabled: z.boolean().optional(),
    updatedAtMs: z.number().int().nonnegative(),
  })
  .strict();

export const categoryDocSchema = z.object({
  id: categoryIdSchema,
  householdId: uuidSchema,
  name: z.string().min(1).max(40),
  kind: z.enum(['expense', 'income']),
  icon: z.string().min(1),
  colorToken: z.string().min(1),
  isDefault: z.boolean(),
  isLoanEnvelope: z.boolean().optional().default(false),
  sortOrder: z.number().int(),
  createdAtMs: z.number().int().nonnegative(),
  updatedAtMs: z.number().int().nonnegative(),
  deletedAtMs: z.number().int().nonnegative().nullable(),
});

export const budgetDocSchema = z
  .object({
    id: z.string().min(1),
    householdId: uuidSchema,
    categoryId: categoryIdSchema,
    monthKey: monthKeySchema,
    limitCents: z.number().int().positive(),
    createdAtMs: z.number().int().nonnegative(),
    updatedAtMs: z.number().int().nonnegative(),
    deletedAtMs: z.number().int().nonnegative().nullable(),
  })
  .refine((val) => val.id === `${val.householdId}_${val.categoryId}_${val.monthKey}`, {
    message: 'budget id must equal ${householdId}_${categoryId}_${monthKey}',
  });

export const loanDocSchema = z.object({
  id: uuidSchema,
  householdId: uuidSchema,
  name: z.string().min(1).max(60),
  lender: z.string().nullable(),
  icon: z.string().min(1),
  originalPrincipalCents: z.number().int().positive(),
  interestRateBps: z.number().int().nonnegative().nullable(),
  minimumPaymentCents: z.number().int().positive().nullable(),
  dueDayOfMonth: z.number().int().min(1).max(31),
  reminderDismissedMonth: monthKeySchema.nullable(),
  createdAtMs: z.number().int().nonnegative(),
  updatedAtMs: z.number().int().nonnegative(),
  deletedAtMs: z.number().int().nonnegative().nullable(),
});

export const transactionDocSchema = z
  .object({
    id: uuidSchema,
    householdId: uuidSchema,
    memberId: uuidSchema,
    createdByMemberId: uuidSchema,
    categoryId: categoryIdSchema.nullable(),
    loanId: uuidSchema.nullable(),
    type: z.enum(['expense', 'income', 'loan_payment']),
    amountCents: z.number().int().positive(),
    title: z.string().min(1).max(120),
    note: z.string().max(1000).nullable(),
    occurredAtMs: z.number().int(),
    hasReceipt: z.boolean(),
    createdAtMs: z.number().int().nonnegative(),
    updatedAtMs: z.number().int().nonnegative(),
    deletedAtMs: z.number().int().nonnegative().nullable(),
  })
  .refine(
    (val) =>
      val.type === 'loan_payment'
        ? val.loanId !== null
        : val.categoryId !== null && val.loanId === null,
    {
      message: 'loan_payment requires loanId; expense/income require categoryId (and null loanId)',
    },
  );

export const syncedReceiptDocSchema = z
  .object({
    id: uuidSchema,
    householdId: uuidSchema,
    transactionId: uuidSchema,
    merchant: z.string().min(1).max(120),
    purchasedAtMs: z.number().int().nullable(),
    currencyCode: currencyCodeSchema,
    totalCents: z.number().int().nonnegative(),
    taxCents: z.number().int().nonnegative().nullable(),
    lineItemsJson: lineItemsJsonSchema,
    storagePath: z.string().nullable(),
    createdAtMs: z.number().int().nonnegative(),
    updatedAtMs: z.number().int().nonnegative(),
    deletedAtMs: z.number().int().nonnegative().nullable(),
  })
  .refine((val) => !('localImageUri' in val) && !('ocrRawText' in val), {
    message: 'Synced receipt payloads must not include localImageUri or ocrRawText',
  });

export const envelopeTransferDocSchema = z
  .object({
    id: uuidSchema,
    householdId: uuidSchema,
    memberId: uuidSchema,
    fromCategoryId: categoryIdSchema.nullable(),
    toCategoryId: categoryIdSchema.nullable(),
    amountCents: z.number().int().min(1).max(999_999_999),
    note: z.string().max(1000).nullable(),
    occurredAtMs: z.number().int(),
    createdAtMs: z.number().int().nonnegative(),
    updatedAtMs: z.number().int().nonnegative(),
    deletedAtMs: z.number().int().nonnegative().nullable(),
  })
  .refine((val) => val.fromCategoryId !== null || val.toCategoryId !== null, {
    message: 'envelope_transfer requires at least one of fromCategoryId or toCategoryId',
  })
  .refine((val) => val.fromCategoryId !== val.toCategoryId, {
    message: 'envelope_transfer fromCategoryId and toCategoryId must differ',
  });

export const envelopeSplitRuleDocSchema = z
  .object({
    id: z.string().min(1),
    householdId: uuidSchema,
    categoryId: categoryIdSchema,
    splitBasisPoints: z.number().int().min(0).max(10000),
    createdAtMs: z.number().int().nonnegative(),
    updatedAtMs: z.number().int().nonnegative(),
    deletedAtMs: z.number().int().nonnegative().nullable(),
  })
  .refine((val) => val.id === `${val.householdId}_${val.categoryId}`, {
    message: 'envelope_split_rule id must equal ${householdId}_${categoryId}',
  });

export type EntityType =
  | 'household'
  | 'member'
  | 'category'
  | 'budget'
  | 'loan'
  | 'transaction'
  | 'receipt'
  | 'envelope_transfer'
  | 'envelope_split_rule';

export type SyncedHouseholdPayload = z.infer<typeof householdClientUpdatePayloadSchema>;
export type SyncedMemberPayload = z.infer<typeof memberClientUpdatePayloadSchema>;
export type SyncedCategoryDoc = z.infer<typeof categoryDocSchema>;
export type SyncedBudgetDoc = z.infer<typeof budgetDocSchema>;
export type SyncedLoanDoc = z.infer<typeof loanDocSchema>;
export type SyncedTransactionDoc = z.infer<typeof transactionDocSchema>;
export type SyncedReceiptDoc = z.infer<typeof syncedReceiptDocSchema>;
export type SyncedEnvelopeTransferDoc = z.infer<typeof envelopeTransferDocSchema>;
export type SyncedEnvelopeSplitRuleDoc = z.infer<typeof envelopeSplitRuleDocSchema>;

/**
 * Strips local-only fields (`localImageUri`, `ocrRawText`) and builds a
 * validated Firestore-safe receipt payload.
 */
export function stripReceiptLocalFields(row: {
  id: string;
  householdId: string;
  transactionId: string;
  merchant: string;
  purchasedAtMs: number | null;
  currencyCode: string;
  totalCents: number;
  taxCents: number | null;
  lineItemsJson: string;
  storagePath: string | null;
  createdAtMs: number;
  updatedAtMs: number;
  deletedAtMs: number | null;
}): SyncedReceiptDoc {
  return syncedReceiptDocSchema.parse({
    id: row.id,
    householdId: row.householdId,
    transactionId: row.transactionId,
    merchant: row.merchant,
    purchasedAtMs: row.purchasedAtMs,
    currencyCode: row.currencyCode,
    totalCents: row.totalCents,
    taxCents: row.taxCents,
    lineItemsJson: row.lineItemsJson,
    storagePath: row.storagePath,
    createdAtMs: row.createdAtMs,
    updatedAtMs: row.updatedAtMs,
    deletedAtMs: row.deletedAtMs,
  });
}

/**
 * Converts a Firestore `serverUpdatedAt` field (Timestamp, Date, or number)
 * into epoch milliseconds, returning `null` if not yet resolved.
 */
export function extractServerUpdatedAtMs(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Math.trunc(value);
  }
  if (value instanceof Date) {
    return value.getTime();
  }
  if (value && typeof value === 'object') {
    const maybeTimestamp = value as { toMillis?: unknown; seconds?: unknown; nanoseconds?: unknown };
    if (typeof maybeTimestamp.toMillis === 'function') {
      return (maybeTimestamp.toMillis as () => number)();
    }
    if (typeof maybeTimestamp.seconds === 'number') {
      const ns = typeof maybeTimestamp.nanoseconds === 'number' ? maybeTimestamp.nanoseconds : 0;
      return Math.trunc(maybeTimestamp.seconds * 1000 + ns / 1_000_000);
    }
  }
  return null;
}
