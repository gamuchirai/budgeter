/// <reference types="jest" />
import { render, screen } from '@testing-library/react-native';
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

jest.mock('../../src/features/sync/store', () => ({
  useSyncStore: (selector: (s: Record<string, unknown>) => unknown) =>
    selector({
      syncStatus: 'idle',
      pendingCount: 0,
      failedCount: 0,
      lastSyncedAtMs: null,
      lastError: null,
    }),
}));

jest.mock('../../src/features/auth/store', () => ({
  useAuthStore: (selector: (s: Record<string, unknown>) => unknown) =>
    selector({
      wipeAndSignOut: jest.fn(),
    }),
}));

import DesignSystemShowcaseScreen from '../../src/app/design-system';
import FamilyHubModal from '../../src/app/family-hub';

describe('Design system showcase route gating', () => {
  const globalRecord = globalThis as unknown as { __DEV__: boolean };
  const originalDev = globalRecord.__DEV__;

  afterEach(() => {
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
});
