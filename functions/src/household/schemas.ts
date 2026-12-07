import { z } from 'zod';
import { INVITE_CODE_ALPHABET, INVITE_CODE_LENGTH } from './constants.js';

const inviteCodeRegex = new RegExp(`^[${INVITE_CODE_ALPHABET}]{${INVITE_CODE_LENGTH}}$`);
const hexColorRegex = /^#[0-9A-Fa-f]{6}$/;
const currencyCodeRegex = /^[A-Z]{3}$/;

export const createHouseholdInputSchema = z.object({
  name: z.string().trim().min(1).max(60),
  baseCurrency: z
    .string()
    .trim()
    .transform((value) => value.toUpperCase())
    .pipe(z.string().regex(currencyCodeRegex, 'baseCurrency must be a 3-letter ISO code')),
  budgetResetDay: z.number().int().min(1).max(31),
  displayName: z.string().trim().min(1).max(60),
  avatarColor: z.string().trim().regex(hexColorRegex, 'avatarColor must be #RRGGBB'),
});

export const joinHouseholdByCodeInputSchema = z.object({
  inviteCode: z
    .string()
    .trim()
    .transform((value) => value.toUpperCase())
    .pipe(z.string().regex(inviteCodeRegex, 'Invalid 6-character invite code')),
  displayName: z.string().trim().min(1).max(60),
  avatarColor: z.string().trim().regex(hexColorRegex, 'avatarColor must be #RRGGBB'),
});

export const rotateInviteCodeInputSchema = z.object({
  householdId: z.string().trim().min(1),
});

export const removeMemberInputSchema = z.object({
  householdId: z.string().trim().min(1),
  memberId: z.string().trim().min(1),
});

export type CreateHouseholdInput = z.infer<typeof createHouseholdInputSchema>;
export type JoinHouseholdByCodeInput = z.infer<typeof joinHouseholdByCodeInputSchema>;
export type RotateInviteCodeInput = z.infer<typeof rotateInviteCodeInputSchema>;
export type RemoveMemberInput = z.infer<typeof removeMemberInputSchema>;

export interface CreateHouseholdOutput {
  readonly householdId: string;
  readonly memberId: string;
  readonly inviteCode: string;
}

export interface JoinHouseholdByCodeOutput {
  readonly householdId: string;
  readonly memberId: string;
}

export interface RotateInviteCodeOutput {
  readonly inviteCode: string;
  readonly inviteCodeUpdatedAtMs: number;
}

export interface RemoveMemberOutput {
  readonly removedMemberId: string;
}

export interface HouseholdDocDto {
  readonly id: string;
  readonly name: string;
  readonly baseCurrency: string;
  readonly budgetResetDay: number;
  readonly inviteCode: string;
  readonly inviteCodeUpdatedAtMs: number;
  readonly createdAtMs: number;
  readonly updatedAtMs: number;
  readonly deletedAtMs: number | null;
  readonly lastOutboxId: string | null;
}

export interface MemberDocDto {
  readonly id: string;
  readonly householdId: string;
  readonly userId: string;
  readonly displayName: string;
  readonly avatarColor: string;
  readonly role: 'admin' | 'member';
  readonly alert80PctEnabled: boolean;
  readonly billDueAlertsEnabled: boolean;
  readonly createdAtMs: number;
  readonly updatedAtMs: number;
  readonly deletedAtMs: number | null;
  readonly lastOutboxId: string | null;
}

export interface CategoryDocDto {
  readonly id: string;
  readonly householdId: string;
  readonly name: string;
  readonly kind: 'expense' | 'income';
  readonly icon: string;
  readonly colorToken: string;
  readonly isDefault: boolean;
  readonly sortOrder: number;
  readonly createdAtMs: number;
  readonly updatedAtMs: number;
  readonly deletedAtMs: number | null;
  readonly lastOutboxId: string | null;
}
