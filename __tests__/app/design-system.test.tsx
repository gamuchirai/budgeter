/// <reference types="jest" />
import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';

const mockRedirect = jest.fn((_props: { href: string }) => null);

jest.mock('expo-router', () => ({
  Redirect: (props: { href: string }) => mockRedirect(props),
  Link: ({ children }: { children?: ReactNode }) => <>{children}</>,
  useRouter: () => ({ push: jest.fn(), back: jest.fn() }),
}));

jest.mock('expo-status-bar', () => ({
  StatusBar: () => null,
}));

jest.mock('../../src/db/client', () => ({
  db: {
    select: () => ({
      from: () => ({
        where: () => ({
          orderBy: () => ({
            limit: () => ({
              get: () => ({
                id: 'h1',
                name: 'Miller Family',
                baseCurrency: 'USD',
                budgetResetDay: 1,
                inviteCode: 'ABCD23',
              }),
            }),
            all: () => [],
          }),
        }),
      }),
    }),
  },
}));

let mockSyncStatus = 'idle';
const mockPullAndFlush = jest.fn(async (_householdId: string, _uid: string) => ({
  ok: true as const,
  value: undefined,
}));
const mockRetrySync = jest.fn(async () => undefined);

jest.mock('../../src/features/family-hub/use-family-hub', () => ({
  useFamilyHub: () => ({
    loadState: 'ready',
    snapshot: {
      household: {
        id: 'h1',
        name: 'Miller Family',
        baseCurrency: 'USD',
        budgetResetDay: 1,
        createdAtMs: 1,
        updatedAtMs: 1,
        deletedAtMs: null,
      },
      actor: {
        id: 'm1',
        householdId: 'h1',
        userId: 'u1',
        displayName: 'Alex',
        avatarColor: '#34A853',
        role: 'admin',
        alert80PctEnabled: true,
        billDueAlertsEnabled: true,
        createdAtMs: 1,
        updatedAtMs: 1,
        deletedAtMs: null,
      },
      period: {
        label: 'December',
        rangeLabel: 'Dec 1 to Dec 31',
        startMs: 1,
        endMs: 2,
      },
      members: [],
    },
    error: null,
    retry: jest.fn(),
    copyInvite: jest.fn(),
    shareInvite: jest.fn(),
    openSettings: jest.fn(),
    closeSettings: jest.fn(),
    saveSettings: jest.fn(),
    settingsVisible: false,
    settingsError: null,
    isCheckingCurrency: false,
    freshPullSucceeded: false,
    hasFinancialHistory: true,
    isSavingSettings: false,
    savePreference: jest.fn(),
    savingPreference: null,
    retrySync: mockRetrySync,
    isRetryingSync: false,
    signOut: jest.fn(),
    isSigningOut: false,
  }),
}));

jest.mock('../../src/features/sync/store', () => ({
  useSyncStore: (selector: (s: Record<string, unknown>) => unknown) =>
    selector({
      syncStatus: mockSyncStatus,
      pendingCount: 0,
      failedCount: 0,
      lastSyncedAtMs: null,
      lastError: null,
    }),
}));

jest.mock('../../src/features/sync/engine', () => ({
  syncEngine: {
    pullAndFlush: (householdId: string, uid: string) => mockPullAndFlush(householdId, uid),
  },
}));

jest.mock('../../src/features/auth/store', () => ({
  useAuthStore: (selector: (s: Record<string, unknown>) => unknown) =>
    selector({
      uid: 'u1',
      wipeAndSignOut: jest.fn(),
    }),
}));

import DesignSystemShowcaseScreen from '../../src/app/design-system';
import FamilyHubModal from '../../src/app/family-hub';

describe('Design system showcase route gating', () => {
  const globalRecord = globalThis as unknown as { __DEV__: boolean };
  const originalDev = globalRecord.__DEV__;

  afterEach(() => {
    mockSyncStatus = 'idle';
    mockPullAndFlush.mockClear();
    mockRetrySync.mockClear();
    Object.defineProperty(globalThis, '__DEV__', {
      value: originalDev,
      writable: true,
      configurable: true,
    });
  });

  // covers: AC-9
  it('renders swatches, typography, tabular figures, and primitives when __DEV__ is true', async () => {
    Object.defineProperty(globalThis, '__DEV__', {
      value: true,
      writable: true,
      configurable: true,
    });

    await render(<DesignSystemShowcaseScreen />);

    expect(screen.getByText('Hearth Design System')).toBeOnTheScreen();
    expect(screen.getByText('Color Palette')).toBeOnTheScreen();
    expect(screen.getByText('Typography Scale & Tabular Figures')).toBeOnTheScreen();
    expect(screen.getByText('Safe to Spend')).toBeOnTheScreen();
    expect(screen.getByText('Save Expense')).toBeOnTheScreen();
    expect(mockRedirect).not.toHaveBeenCalled();

    await render(<FamilyHubModal />);
    expect(screen.getByText('UI Showcase')).toBeOnTheScreen();
  });

  // covers: AC-9
  it('redirects to root and hides showcase trigger when __DEV__ is false', async () => {
    Object.defineProperty(globalThis, '__DEV__', {
      value: false,
      writable: true,
      configurable: true,
    });

    await render(<DesignSystemShowcaseScreen />);

    expect(mockRedirect).toHaveBeenCalledWith({ href: '/' });
    expect(screen.queryByText('Hearth Design System')).toBeNull();

    await render(<FamilyHubModal />);
    expect(screen.queryByText('UI Showcase')).toBeNull();
  });

  it('hides Retry Sync in FamilyHubModal when sync is idle with no pending or failed items', async () => {
    mockSyncStatus = 'idle';
    await render(<FamilyHubModal />);

    expect(screen.queryByRole('button', { name: 'Retry Sync' })).toBeNull();
  });

  it('shows and triggers Retry Sync in FamilyHubModal when sync is paused', async () => {
    mockSyncStatus = 'paused_auth';
    await render(<FamilyHubModal />);

    const retryBtn = screen.getByRole('button', { name: 'Retry Sync' });
    expect(retryBtn).toBeOnTheScreen();
    await fireEvent.press(retryBtn);
    expect(mockRetrySync).toHaveBeenCalledTimes(1);
  });
});
