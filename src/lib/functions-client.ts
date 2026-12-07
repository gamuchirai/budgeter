import { getApp } from '@react-native-firebase/app';
import { getAuth } from '@react-native-firebase/auth';
import {
  authErr,
  mapCallableErrorStatus,
  type AuthError,
} from '../features/auth/errors';
import { getFirebaseEmulatorHost } from './firebase';
import { createLogger, diagnoseError } from './logger';
import { ok, type Result } from './result';

const log = createLogger('functions');

const DEFAULT_FUNCTIONS_REGION = 'us-central1';
const DEFAULT_CALL_TIMEOUT_MS = 15_000;

export interface CreateHouseholdRequest {
  readonly name: string;
  readonly baseCurrency: string;
  readonly budgetResetDay: number;
  readonly displayName: string;
  readonly avatarColor: string;
}

export interface CreateHouseholdResponse {
  readonly householdId: string;
  readonly memberId: string;
  readonly inviteCode: string;
}

export interface JoinHouseholdByCodeRequest {
  readonly inviteCode: string;
  readonly displayName: string;
  readonly avatarColor: string;
}

export interface JoinHouseholdByCodeResponse {
  readonly householdId: string;
  readonly memberId: string;
}

export interface CallCloudFunctionOptions {
  readonly timeoutMs?: number;
  readonly fetchImpl?: typeof fetch;
  readonly getIdToken?: () => Promise<string | null>;
}

/**
 * Resolves the HTTPS or local emulator URL for a Firebase Cloud Functions v2
 * `onCall` endpoint.
 */
export function resolveCloudFunctionUrl(name: string): Result<string, AuthError> {
  const projectId = getApp().options.projectId;
  if (!projectId) {
    return authErr('config_error', 'Firebase projectId is missing from app options.');
  }
  const region = process.env.EXPO_PUBLIC_FIREBASE_FUNCTIONS_REGION?.trim() || DEFAULT_FUNCTIONS_REGION;
  if (process.env.EXPO_PUBLIC_USE_FIREBASE_EMULATOR === 'true') {
    const host = getFirebaseEmulatorHost();
    return ok(`http://${host}:5001/${projectId}/${region}/${name}`);
  }
  return ok(`https://${region}-${projectId}.cloudfunctions.net/${name}`);
}

/**
 * Calls a Firebase `onCall` Cloud Function over its HTTP JSON wire protocol
 * (`{ data }` request, `{ result }` / `{ error }` response) with Bearer auth.
 */
export async function callCloudFunction<TInput, TOutput>(
  name: string,
  data: TInput,
  options: CallCloudFunctionOptions = {},
): Promise<Result<TOutput, AuthError>> {
  const urlResult = resolveCloudFunctionUrl(name);
  if (!urlResult.ok) {
    return urlResult;
  }

  let idToken: string | null = null;
  try {
    if (options.getIdToken) {
      idToken = await options.getIdToken();
    } else {
      const currentUser = getAuth(getApp()).currentUser;
      idToken = currentUser ? await currentUser.getIdToken() : null;
    }
  } catch (cause) {
    const diag = diagnoseError(cause);
    log.warn('Cloud Function auth token unavailable', {
      name,
      category: diag.category,
      rawCode: diag.rawCode,
      diagnosis: diag.diagnosis,
      cause,
    });
    return authErr('unauthenticated', 'Unable to verify your sign-in session.', cause);
  }

  if (!idToken) {
    log.warn('Cloud Function skipped: no Firebase ID token', { name });
    return authErr('unauthenticated', 'Please sign in before continuing.');
  }

  const fetchFn = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_CALL_TIMEOUT_MS;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const startedAtMs = Date.now();
  log.debug('Calling Cloud Function', { name, url: urlResult.value, timeoutMs });

  try {
    const response = await fetchFn(urlResult.value, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ data }),
      signal: controller.signal,
    });

    let body: { result?: TOutput; error?: { status?: string; message?: string } } | null = null;
    try {
      body = (await response.json()) as {
        result?: TOutput;
        error?: { status?: string; message?: string };
      };
    } catch {
      body = null;
    }

    if (body?.error) {
      const mapped = mapCallableErrorStatus(
        body.error.status ?? response.status,
        body.error.message,
      );
      log.warn('Cloud Function returned error envelope', {
        name,
        url: urlResult.value,
        httpStatus: response.status,
        serverStatus: body.error.status ?? null,
        serverMessage: body.error.message ?? null,
        mappedCode: mapped.code,
        durationMs: Date.now() - startedAtMs,
      });
      return authErr(mapped.code, mapped.message, body.error);
    }

    if (!response.ok || !body || !('result' in body)) {
      const mapped = mapCallableErrorStatus(
        response.status,
        `Cloud Function ${name} failed with status ${response.status}.`,
      );
      log.warn('Cloud Function returned non-OK HTTP status', {
        name,
        url: urlResult.value,
        httpStatus: response.status,
        mappedCode: mapped.code,
        durationMs: Date.now() - startedAtMs,
      });
      return authErr(mapped.code, mapped.message);
    }

    log.debug('Cloud Function succeeded', {
      name,
      httpStatus: response.status,
      durationMs: Date.now() - startedAtMs,
    });
    return ok(body.result as TOutput);
  } catch (cause) {
    const diag = diagnoseError(cause);
    if (cause instanceof Error && cause.name === 'AbortError') {
      log.error('Cloud Function request timed out', cause, {
        name,
        url: urlResult.value,
        timeoutMs,
        durationMs: Date.now() - startedAtMs,
        category: diag.category,
        diagnosis: diag.diagnosis,
      });
      return authErr('network_error', 'Request timed out. Check your connection and try again.', cause);
    }
    log.error('Cloud Function network request failed', cause, {
      name,
      url: urlResult.value,
      durationMs: Date.now() - startedAtMs,
      category: diag.category,
      rawCode: diag.rawCode,
      diagnosis: diag.diagnosis,
    });
    return authErr(
      'network_error',
      'Unable to reach Hearth servers. Check your connection and try again.',
      cause,
    );
  } finally {
    clearTimeout(timer);
  }
}

export function createHouseholdCallable(
  input: CreateHouseholdRequest,
  options?: CallCloudFunctionOptions,
): Promise<Result<CreateHouseholdResponse, AuthError>> {
  return callCloudFunction<CreateHouseholdRequest, CreateHouseholdResponse>(
    'createHousehold',
    input,
    options,
  );
}

export function joinHouseholdByCodeCallable(
  input: JoinHouseholdByCodeRequest,
  options?: CallCloudFunctionOptions,
): Promise<Result<JoinHouseholdByCodeResponse, AuthError>> {
  return callCloudFunction<JoinHouseholdByCodeRequest, JoinHouseholdByCodeResponse>(
    'joinHouseholdByCode',
    input,
    options,
  );
}
