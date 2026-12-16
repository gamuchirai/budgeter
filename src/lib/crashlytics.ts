import { Platform } from 'react-native';

const MAX_CRASHLYTICS_LOG_LENGTH = 1024;
const TRUNCATED_SUFFIX = '...[truncated]';

export interface SanitizedCrashlyticsReport {
  readonly scope: string;
  readonly message: string;
  readonly payload?: Record<string, unknown>;
}

interface CrashlyticsModularModule {
  readonly getCrashlytics?: () => unknown;
  readonly log?: (instance: unknown, message: string) => void;
  readonly recordError?: (instance: unknown, error: Error, jsErrorName?: string) => void;
}

function truncateCrashlyticsLog(text: string): string {
  if (text.length <= MAX_CRASHLYTICS_LOG_LENGTH) {
    return text;
  }
  const sliceLength = Math.max(0, MAX_CRASHLYTICS_LOG_LENGTH - TRUNCATED_SUFFIX.length);
  return `${text.slice(0, sliceLength)}${TRUNCATED_SUFFIX}`;
}

function buildSanitizedError(
  fallbackMessage: string,
  payload?: Record<string, unknown>,
): { readonly error: Error; readonly jsErrorName: string } {
  const errorEntry = payload?.error;
  if (errorEntry && typeof errorEntry === 'object' && !Array.isArray(errorEntry)) {
    const record = errorEntry as Record<string, unknown>;
    const message =
      typeof record.message === 'string' && record.message.trim()
        ? record.message
        : fallbackMessage;
    const errorName =
      typeof record.name === 'string' && record.name.trim() ? record.name : 'Error';

    const sanitizedError = new Error(message);
    sanitizedError.name = errorName;
    if ('code' in record && record.code !== undefined) {
      (sanitizedError as Error & { code?: unknown }).code = record.code;
    }
    return { error: sanitizedError, jsErrorName: errorName };
  }

  const sanitizedError = new Error(fallbackMessage);
  sanitizedError.name = 'Error';
  return { error: sanitizedError, jsErrorName: 'Error' };
}

/**
 * Forwards a pre-sanitized release error to Firebase Crashlytics using modular v27 calls.
 * Never throws and no-ops safely on web, uninitialized native modules, or test environments.
 */
export function reportSanitizedErrorToCrashlytics(report: SanitizedCrashlyticsReport): void {
  if (Platform.OS === 'web') {
    return;
  }

  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const crashlyticsModule = require('@react-native-firebase/crashlytics') as CrashlyticsModularModule;
    if (
      typeof crashlyticsModule.getCrashlytics !== 'function' ||
      typeof crashlyticsModule.log !== 'function' ||
      typeof crashlyticsModule.recordError !== 'function'
    ) {
      return;
    }

    const instance = crashlyticsModule.getCrashlytics();
    if (!instance) {
      return;
    }

    const rawLogLine = report.payload
      ? `[${report.scope}][error] ${report.message} ${JSON.stringify(report.payload)}`
      : `[${report.scope}][error] ${report.message}`;

    crashlyticsModule.log(instance, truncateCrashlyticsLog(rawLogLine));

    const { error, jsErrorName } = buildSanitizedError(report.message, report.payload);
    crashlyticsModule.recordError(instance, error, jsErrorName);
  } catch {
    // Crashlytics forwarding must never throw or disrupt app execution.
  }
}
