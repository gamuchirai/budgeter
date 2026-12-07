import { err, type Result } from '../../lib/result';

export type AuthErrorCode =
  | 'cancelled'
  | 'invalid_email'
  | 'expired_link'
  | 'invalid_link'
  | 'missing_email'
  | 'play_services_unavailable'
  | 'network_error'
  | 'rate_limited'
  | 'already_exists'
  | 'not_found'
  | 'invalid_argument'
  | 'unauthenticated'
  | 'config_error'
  | 'unknown';

export interface AuthError {
  readonly code: AuthErrorCode;
  readonly message: string;
  readonly cause?: unknown;
}

export function authErr(
  code: AuthErrorCode,
  message: string,
  cause?: unknown,
): Result<never, AuthError> {
  return err({ code, message, cause });
}

function getErrorCode(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    return String((error as { code: unknown }).code);
  }
  return '';
}

function getErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return fallback;
}

/** Maps Firebase Auth error codes to typed `AuthError` values. */
export function mapFirebaseAuthError(error: unknown): AuthError {
  const code = getErrorCode(error).toLowerCase();
  const message = getErrorMessage(error, 'Authentication failed.');

  switch (code) {
    case 'auth/invalid-email':
      return { code: 'invalid_email', message: 'Please enter a valid email address.', cause: error };
    case 'auth/expired-action-code':
      return {
        code: 'expired_link',
        message: 'This sign-in link has expired. Request a new link to continue.',
        cause: error,
      };
    case 'auth/invalid-action-code':
      return {
        code: 'invalid_link',
        message: 'This sign-in link is invalid or has already been used.',
        cause: error,
      };
    case 'auth/too-many-requests':
      return {
        code: 'rate_limited',
        message: 'Too many requests. Please wait a moment and try again.',
        cause: error,
      };
    case 'auth/network-request-failed':
      return {
        code: 'network_error',
        message: 'Network unavailable. Check your connection and try again.',
        cause: error,
      };
    case 'auth/user-disabled':
    case 'auth/user-token-expired':
    case 'auth/requires-recent-login':
      return { code: 'unauthenticated', message, cause: error };
    case 'auth/operation-not-allowed':
    case 'auth/invalid-api-key':
      return { code: 'config_error', message, cause: error };
    default:
      if (message.includes('CONFIGURATION_NOT_FOUND')) {
        return {
          code: 'config_error',
          message:
            'Firebase Authentication is not enabled for this project. Enable Email link sign-in in the Firebase Console.',
          cause: error,
        };
      }
      return { code: 'unknown', message, cause: error };
  }
}

/** Maps `@react-native-google-signin/google-signin` errors to typed `AuthError` values. */
export function mapGoogleSignInError(error: unknown): AuthError {
  const code = getErrorCode(error).toUpperCase();
  const message = getErrorMessage(error, 'Google Sign-In failed.');

  if (code === 'SIGN_IN_CANCELLED' || code === '12501' || code === 'IN_PROGRESS') {
    return { code: 'cancelled', message: 'Google Sign-In was cancelled.', cause: error };
  }
  if (code === 'PLAY_SERVICES_NOT_AVAILABLE') {
    return {
      code: 'play_services_unavailable',
      message: 'Google Play Services is unavailable or out of date on this device.',
      cause: error,
    };
  }
  if (code === 'NETWORK_ERROR' || code === '7') {
    return {
      code: 'network_error',
      message: 'Network unavailable. Check your connection and try again.',
      cause: error,
    };
  }
  if (code === 'DEVELOPER_ERROR' || code === '10') {
    return {
      code: 'config_error',
      message: 'Google Sign-In is misconfigured for this build.',
      cause: error,
    };
  }
  return { code: 'unknown', message, cause: error };
}

/** Maps Cloud Functions `onCall` error status strings or HTTP codes to `AuthError`. */
export function mapCallableErrorStatus(
  statusOrCode: string | number,
  message?: string,
): AuthError {
  const normalized = String(statusOrCode).toUpperCase();
  const text = message || 'Request failed.';

  switch (normalized) {
    case 'UNAUTHENTICATED':
    case '401':
      return { code: 'unauthenticated', message: text };
    case 'ALREADY_EXISTS':
    case 'ALREADY-EXISTS':
    case '409':
      return { code: 'already_exists', message: text };
    case 'NOT_FOUND':
    case 'NOT-FOUND':
    case '404':
      return { code: 'not_found', message: text };
    case 'RESOURCE_EXHAUSTED':
    case 'RESOURCE-EXHAUSTED':
    case '429':
      return { code: 'rate_limited', message: text };
    case 'INVALID_ARGUMENT':
    case 'INVALID-ARGUMENT':
    case '400':
      return { code: 'invalid_argument', message: text };
    case 'UNAVAILABLE':
    case 'DEADLINE_EXCEEDED':
    case '503':
    case '504':
      return { code: 'network_error', message: text };
    default:
      return { code: 'unknown', message: text };
  }
}
