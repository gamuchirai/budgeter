"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.removeMemberInputSchema = exports.rotateInviteCodeInputSchema = exports.joinHouseholdByCodeInputSchema = exports.createHouseholdInputSchema = void 0;
const zod_1 = require("zod");
const constants_js_1 = require("./constants.js");
const inviteCodeRegex = new RegExp(`^[${constants_js_1.INVITE_CODE_ALPHABET}]{${constants_js_1.INVITE_CODE_LENGTH}}$`);
const hexColorRegex = /^#[0-9A-Fa-f]{6}$/;
const currencyCodeRegex = /^[A-Z]{3}$/;
exports.createHouseholdInputSchema = zod_1.z.object({
    name: zod_1.z.string().trim().min(1).max(60),
    baseCurrency: zod_1.z
        .string()
        .trim()
        .transform((value) => value.toUpperCase())
        .pipe(zod_1.z.string().regex(currencyCodeRegex, 'baseCurrency must be a 3-letter ISO code')),
    budgetResetDay: zod_1.z.number().int().min(1).max(28),
    displayName: zod_1.z.string().trim().min(1).max(60),
    avatarColor: zod_1.z.string().trim().regex(hexColorRegex, 'avatarColor must be #RRGGBB'),
});
exports.joinHouseholdByCodeInputSchema = zod_1.z.object({
    inviteCode: zod_1.z
        .string()
        .trim()
        .transform((value) => value.toUpperCase())
        .pipe(zod_1.z.string().regex(inviteCodeRegex, 'Invalid 6-character invite code')),
    displayName: zod_1.z.string().trim().min(1).max(60),
    avatarColor: zod_1.z.string().trim().regex(hexColorRegex, 'avatarColor must be #RRGGBB'),
});
exports.rotateInviteCodeInputSchema = zod_1.z.object({
    householdId: zod_1.z.string().trim().min(1),
});
exports.removeMemberInputSchema = zod_1.z.object({
    householdId: zod_1.z.string().trim().min(1),
    memberId: zod_1.z.string().trim().min(1),
});
//# sourceMappingURL=schemas.js.map