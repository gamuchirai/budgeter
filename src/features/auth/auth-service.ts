import { getApp } from '@react-native-firebase/app';
import {
  GoogleAuthProvider,
  isSignInWithEmailLink,
  sendSignInLinkToEmail,
  signInWithCredential,
  signInWithEmailLink,
  signOut,
  type ActionCodeSettings,
  type User,
} from '@react-native-firebase/auth';
import { GoogleSignin } from '@react-native-google-signin/google-signin';
import { Platform } from 'react-native';
import { configureGoogleSignIn, ensureAuthReady } from '../../lib/firebase';
import { createLogger, diagnoseError } from '../../lib/logger';
import { ok, type Result } from '../../lib/result';
import {
  authErr,
  mapFirebaseAuthError,
  mapGoogleSignInError,
  type AuthError,
} from './errors';
import {
  clearPendingMagicLink,
  getAuthSessionState,
  setPendingMagicLink,
} from './session-repository';

const log = createLogger('auth');

const EXPECTED_OPERATIONAL_CODES = new Set([
  'rate_limited',
  'network_error',
  'invalid_email',
  'expired_link',
  'invalid_link',
  'play_services_unavailable',
]);

export const MAGIC_LINK_RESEND_COOLDOWN_MS = 60_000;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Resolves the HTTPS origin used for Email Magic Link and web invite redirects. */
export function getAuthLinkOrigin(): string {
  const configured = process.env.EXPO_PUBLIC_FIREBASE_AUTH_LINK_DOMAIN?.trim();
  if (configured) {
    const withProtocol = /^https?:\/\//i.test(configured)
      ? configured
      : `https://${configured}`;
    return withProtocol.replace(/\/+$/, '');
  }
  const projectId = getApp().options.projectId;
  return projectId
    ? `https://${projectId}.firebaseapp.com`
    : 'https://hearth-app.firebaseapp.com';
}

/** Builds Firebase Auth `ActionCodeSettings` for passwordless Email Magic Link sign-in. */
export function buildActionCodeSettings(): ActionCodeSettings {
  return {
    url: `${getAuthLinkOrigin()}/auth/link`,
    handleCodeInApp: true,
    iOS: {
      bundleId: 'com.hearth.family',
    },
    android: {
      packageName: 'com.hearth.family',
      installApp: false,
    },
  };
}

/** Signs in with Google Sign-In v17 and exchanges the ID token with Firebase Auth. */
export async function signInWithGoogle(): Promise<
  Result<User, AuthError>
> {
  if (!configureGoogleSignIn()) {
    return authErr(
      'config_error',
      'Google Sign-In is not configured (EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID is missing).',
    );
  }

  const ready = await ensureAuthReady();
  if (!ready.ok) {
    return authErr('unknown', ready.error.message, ready.error);
  }

  try {
    if (Platform.OS === 'android') {
      await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    }
    const response = await GoogleSignin.signIn();
    if (response.type === 'cancelled') {
      return authErr('cancelled', 'Google Sign-In was cancelled.');
    }
    const idToken = response.data?.idToken;
    if (!idToken) {
      return authErr('unknown', 'Google Sign-In did not return an ID token.');
    }

    const credential = GoogleAuthProvider.credential(idToken);
    const userCredential = await signInWithCredential(ready.value, credential);
    return ok(userCredential.user);
  } catch (error) {
    const mapped = mapGoogleSignInError(error);
    const finalMapped = mapped.code !== 'unknown' ? mapped : mapFirebaseAuthError(error);
    const diag = diagnoseError(error);
    if (finalMapped.code === 'cancelled') {
      log.state('Google Sign-In cancelled');
    } else if (EXPECTED_OPERATIONAL_CODES.has(finalMapped.code)) {
      log.warn('Google Sign-In failed', {
        mappedCode: finalMapped.code,
        category: diag.category,
        rawCode: diag.rawCode,
        diagnosis: diag.diagnosis,
      });
    } else {
      log.error('Google Sign-In failed', error, {
        mappedCode: finalMapped.code,
        category: diag.category,
        rawCode: diag.rawCode,
        diagnosis: diag.diagnosis,
      });
    }
    return authErr(finalMapped.code, finalMapped.message, error);
  }
}

/**
 * Normalizes and validates an email address, enforces the 60s resend cooldown,
 * sends a Firebase Email Magic Link, and persists pending link state in SQLite.
 */
export async function requestEmailMagicLink(
  rawEmail: string,
  nowMs: number = Date.now(),
): Promise<Result<{ email: string; sentAtMs: number }, AuthError>> {
  const email = rawEmail.trim().toLowerCase();
  if (!EMAIL_REGEX.test(email)) {
    return authErr('invalid_email', 'Please enter a valid email address.');
  }

  const sessionRes = getAuthSessionState();
  if (sessionRes.ok && sessionRes.value) {
    const { pendingMagicLinkEmail, pendingMagicLinkSentAtMs } = sessionRes.value;
    if (
      pendingMagicLinkEmail === email &&
      typeof pendingMagicLinkSentAtMs === 'number' &&
      nowMs - pendingMagicLinkSentAtMs < MAGIC_LINK_RESEND_COOLDOWN_MS
    ) {
      const remainingSec = Math.ceil(
        (MAGIC_LINK_RESEND_COOLDOWN_MS - (nowMs - pendingMagicLinkSentAtMs)) / 1000,
      );
      return authErr(
        'rate_limited',
        `Please wait ${remainingSec}s before requesting another sign-in link.`,
      );
    }
  }

  const ready = await ensureAuthReady();
  if (!ready.ok) {
    return authErr('unknown', ready.error.message, ready.error);
  }

  try {
    await sendSignInLinkToEmail(ready.value, email, buildActionCodeSettings());
    setPendingMagicLink(email, nowMs);
    return ok({ email, sentAtMs: nowMs });
  } catch (error) {
    const mapped = mapFirebaseAuthError(error);
    const diag = diagnoseError(error);
    const meta = {
      mappedCode: mapped.code,
      category: diag.category,
      rawCode: diag.rawCode,
      diagnosis: diag.diagnosis,
    };
    if (EXPECTED_OPERATIONAL_CODES.has(mapped.code)) {
      log.warn('sendSignInLinkToEmail failed', meta);
    } else {
      log.error('sendSignInLinkToEmail failed', error, meta);
    }
    return authErr(mapped.code, mapped.message, error);
  }
}

/**
 * Completes an Email Magic Link sign-in from an incoming deep/universal link URL.
 * Returns `missing_email` if opened on a device without `pendingMagicLinkEmail`.
 */
export async function completeEmailMagicLink(
  url: string,
  overrideEmail?: string,
): Promise<Result<User, AuthError>> {
  const ready = await ensureAuthReady();
  if (!ready.ok) {
    return authErr('unknown', ready.error.message, ready.error);
  }

  if (!isSignInWithEmailLink(ready.value, url)) {
    return authErr('invalid_link', 'This link is not a valid Hearth sign-in link.');
  }

  const sessionRes = getAuthSessionState();
  const savedEmail = sessionRes.ok ? sessionRes.value?.pendingMagicLinkEmail : null;
  const email = (overrideEmail?.trim().toLowerCase() || savedEmail || '').trim();

  if (!email) {
    return authErr(
      'missing_email',
      'Enter the email address you used to request this sign-in link.',
    );
  }
  if (!EMAIL_REGEX.test(email)) {
    return authErr('invalid_email', 'Please enter a valid email address.');
  }

  try {
    const userCredential = await signInWithEmailLink(ready.value, email, url);
    clearPendingMagicLink();
    return ok(userCredential.user);
  } catch (error) {
    const mapped = mapFirebaseAuthError(error);
    const diag = diagnoseError(error);
    const meta = {
      mappedCode: mapped.code,
      category: diag.category,
      rawCode: diag.rawCode,
      diagnosis: diag.diagnosis,
      url,
    };
    if (EXPECTED_OPERATIONAL_CODES.has(mapped.code)) {
      log.warn('signInWithEmailLink failed', meta);
    } else {
      log.error('signInWithEmailLink failed', error, meta);
    }
    return authErr(mapped.code, mapped.message, error);
  }
}

/** Signs out of both Google Sign-In and Firebase Auth. */
export async function signOutAll(): Promise<Result<void, AuthError>> {
  try {
    try {
      await GoogleSignin.signOut();
    } catch {
      // Ignore if the user signed in via Email Magic Link instead of Google.
    }
    const ready = await ensureAuthReady();
    if (ready.ok) {
      await signOut(ready.value);
    }
    return ok(undefined);
  } catch (error) {
    const mapped = mapFirebaseAuthError(error);
    return authErr(mapped.code, mapped.message, error);
  }
}
