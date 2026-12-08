import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  runTransaction,
  serverTimestamp,
  where,
  type DocumentReference,
  type Firestore,
  type Transaction,
} from '@react-native-firebase/firestore';
import { z } from 'zod';
import { ensureAuthReady, ensureFirestoreReady } from '../../lib/firebase';
import { createLogger, diagnoseError } from '../../lib/logger';
import { ok, type Result } from '../../lib/result';
import { generateUuid } from '../../lib/uuid';
import { authErr, mapFirestoreTxError, type AuthError, type AuthErrorCode } from './errors';

const log = createLogger('auth');

export const INVITE_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const INVITE_CODE_LENGTH = 6;

const MAX_INVITE_CODE_ATTEMPTS = 8;
const JOIN_RATE_LIMIT_WINDOW_MS = 900_000;
const MAX_FAILED_JOIN_ATTEMPTS = 5;

const inviteCodeRegex = new RegExp(`^[${INVITE_CODE_ALPHABET}]{${INVITE_CODE_LENGTH}}$`);
const hexColorRegex = /^#[0-9A-Fa-f]{6}$/;
const currencyCodeRegex = /^[A-Z]{3}$/;

export interface DefaultCategorySeed {
  readonly name: string;
  readonly kind: 'expense' | 'income';
  readonly icon: string;
  readonly colorToken: string;
  readonly sortOrder: number;
}

/**
 * Deterministic 11-item prototype category seed list created during household
 * creation (`createHousehold`).
 */
export const DEFAULT_CATEGORIES: readonly DefaultCategorySeed[] = [
  { name: 'Groceries', kind: 'expense', icon: '🛒', colorToken: '#34A853', sortOrder: 0 },
  { name: 'Dining', kind: 'expense', icon: '🍽️', colorToken: '#F26D5B', sortOrder: 1 },
  { name: 'Utilities', kind: 'expense', icon: '💡', colorToken: '#F5A623', sortOrder: 2 },
  { name: 'Transport', kind: 'expense', icon: '🚗', colorToken: '#3B82F6', sortOrder: 3 },
  { name: 'Kids', kind: 'expense', icon: '🧸', colorToken: '#EC4899', sortOrder: 4 },
  { name: 'Home', kind: 'expense', icon: '🏠', colorToken: '#6366F1', sortOrder: 5 },
  { name: 'Subscriptions', kind: 'expense', icon: '📺', colorToken: '#8B5CF6', sortOrder: 6 },
  { name: 'Salary', kind: 'income', icon: '💼', colorToken: '#10B981', sortOrder: 0 },
  { name: 'Freelance', kind: 'income', icon: '💻', colorToken: '#0EA5E9', sortOrder: 1 },
  { name: 'Bonus', kind: 'income', icon: '🎁', colorToken: '#8B5CF6', sortOrder: 2 },
  { name: 'Refund', kind: 'income', icon: '↩️', colorToken: '#64748B', sortOrder: 3 },
];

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

export type CreateHouseholdInput = z.input<typeof createHouseholdInputSchema>;
export type JoinHouseholdByCodeInput = z.input<typeof joinHouseholdByCodeInputSchema>;
export type RotateInviteCodeInput = z.input<typeof rotateInviteCodeInputSchema>;
export type RemoveMemberInput = z.input<typeof removeMemberInputSchema>;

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

export interface HouseholdTxDeps {
  readonly getUid?: () => Promise<string | null>;
  readonly getFirestore?: () => Promise<Firestore>;
  readonly generateId?: () => string;
  readonly now?: () => number;
  readonly getRandomValues?: (buffer: Uint8Array<ArrayBuffer>) => Uint8Array<ArrayBuffer>;
}

interface JoinRateLimitDoc {
  failedAttempts: number;
  windowStartedAtMs: number;
  blockedUntilMs: number | null;
  updatedAtMs: number;
}

class HouseholdTxError extends Error {
  readonly code: AuthErrorCode;

  constructor(code: AuthErrorCode, message: string) {
    super(message);
    this.name = 'HouseholdTxError';
    this.code = code;
  }
}

function defaultGetRandomValues(buffer: Uint8Array<ArrayBuffer>): Uint8Array<ArrayBuffer> {
  const webCrypto = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined;
  if (webCrypto && typeof webCrypto.getRandomValues === 'function') {
    return webCrypto.getRandomValues(buffer);
  }
  for (let i = 0; i < buffer.length; i += 1) {
    buffer[i] = Math.floor(Math.random() * 256);
  }
  return buffer;
}

/**
 * Generates a 6-character invite code using `crypto.getRandomValues` when
 * available (falling back to `Math.random()` in Hermes without Web Crypto)
 * and unbiased rejection sampling over `INVITE_CODE_ALPHABET`.
 */
export function generateInviteCode(
  getRandomValues: (buffer: Uint8Array<ArrayBuffer>) => Uint8Array<ArrayBuffer> = defaultGetRandomValues,
): string {
  const alphabetLen = INVITE_CODE_ALPHABET.length;
  const maxValidByte = Math.floor(256 / alphabetLen) * alphabetLen;
  let code = '';

  while (code.length < INVITE_CODE_LENGTH) {
    const bytes = new Uint8Array(new ArrayBuffer(INVITE_CODE_LENGTH * 2));
    getRandomValues(bytes);
    for (let i = 0; i < bytes.length && code.length < INVITE_CODE_LENGTH; i += 1) {
      const byte = bytes[i];
      if (byte < maxValidByte) {
        code += INVITE_CODE_ALPHABET[byte % alphabetLen];
      }
    }
  }

  return code;
}

async function resolveUid(deps: HouseholdTxDeps): Promise<string | null> {
  if (deps.getUid) {
    return deps.getUid();
  }
  const authRes = await ensureAuthReady();
  if (!authRes.ok) {
    throw new HouseholdTxError('unauthenticated', authRes.error.message);
  }
  return authRes.value.currentUser?.uid ?? null;
}

async function resolveFirestore(deps: HouseholdTxDeps): Promise<Firestore> {
  if (deps.getFirestore) {
    return deps.getFirestore();
  }
  const fsRes = await ensureFirestoreReady();
  if (!fsRes.ok) {
    throw new HouseholdTxError('network_error', fsRes.error.message);
  }
  return fsRes.value;
}

function parseInput<T>(
  schema: { safeParse: (data: unknown) => { success: true; data: T } | { success: false; error: z.ZodError } },
  raw: unknown,
  label: string,
): Result<T, AuthError> {
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message;
    return authErr('invalid_argument', firstIssue ? `Invalid ${label}: ${firstIssue}` : `Invalid ${label} input.`);
  }
  return ok(parsed.data);
}

async function allocateUniqueInviteCode(
  firestore: Firestore,
  tx: Transaction,
  getRandomValues: (buffer: Uint8Array<ArrayBuffer>) => Uint8Array<ArrayBuffer>,
  excludeCode?: string,
): Promise<string> {
  for (let attempt = 0; attempt < MAX_INVITE_CODE_ATTEMPTS; attempt += 1) {
    const candidate = generateInviteCode(getRandomValues);
    if (candidate === excludeCode) {
      continue;
    }
    const inviteSnap = await tx.get(doc(firestore, `invites/${candidate}`));
    if (!inviteSnap.exists()) {
      return candidate;
    }
  }
  throw new HouseholdTxError(
    'network_error',
    'Could not allocate a unique invite code. Please retry.',
  );
}

function handleTxFailure(action: string, cause: unknown, meta?: Record<string, unknown>): Result<never, AuthError> {
  const mapped = mapFirestoreTxError(cause, `Failed to ${action}.`);
  const diag = diagnoseError(cause);
  if (
    mapped.code === 'unauthenticated' ||
    mapped.code === 'already_exists' ||
    mapped.code === 'not_found' ||
    mapped.code === 'rate_limited' ||
    mapped.code === 'invalid_argument' ||
    mapped.code === 'permission_denied' ||
    mapped.code === 'failed_precondition'
  ) {
    log.warn(`Household tx ${action} rejected`, {
      mappedCode: mapped.code,
      category: diag.category,
      rawCode: diag.rawCode,
      ...meta,
    });
  } else {
    log.error(`Household tx ${action} failed`, cause, {
      mappedCode: mapped.code,
      category: diag.category,
      rawCode: diag.rawCode,
      diagnosis: diag.diagnosis,
      ...meta,
    });
  }
  return authErr(mapped.code, mapped.message, cause);
}

/**
 * Atomically creates a household, admin member, 11 prototype default categories,
 * `users/{uid}`, and `invites/{code}` via client-side Firestore `runTransaction`.
 */
export async function createHousehold(
  rawInput: CreateHouseholdInput,
  deps: HouseholdTxDeps = {},
): Promise<Result<CreateHouseholdOutput, AuthError>> {
  const parsed = parseInput(createHouseholdInputSchema, rawInput, 'createHousehold');
  if (!parsed.ok) {
    return parsed;
  }
  const input = parsed.value;
  const generateId = deps.generateId ?? generateUuid;
  const now = deps.now ?? Date.now;
  const getRandomValues = deps.getRandomValues ?? defaultGetRandomValues;

  try {
    const uid = await resolveUid(deps);
    if (!uid) {
      return authErr('unauthenticated', 'Please sign in before creating a household.');
    }
    const firestore = await resolveFirestore(deps);

    const output = await runTransaction(firestore, async (tx) => {
      const userRef = doc(firestore, `users/${uid}`);
      const userSnap = await tx.get(userRef);
      if (userSnap.exists()) {
        throw new HouseholdTxError('already_exists', 'User already belongs to a household.');
      }

      const rateLimitRef = doc(firestore, `joinRateLimits/${uid}`);
      const rateLimitSnap = await tx.get(rateLimitRef);
      if (rateLimitSnap.exists()) {
        const rateData = rateLimitSnap.data() as Partial<JoinRateLimitDoc> | undefined;
        if (typeof rateData?.blockedUntilMs === 'number' && now() < rateData.blockedUntilMs) {
          throw new HouseholdTxError(
            'rate_limited',
            'Too many invalid invite attempts. Please try again later.',
          );
        }
      }

      const inviteCode = await allocateUniqueInviteCode(firestore, tx, getRandomValues);
      const householdId = generateId();
      const memberId = generateId();
      const nowMs = now();

      const householdRef = doc(firestore, `households/${householdId}`);
      const memberRef = doc(firestore, `households/${householdId}/members/${memberId}`);
      const inviteRef = doc(firestore, `invites/${inviteCode}`);

      tx.set(householdRef, {
        id: householdId,
        name: input.name,
        baseCurrency: input.baseCurrency,
        budgetResetDay: input.budgetResetDay,
        inviteCode,
        inviteCodeUpdatedAtMs: nowMs,
        createdAtMs: nowMs,
        updatedAtMs: nowMs,
        deletedAtMs: null,
        serverUpdatedAt: serverTimestamp(),
        lastOutboxId: null,
      });

      tx.set(memberRef, {
        id: memberId,
        householdId,
        userId: uid,
        displayName: input.displayName,
        avatarColor: input.avatarColor,
        role: 'admin',
        alert80PctEnabled: true,
        billDueAlertsEnabled: true,
        createdAtMs: nowMs,
        updatedAtMs: nowMs,
        deletedAtMs: null,
        serverUpdatedAt: serverTimestamp(),
        lastOutboxId: null,
      });

      for (const category of DEFAULT_CATEGORIES) {
        const categoryId = generateId();
        const categoryRef = doc(firestore, `households/${householdId}/categories/${categoryId}`);
        tx.set(categoryRef, {
          id: categoryId,
          householdId,
          name: category.name,
          kind: category.kind,
          icon: category.icon,
          colorToken: category.colorToken,
          isDefault: true,
          sortOrder: category.sortOrder,
          createdAtMs: nowMs,
          updatedAtMs: nowMs,
          deletedAtMs: null,
          serverUpdatedAt: serverTimestamp(),
          lastOutboxId: null,
        });
      }

      tx.set(userRef, {
        householdId,
        memberId,
        updatedAtMs: nowMs,
        serverUpdatedAt: serverTimestamp(),
        lastOutboxId: null,
      });

      tx.set(inviteRef, {
        householdId,
        createdByUserId: uid,
        updatedAtMs: nowMs,
        serverUpdatedAt: serverTimestamp(),
        lastOutboxId: null,
      });

      if (rateLimitSnap.exists()) {
        tx.delete(rateLimitRef);
      }

      return { householdId, memberId, inviteCode };
    });

    log.state('Household created via client transaction', { householdId: output.householdId });
    return ok(output);
  } catch (cause) {
    return handleTxFailure('createHousehold', cause);
  }
}

/**
 * Joins an existing household using a normalized 6-character invite code,
 * updating `invites/{code}.updatedAtMs` to prove possession inside `runTransaction`
 * and enforcing per-UID join rate limiting on invalid attempts.
 */
export async function joinHouseholdByCode(
  rawInput: JoinHouseholdByCodeInput,
  deps: HouseholdTxDeps = {},
): Promise<Result<JoinHouseholdByCodeOutput, AuthError>> {
  const parsed = parseInput(joinHouseholdByCodeInputSchema, rawInput, 'joinHouseholdByCode');
  if (!parsed.ok) {
    return parsed;
  }
  const input = parsed.value;
  const generateId = deps.generateId ?? generateUuid;
  const now = deps.now ?? Date.now;

  let uid: string | null = null;
  let firestore: Firestore;

  try {
    uid = await resolveUid(deps);
    if (!uid) {
      return authErr('unauthenticated', 'Please sign in before joining a household.');
    }
    firestore = await resolveFirestore(deps);
  } catch (cause) {
    return handleTxFailure('joinHouseholdByCode', cause);
  }

  const rateLimitRef = doc(firestore, `joinRateLimits/${uid}`);

  try {
    const output = await runTransaction(firestore, async (tx) => {
      const rateLimitSnap = await tx.get(rateLimitRef);
      if (rateLimitSnap.exists()) {
        const rateData = rateLimitSnap.data() as Partial<JoinRateLimitDoc> | undefined;
        if (typeof rateData?.blockedUntilMs === 'number' && now() < rateData.blockedUntilMs) {
          throw new HouseholdTxError(
            'rate_limited',
            'Too many invalid invite attempts. Please try again later.',
          );
        }
      }

      const userRef = doc(firestore, `users/${uid}`);
      const userSnap = await tx.get(userRef);
      if (userSnap.exists()) {
        throw new HouseholdTxError('already_exists', 'User already belongs to a household.');
      }

      const inviteRef = doc(firestore, `invites/${input.inviteCode}`);
      const inviteSnap = await tx.get(inviteRef);
      if (!inviteSnap.exists()) {
        throw new HouseholdTxError('not_found', 'Invite code not found.');
      }

      const inviteData = inviteSnap.data() as Record<string, unknown> | undefined;
      const householdId =
        typeof inviteData?.householdId === 'string' && inviteData.householdId.length > 0
          ? inviteData.householdId
          : null;
      if (!householdId) {
        throw new HouseholdTxError('not_found', 'Invite code not found.');
      }

      const prevInviteUpdatedAtMs =
        typeof inviteData?.updatedAtMs === 'number' ? inviteData.updatedAtMs : 0;
      const nowMs = Math.max(now(), prevInviteUpdatedAtMs + 1);
      const memberId = generateId();
      const memberRef = doc(firestore, `households/${householdId}/members/${memberId}`);

      tx.update(inviteRef, {
        updatedAtMs: nowMs,
        serverUpdatedAt: serverTimestamp(),
        lastOutboxId: null,
      });

      tx.set(memberRef, {
        id: memberId,
        householdId,
        userId: uid,
        displayName: input.displayName,
        avatarColor: input.avatarColor,
        role: 'member',
        alert80PctEnabled: true,
        billDueAlertsEnabled: true,
        createdAtMs: nowMs,
        updatedAtMs: nowMs,
        deletedAtMs: null,
        serverUpdatedAt: serverTimestamp(),
        lastOutboxId: null,
      });

      tx.set(userRef, {
        householdId,
        memberId,
        updatedAtMs: nowMs,
        serverUpdatedAt: serverTimestamp(),
        lastOutboxId: null,
      });

      if (rateLimitSnap.exists()) {
        tx.delete(rateLimitRef);
      }

      return { householdId, memberId };
    });

    log.state('Joined household via client transaction', { householdId: output.householdId });
    return ok(output);
  } catch (cause) {
    if (cause instanceof HouseholdTxError && cause.code === 'not_found') {
      try {
        await runTransaction(firestore, async (rlTx) => {
          const snap = await rlTx.get(rateLimitRef);
          const nowMs = now();
          const existing = snap.exists()
            ? (snap.data() as Partial<JoinRateLimitDoc> | undefined)
            : null;
          const windowExpired =
            !existing ||
            typeof existing.windowStartedAtMs !== 'number' ||
            nowMs - existing.windowStartedAtMs >= JOIN_RATE_LIMIT_WINDOW_MS ||
            (typeof existing.blockedUntilMs === 'number' && nowMs >= existing.blockedUntilMs);

          if (windowExpired) {
            rlTx.set(rateLimitRef, {
              failedAttempts: 1,
              windowStartedAtMs: nowMs,
              blockedUntilMs: null,
              updatedAtMs: nowMs,
            });
            return;
          }

          const nextAttempts = (existing.failedAttempts ?? 0) + 1;
          const blockedUntilMs =
            nextAttempts >= MAX_FAILED_JOIN_ATTEMPTS ? nowMs + JOIN_RATE_LIMIT_WINDOW_MS : null;
          rlTx.set(rateLimitRef, {
            failedAttempts: nextAttempts,
            windowStartedAtMs: existing.windowStartedAtMs,
            blockedUntilMs,
            updatedAtMs: nowMs,
          });
        });
      } catch (rateLimitError) {
        log.warn('Failed to update joinRateLimits after missing invite code', {
          reason: rateLimitError instanceof Error ? rateLimitError.message : String(rateLimitError),
        });
      }
    }

    return handleTxFailure('joinHouseholdByCode', cause);
  }
}

/**
 * Rotates a household's 6-character invite code inside a client Firestore
 * transaction, atomically deleting `invites/{oldCode}` and creating `invites/{newCode}`.
 */
export async function rotateInviteCode(
  rawInput: RotateInviteCodeInput,
  deps: HouseholdTxDeps = {},
): Promise<Result<RotateInviteCodeOutput, AuthError>> {
  const parsed = parseInput(rotateInviteCodeInputSchema, rawInput, 'rotateInviteCode');
  if (!parsed.ok) {
    return parsed;
  }
  const input = parsed.value;
  const now = deps.now ?? Date.now;
  const getRandomValues = deps.getRandomValues ?? defaultGetRandomValues;

  try {
    const uid = await resolveUid(deps);
    if (!uid) {
      return authErr('unauthenticated', 'Please sign in before rotating an invite code.');
    }
    const firestore = await resolveFirestore(deps);

    const output = await runTransaction(firestore, async (tx) => {
      const userSnap = await tx.get(doc(firestore, `users/${uid}`));
      const userData = userSnap.data() as Record<string, unknown> | undefined;
      if (!userSnap.exists() || userData?.householdId !== input.householdId) {
        throw new HouseholdTxError('permission_denied', 'Not a member of this household.');
      }

      const callerMemberId =
        typeof userData.memberId === 'string' && userData.memberId.length > 0
          ? userData.memberId
          : null;
      if (!callerMemberId) {
        throw new HouseholdTxError('permission_denied', 'Not a member of this household.');
      }

      const callerSnap = await tx.get(
        doc(firestore, `households/${input.householdId}/members/${callerMemberId}`),
      );
      const callerData = callerSnap.data() as Record<string, unknown> | undefined;
      if (
        !callerSnap.exists() ||
        callerData?.deletedAtMs !== null ||
        callerData?.userId !== uid ||
        callerData?.role !== 'admin'
      ) {
        throw new HouseholdTxError('permission_denied', 'Household admin role required.');
      }

      const householdRef = doc(firestore, `households/${input.householdId}`);
      const householdSnap = await tx.get(householdRef);
      const householdData = householdSnap.data() as Record<string, unknown> | undefined;
      if (!householdSnap.exists() || householdData?.deletedAtMs !== null) {
        throw new HouseholdTxError('not_found', 'Household not found.');
      }

      const oldCode =
        typeof householdData?.inviteCode === 'string' ? householdData.inviteCode : undefined;
      const newCode = await allocateUniqueInviteCode(firestore, tx, getRandomValues, oldCode);
      const prevUpdatedAtMs =
        typeof householdData?.updatedAtMs === 'number' ? householdData.updatedAtMs : 0;
      const nowMs = Math.max(now(), prevUpdatedAtMs + 1);

      if (oldCode) {
        tx.delete(doc(firestore, `invites/${oldCode}`));
      }

      tx.set(doc(firestore, `invites/${newCode}`), {
        householdId: input.householdId,
        createdByUserId: uid,
        updatedAtMs: nowMs,
        serverUpdatedAt: serverTimestamp(),
        lastOutboxId: null,
      });

      tx.update(householdRef, {
        inviteCode: newCode,
        inviteCodeUpdatedAtMs: nowMs,
        updatedAtMs: nowMs,
        serverUpdatedAt: serverTimestamp(),
        lastOutboxId: null,
      });

      return { inviteCode: newCode, inviteCodeUpdatedAtMs: nowMs };
    });

    log.state('Invite code rotated via client transaction', { householdId: input.householdId });
    return ok(output);
  } catch (cause) {
    return handleTxFailure('rotateInviteCode', cause, { householdId: input.householdId });
  }
}

/**
 * Soft-deletes a household member and deletes `users/{targetUid}` atomically.
 * Admins may remove other members, and a member may remove themselves when
 * another active admin is verified inside the transaction.
 */
export async function removeMember(
  rawInput: RemoveMemberInput,
  deps: HouseholdTxDeps = {},
): Promise<Result<RemoveMemberOutput, AuthError>> {
  const parsed = parseInput(removeMemberInputSchema, rawInput, 'removeMember');
  if (!parsed.ok) {
    return parsed;
  }
  const input = parsed.value;
  const now = deps.now ?? Date.now;

  try {
    const uid = await resolveUid(deps);
    if (!uid) {
      return authErr('unauthenticated', 'Please sign in before removing a member.');
    }
    const firestore = await resolveFirestore(deps);

    // Pre-collect candidate other active admin refs for self-removal because
    // @react-native-firebase/firestore Transaction.get() accepts DocumentReference only.
    let candidateOtherAdminRefs: DocumentReference[] = [];
    const preUserSnap = await getDoc(doc(firestore, `users/${uid}`));
    const preUserData = preUserSnap.data() as Record<string, unknown> | undefined;
    if (
      preUserSnap.exists() &&
      preUserData?.householdId === input.householdId &&
      preUserData?.memberId === input.memberId
    ) {
      const adminsSnap = await getDocs(
        query(
          collection(firestore, `households/${input.householdId}/members`),
          where('deletedAtMs', '==', null),
          where('role', '==', 'admin'),
        ),
      );
      candidateOtherAdminRefs = adminsSnap.docs
        .filter((docSnap) => docSnap.id !== input.memberId)
        .map((docSnap) => doc(firestore, `households/${input.householdId}/members/${docSnap.id}`));
    }

    const output = await runTransaction(firestore, async (tx) => {
      const userSnap = await tx.get(doc(firestore, `users/${uid}`));
      const userData = userSnap.data() as Record<string, unknown> | undefined;
      if (!userSnap.exists() || userData?.householdId !== input.householdId) {
        throw new HouseholdTxError('permission_denied', 'Not a member of this household.');
      }

      const callerMemberId =
        typeof userData.memberId === 'string' && userData.memberId.length > 0
          ? userData.memberId
          : null;
      if (!callerMemberId) {
        throw new HouseholdTxError('permission_denied', 'Not a member of this household.');
      }

      const callerSnap = await tx.get(
        doc(firestore, `households/${input.householdId}/members/${callerMemberId}`),
      );
      const callerData = callerSnap.data() as Record<string, unknown> | undefined;
      if (!callerSnap.exists() || callerData?.deletedAtMs !== null || callerData?.userId !== uid) {
        throw new HouseholdTxError('permission_denied', 'Active household membership required.');
      }

      const isSelf = callerMemberId === input.memberId;
      const isAdmin = callerData.role === 'admin';
      if (!isAdmin && !isSelf) {
        throw new HouseholdTxError(
          'permission_denied',
          'Admin role required to remove other members.',
        );
      }

      const targetRef = doc(firestore, `households/${input.householdId}/members/${input.memberId}`);
      const targetSnap = await tx.get(targetRef);
      const targetData = targetSnap.data() as Record<string, unknown> | undefined;
      if (!targetSnap.exists() || targetData?.deletedAtMs !== null) {
        throw new HouseholdTxError('not_found', 'Member not found.');
      }

      if (isSelf) {
        let hasOtherActiveAdmin = false;
        for (const adminRef of candidateOtherAdminRefs) {
          const adminSnap = await tx.get(adminRef);
          const adminData = adminSnap.data() as Record<string, unknown> | undefined;
          if (
            adminSnap.exists() &&
            adminData?.deletedAtMs === null &&
            adminData?.role === 'admin'
          ) {
            hasOtherActiveAdmin = true;
            break;
          }
        }
        if (!hasOtherActiveAdmin) {
          throw new HouseholdTxError(
            'failed_precondition',
            'Another active admin must remain before removing yourself.',
          );
        }
      }

      const targetUid = typeof targetData.userId === 'string' ? targetData.userId : undefined;
      const prevUpdatedAtMs =
        typeof targetData.updatedAtMs === 'number' ? targetData.updatedAtMs : 0;
      const nowMs = Math.max(now(), prevUpdatedAtMs + 1);

      tx.update(targetRef, {
        deletedAtMs: nowMs,
        updatedAtMs: nowMs,
        serverUpdatedAt: serverTimestamp(),
        lastOutboxId: null,
      });

      if (targetUid) {
        tx.delete(doc(firestore, `users/${targetUid}`));
      }

      return { removedMemberId: input.memberId };
    });

    log.state('Member removed via client transaction', {
      householdId: input.householdId,
      removedMemberId: output.removedMemberId,
    });
    return ok(output);
  } catch (cause) {
    return handleTxFailure('removeMember', cause, {
      householdId: input.householdId,
      memberId: input.memberId,
    });
  }
}
