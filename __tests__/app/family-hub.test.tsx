import { render, screen } from '@testing-library/react-native';
import * as Updates from 'expo-updates';

const mockBack = jest.fn();
const mockPush = jest.fn();
const mockCopyInvite = jest.fn();
const mockOpenSettings = jest.fn();

const readyState = {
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
      billDueAlertsEnabled: false,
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
    members: [
      {
        memberId: 'm1',
        displayName: 'Alex',
        avatarColor: '#34A853',
        isActiveMember: true,
        earnedCents: 250_000,
        spentCents: 40_000,
        role: 'admin',
        isCurrentMember: true,
      },
      {
        memberId: 'm2',
        displayName: 'Sam',
        avatarColor: '#3B82F6',
        isActiveMember: false,
        earnedCents: 0,
        spentCents: 10_000,
        role: null,
        isCurrentMember: false,
      },
    ],
  },
  error: null,
  retry: jest.fn(),
  copyInvite: mockCopyInvite,
  shareInvite: jest.fn(),
  openSettings: mockOpenSettings,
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
  retrySync: jest.fn(),
  isRetryingSync: false,
  signOut: jest.fn(),
  isSigningOut: false,
};

let mockFamilyHubState: Record<string, unknown> = readyState;

jest.mock('expo-router', () => ({
  useRouter: () => ({ back: mockBack, push: mockPush }),
}));

jest.mock('../../src/features/family-hub/use-family-hub', () => ({
  useFamilyHub: () => mockFamilyHubState,
}));

jest.mock('../../src/features/sync/store', () => ({
  useSyncStore: (selector: (state: Record<string, unknown>) => unknown) =>
    selector({
      syncStatus: 'idle',
      pendingCount: 0,
      failedCount: 0,
      lastSyncedAtMs: null,
      lastError: null,
    }),
}));

import FamilyHubModal from '../../src/app/family-hub';

describe('FamilyHubModal', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockFamilyHubState = readyState;
  });

  it('renders current and former member period totals plus admin actions', async () => {
    await render(<FamilyHubModal />);

    expect(screen.getByText('Family Hub')).toBeOnTheScreen();
    expect(screen.getByText('December')).toBeOnTheScreen();
    expect(screen.getByText('Earned $2,500.00')).toBeOnTheScreen();
    expect(screen.getByText('Spent $400.00')).toBeOnTheScreen();
    expect(screen.getByText('Former member')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Copy code' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Edit household settings' })).toBeOnTheScreen();
  });

  it('hides admin actions from an active member', async () => {
    mockFamilyHubState = {
      ...readyState,
      snapshot: {
        ...readyState.snapshot,
        actor: { ...readyState.snapshot.actor, role: 'member' },
      },
    };

    await render(<FamilyHubModal />);

    expect(screen.queryByRole('button', { name: 'Copy code' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Edit household settings' })).toBeNull();
    expect(screen.getByRole('switch', { name: '80% envelope alerts' })).toBeOnTheScreen();
  });

  it('renders an explicit loading state', async () => {
    mockFamilyHubState = { ...readyState, loadState: 'loading', snapshot: null };
    await render(<FamilyHubModal />);
    expect(screen.getByTestId('family-hub-loading')).toBeOnTheScreen();
  });

  it('renders an actionable error state', async () => {
    mockFamilyHubState = {
      ...readyState,
      loadState: 'error',
      snapshot: null,
      error: { code: 'SQLITE_ERROR', message: 'Storage unavailable' },
    };
    await render(<FamilyHubModal />);
    expect(screen.getByTestId('family-hub-error')).toBeOnTheScreen();
    expect(screen.getByText('Storage unavailable')).toBeOnTheScreen();
  });

  it('renders an explicit empty household state', async () => {
    mockFamilyHubState = { ...readyState, loadState: 'empty', snapshot: null };
    await render(<FamilyHubModal />);
    expect(screen.getByTestId('family-hub-empty')).toBeOnTheScreen();
  });

  it('renders embedded version footer and hides channel badge when channel is null', async () => {
    const mutableUpdates = Updates as unknown as {
      updateId: string | null;
      channel: string | null;
      isEmbeddedLaunch: boolean;
    };
    mutableUpdates.updateId = null;
    mutableUpdates.channel = null;
    mutableUpdates.isEmbeddedLaunch = true;

    await render(<FamilyHubModal />);

    expect(screen.getByTestId('family-hub-version-footer')).toBeOnTheScreen();
    expect(screen.getByText('Version 1.0.0 · embedded')).toBeOnTheScreen();
    expect(screen.queryByText('preview')).toBeNull();
  });

  it('renders shortened update ID and channel badge when an OTA update is active', async () => {
    const mutableUpdates = Updates as unknown as {
      updateId: string | null;
      channel: string | null;
      isEmbeddedLaunch: boolean;
    };
    mutableUpdates.updateId = 'abcd1234efgh5678';
    mutableUpdates.channel = 'preview';
    mutableUpdates.isEmbeddedLaunch = false;

    try {
      await render(<FamilyHubModal />);

      expect(screen.getByTestId('family-hub-version-footer')).toBeOnTheScreen();
      expect(screen.getByText('Version 1.0.0 · abcd1234')).toBeOnTheScreen();
      expect(screen.getByText('preview')).toBeOnTheScreen();
    } finally {
      mutableUpdates.updateId = null;
      mutableUpdates.channel = null;
      mutableUpdates.isEmbeddedLaunch = true;
    }
  });
});
