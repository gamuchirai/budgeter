import { act, renderHook } from '@testing-library/react-native';
import { Share } from 'react-native';

const mockSetStringAsync = jest.fn(async (_value: string) => undefined);
const mockPullAndFlush = jest.fn(
  async (
    _householdId: string,
    _uid: string,
  ): Promise<
    | { readonly ok: true; readonly value: undefined }
    | {
        readonly ok: false;
        readonly error: { readonly code: string; readonly message: string };
      }
  > => ({ ok: true as const, value: undefined }),
);
const mockFlushOutbox = jest.fn(async (_householdId: string) => ({
  ok: true as const,
  value: undefined,
}));
const mockShowToast = jest.fn();
const mockBumpDataRevision = jest.fn();
const mockGetHouseholdFinancialHistory = jest.fn((_householdId: string) => ({
  ok: true as const,
  value: { hasFinancialHistory: false },
}));
const mockUpdateHouseholdSettings = jest.fn((_input: unknown) => ({
  ok: true as const,
  value: {
    id: 'h1',
    name: 'Miller Family',
    baseCurrency: 'EUR',
    budgetResetDay: 15,
  },
}));

jest.mock('expo-router', () => ({
  useFocusEffect: jest.fn(),
}));

jest.mock('expo-clipboard', () => ({
  setStringAsync: (value: string) => mockSetStringAsync(value),
}));

jest.mock('../../../src/features/auth/store', () => ({
  useAuthStore: (selector: (state: Record<string, unknown>) => unknown) =>
    selector({
      status: 'ready',
      uid: 'u1',
      wipeAndSignOut: jest.fn(async () => undefined),
    }),
}));

jest.mock('../../../src/store/app-store', () => ({
  useAppStore: (selector: (state: Record<string, unknown>) => unknown) =>
    selector({
      dataRevision: 0,
      bumpDataRevision: mockBumpDataRevision,
      resetSessionUi: jest.fn(),
      showToast: mockShowToast,
    }),
}));

jest.mock('../../../src/features/sync/engine', () => ({
  syncEngine: {
    pullAndFlush: (householdId: string, uid: string) =>
      mockPullAndFlush(householdId, uid),
    flushOutbox: (householdId: string) => mockFlushOutbox(householdId),
  },
}));

jest.mock('../../../src/features/households/repository', () => ({
  getHouseholdFinancialHistory: (householdId: string) =>
    mockGetHouseholdFinancialHistory(householdId),
  updateHouseholdSettings: (input: unknown) =>
    mockUpdateHouseholdSettings(input),
}));

jest.mock('../../../src/features/members/repository', () => ({
  updateMemberPreferences: jest.fn(() => ({ ok: true, value: {} })),
}));

jest.mock('../../../src/features/family-hub/queries', () => ({
  getFamilyHubSnapshot: jest.fn(() => ({
    ok: true,
    value: {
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
  })),
  getAdminInvite: jest.fn(() => ({
    ok: true,
    value: {
      inviteCode: 'ABC234',
      joinUrl: 'https://hearth.test/join/ABC234',
    },
  })),
}));

import { useFamilyHub } from '../../../src/features/family-hub/use-family-hub';

describe('useFamilyHub actions', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPullAndFlush.mockResolvedValue({ ok: true, value: undefined });
    mockGetHouseholdFinancialHistory.mockReturnValue({
      ok: true,
      value: { hasFinancialHistory: false },
    });
  });

  it('copies only the invite code and shares the canonical invite message', async () => {
    const shareSpy = jest
      .spyOn(Share, 'share')
      .mockResolvedValue({ action: Share.sharedAction, activityType: undefined });
    const { result } = await renderHook(() => useFamilyHub());

    await act(async () => {
      await result.current.copyInvite();
      await result.current.shareInvite();
    });

    expect(mockSetStringAsync).toHaveBeenCalledWith('ABC234');
    expect(shareSpy).toHaveBeenCalledWith({
      message:
        'Join our family on Hearth. Use invite code ABC234 or open https://hearth.test/join/ABC234.',
    });
    expect(mockShowToast).toHaveBeenCalledWith('Invite code copied');
    shareSpy.mockRestore();
  });

  it('silently ignores native share cancellation', async () => {
    const shareSpy = jest
      .spyOn(Share, 'share')
      .mockResolvedValue({ action: Share.dismissedAction, activityType: undefined });
    const { result } = await renderHook(() => useFamilyHub());

    await act(async () => {
      await result.current.shareInvite();
    });

    expect(mockShowToast).not.toHaveBeenCalled();
    shareSpy.mockRestore();
  });

  it('enables currency only after a successful fresh pull and saves changed fields', async () => {
    const { result } = await renderHook(() => useFamilyHub());

    await act(async () => {
      result.current.openSettings();
      await Promise.resolve();
    });

    expect(result.current.freshPullSucceeded).toBe(true);
    expect(result.current.hasFinancialHistory).toBe(false);

    await act(async () => {
      result.current.saveSettings({ baseCurrency: 'EUR', budgetResetDay: 15 });
    });

    expect(mockUpdateHouseholdSettings).toHaveBeenCalledWith({
      householdId: 'h1',
      actorMemberId: 'm1',
      baseCurrency: 'EUR',
      budgetResetDay: 15,
    });
    expect(mockBumpDataRevision).toHaveBeenCalledTimes(1);
    expect(mockFlushOutbox).toHaveBeenCalledWith('h1');
  });

  it('keeps currency editing unavailable after a failed pull', async () => {
    mockPullAndFlush.mockResolvedValueOnce({
      ok: false,
      error: {
        code: 'SQLITE_ERROR',
        message: 'Offline',
      },
    });
    const { result } = await renderHook(() => useFamilyHub());

    await act(async () => {
      result.current.openSettings();
      await Promise.resolve();
    });

    await act(async () => {
      result.current.saveSettings({ baseCurrency: 'EUR', budgetResetDay: 1 });
    });

    expect(result.current.freshPullSucceeded).toBe(false);
    expect(result.current.settingsError).toContain('Sync successfully');
    expect(mockUpdateHouseholdSettings).not.toHaveBeenCalled();
  });
});
