import { useFocusEffect } from 'expo-router';
import { useCallback } from 'react';

import { createLogger, type LogMetadata } from '@/lib/logger';

const log = createLogger('ui');

interface InteractionEntry {
  readonly startedAtMs: number;
  readonly meta?: LogMetadata;
}

const activeInteractions = new Map<string, InteractionEntry>();

function nowMs(): number {
  if (typeof globalThis.performance?.now === 'function') {
    return globalThis.performance.now();
  }
  return Date.now();
}

function roundMs(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * Records the start timestamp of a user interaction (e.g. tapping `+` or a tab).
 */
export function markInteractionStart(key: string, meta?: LogMetadata): void {
  activeInteractions.set(key, {
    startedAtMs: nowMs(),
    meta,
  });
}

/**
 * Logs elapsed milliseconds since `markInteractionStart(key)` for a named stage.
 */
export function markInteractionStage(
  key: string,
  stage: string,
  meta?: LogMetadata,
): number | null {
  const entry = activeInteractions.get(key);
  if (!entry) {
    return null;
  }

  const elapsedMs = roundMs(Math.max(0, nowMs() - entry.startedAtMs));
  log.debug('Interaction timing', {
    interaction: key,
    stage,
    elapsedMs,
    ...entry.meta,
    ...meta,
  });
  return elapsedMs;
}

/**
 * Clears an active interaction timing mark once the transition is complete.
 */
export function clearInteractionMark(key: string): void {
  activeInteractions.delete(key);
}

/**
 * Tracks time from a tab press in `HearthTabBar` until the target screen focuses and paints.
 */
export function useTrackTabFocusPerf(tabName: string): void {
  useFocusEffect(
    useCallback(() => {
      const key = `tab:${tabName}`;
      markInteractionStage(key, 'screen_focused');
      const rafId = requestAnimationFrame(() => {
        markInteractionStage(key, 'screen_painted');
        clearInteractionMark(key);
      });
      return () => {
        cancelAnimationFrame(rafId);
      };
    }, [tabName]),
  );
}
