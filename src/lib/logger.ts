export type LogScope =
  | 'app'
  | 'auth'
  | 'onboarding'
  | 'navigation'
  | 'sync'
  | 'db'
  | 'transactions'
  | 'budgets'
  | 'loans'
  | 'home'
  | 'activity'
  | 'ui';

export type LogKind = 'action' | 'feedback' | 'state' | 'debug' | 'warn' | 'error';

export type FeedbackLevel = 'info' | 'warn' | 'error';

export interface LogMetadata {
  readonly level?: FeedbackLevel;
  readonly [key: string]: unknown;
}

export interface ScopedLogger {
  readonly scope: LogScope;
  readonly action: (message: string, meta?: LogMetadata) => void;
  readonly feedback: (message: string, meta?: LogMetadata) => void;
  readonly state: (message: string, meta?: LogMetadata) => void;
  readonly debug: (message: string, meta?: LogMetadata) => void;
  readonly warn: (message: string, meta?: LogMetadata) => void;
  readonly error: (message: string, error?: unknown, meta?: LogMetadata) => void;
}

const REDACTED = '[REDACTED]';
const CIRCULAR = '[Circular]';
const MAX_DEPTH_MARKER = '[MaxDepth]';
const MAX_SERIALIZE_DEPTH = 4;

const SENSITIVE_KEY_PATTERN =
  /email|token|idtoken|oobcode|invitecode|password|secret|authorization|note|merchant|amountcents|amount_cents/i;

const URL_PATTERN = /(https?:\/\/|hearth:\/\/|exp\+hearth:\/\/)[^\s"'`<>]+/gi;

function isDevEnvironment(): boolean {
  if (typeof __DEV__ === 'boolean') {
    return __DEV__;
  }
  return process.env.NODE_ENV !== 'production';
}

function redactSingleUrl(rawUrl: string): string {
  const queryIndex = rawUrl.indexOf('?');
  if (queryIndex === -1) {
    return rawUrl;
  }

  const base = rawUrl.slice(0, queryIndex);
  const afterQuery = rawUrl.slice(queryIndex + 1);
  const hashIndex = afterQuery.indexOf('#');
  const query = hashIndex === -1 ? afterQuery : afterQuery.slice(0, hashIndex);
  const fragment = hashIndex === -1 ? '' : afterQuery.slice(hashIndex);

  if (!query) {
    return `${base}?${fragment}`;
  }

  const maskedParams = query
    .split('&')
    .map((part) => {
      if (!part) {
        return part;
      }
      const eqIndex = part.indexOf('=');
      if (eqIndex === -1) {
        return `${part}=${REDACTED}`;
      }
      const key = part.slice(0, eqIndex);
      return `${key}=${REDACTED}`;
    })
    .join('&');

  return `${base}?${maskedParams}${fragment}`;
}

function redactUrlsInString(input: string): string {
  return input.replace(URL_PATTERN, (match) => redactSingleUrl(match));
}

function extractErrorDetails(
  error: Error,
  isDev: boolean,
  visited: WeakSet<object>,
  depth: number,
): Record<string, unknown> {
  if (visited.has(error)) {
    return { error: CIRCULAR };
  }
  visited.add(error);

  try {
    const record: Record<string, unknown> = {
      name: error.name || 'Error',
      message: isDev ? error.message : redactUrlsInString(error.message),
    };

    const errorRecord = error as unknown as Record<string, unknown>;
    if ('code' in errorRecord && errorRecord.code !== undefined) {
      record.code = sanitizeValue(errorRecord.code, isDev, visited, depth + 1);
    }

    if (isDev && typeof error.stack === 'string') {
      record.stack = error.stack;
    }

    if ('cause' in errorRecord && errorRecord.cause !== undefined) {
      record.cause = sanitizeValue(errorRecord.cause, isDev, visited, depth + 1);
    }

    return record;
  } finally {
    visited.delete(error);
  }
}

function sanitizeValue(
  value: unknown,
  isDev: boolean,
  visited: WeakSet<object>,
  depth: number,
): unknown {
  if (value === null || value === undefined) {
    return value;
  }

  if (typeof value === 'string') {
    return isDev ? value : redactUrlsInString(value);
  }

  if (typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }

  if (typeof value === 'bigint') {
    return value.toString();
  }

  if (typeof value === 'symbol') {
    return value.toString();
  }

  if (typeof value === 'function') {
    return '[Function]';
  }

  if (depth > MAX_SERIALIZE_DEPTH) {
    return MAX_DEPTH_MARKER;
  }

  if (value instanceof Error) {
    return extractErrorDetails(value, isDev, visited, depth);
  }

  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? 'Invalid Date' : value.toISOString();
  }

  if (typeof value === 'object') {
    if (visited.has(value)) {
      return CIRCULAR;
    }
    visited.add(value);

    try {
      if (Array.isArray(value)) {
        return value.map((item) => sanitizeValue(item, isDev, visited, depth + 1));
      }

      const output: Record<string, unknown> = {};
      for (const [key, entryValue] of Object.entries(value)) {
        if (entryValue === undefined) {
          continue;
        }
        if (!isDev && SENSITIVE_KEY_PATTERN.test(key)) {
          output[key] = REDACTED;
          continue;
        }
        output[key] = sanitizeValue(entryValue, isDev, visited, depth + 1);
      }
      return output;
    } finally {
      visited.delete(value);
    }
  }

  return String(value);
}

function buildPayload(
  meta: LogMetadata | undefined,
  error: unknown,
  isDev: boolean,
): Record<string, unknown> | undefined {
  const visited = new WeakSet<object>();
  let result: Record<string, unknown> | undefined;

  if (meta !== undefined) {
    const sanitizedMeta = sanitizeValue(meta, isDev, visited, 0);
    if (sanitizedMeta && typeof sanitizedMeta === 'object' && !Array.isArray(sanitizedMeta)) {
      result = sanitizedMeta as Record<string, unknown>;
    } else if (sanitizedMeta !== undefined) {
      result = { value: sanitizedMeta };
    }
  }

  if (error !== undefined) {
    const sanitizedError = sanitizeValue(error, isDev, visited, 0);
    result = {
      ...(result ?? {}),
      error: sanitizedError,
    };
  }

  if (result && Object.keys(result).length === 0) {
    return undefined;
  }

  return result;
}

type ConsoleMethod = 'info' | 'debug' | 'warn' | 'error';

function emitLog(
  method: ConsoleMethod,
  scope: LogScope,
  kind: LogKind,
  message: string,
  meta?: LogMetadata,
  error?: unknown,
): void {
  try {
    const isDev = isDevEnvironment();
    const isReleaseOnlyAllowed = kind === 'warn' || kind === 'error';
    if (!isDev && !isReleaseOnlyAllowed) {
      return;
    }

    const safeMessage = isDev ? message : redactUrlsInString(message);
    const prefix = `[Hearth][${scope}][${kind}] ${safeMessage}`;
    const payload = buildPayload(meta, error, isDev);

    if (payload !== undefined) {
      console[method](prefix, payload);
    } else {
      console[method](prefix);
    }
  } catch {
    // Logging must never throw or disrupt a user flow.
  }
}

/**
 * Creates a scoped Hearth logger that prefixes lines as `[Hearth][<scope>][<kind>]`,
 * suppresses non-essential logs in release builds, and masks sensitive PII and URLs.
 */
export function createLogger(scope: LogScope): ScopedLogger {
  return {
    scope,
    action(message, meta) {
      emitLog('info', scope, 'action', message, meta);
    },
    feedback(message, meta) {
      const method: ConsoleMethod =
        meta?.level === 'warn' || meta?.level === 'error' ? 'warn' : 'info';
      emitLog(method, scope, 'feedback', message, meta);
    },
    state(message, meta) {
      emitLog('info', scope, 'state', message, meta);
    },
    debug(message, meta) {
      emitLog('debug', scope, 'debug', message, meta);
    },
    warn(message, meta) {
      emitLog('warn', scope, 'warn', message, meta);
    },
    error(message, error, meta) {
      emitLog('error', scope, 'error', message, meta, error);
    },
  };
}
