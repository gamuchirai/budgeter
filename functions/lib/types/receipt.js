"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.parsedReceiptSchema = exports.receiptLineItemSchema = void 0;
const zod_1 = require("zod");
/**
 * Mirrored receipt parse DTO shared structurally with apps/mobile.
 * All monetary amounts use integer minor units (*_cents).
 */
exports.receiptLineItemSchema = zod_1.z.object({
    description: zod_1.z.string().min(1),
    quantity: zod_1.z.number().positive().default(1),
    unitPriceCents: zod_1.z.number().int().nonnegative(),
    totalCents: zod_1.z.number().int().nonnegative(),
});
exports.parsedReceiptSchema = zod_1.z.object({
    merchant: zod_1.z.string().min(1),
    purchasedAtIso: zod_1.z.string().nullable(),
    currencyCode: zod_1.z.string().length(3).default('USD'),
    totalCents: zod_1.z.number().int().nonnegative(),
    taxCents: zod_1.z.number().int().nonnegative().nullable(),
    suggestedCategory: zod_1.z.string().min(1).nullable(),
    lineItems: zod_1.z.array(exports.receiptLineItemSchema).default([]),
});
//# sourceMappingURL=receipt.js.map