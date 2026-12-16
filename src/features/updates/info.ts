import Constants from 'expo-constants';
import * as Updates from 'expo-updates';

export interface AppUpdateSummary {
  readonly appVersion: string | null;
  readonly runtimeVersion: string | null;
  readonly channel: string | null;
  readonly updateId: string | null;
  readonly isEmbeddedLaunch: boolean;
  readonly displayLabel: string;
}

function normalizeNonEmptyString(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Reads the running app version, EAS update channel, and shortened update ID
 * safely across dev, web, Jest, and release builds.
 */
export function getAppUpdateSummary(): AppUpdateSummary {
  try {
    const runtimeVersion = normalizeNonEmptyString(Updates.runtimeVersion);
    const appVersion =
      normalizeNonEmptyString(Constants.expoConfig?.version) ?? runtimeVersion ?? null;
    const channel = normalizeNonEmptyString(Updates.channel);
    const updateId = normalizeNonEmptyString(Updates.updateId);
    const isEmbeddedLaunch = Boolean(Updates.isEmbeddedLaunch);
    const displayLabel = isEmbeddedLaunch || !updateId ? 'embedded' : updateId.slice(0, 8);

    return {
      appVersion,
      runtimeVersion,
      channel,
      updateId,
      isEmbeddedLaunch,
      displayLabel,
    };
  } catch {
    return {
      appVersion: null,
      runtimeVersion: null,
      channel: null,
      updateId: null,
      isEmbeddedLaunch: true,
      displayLabel: 'embedded',
    };
  }
}
