/// <reference types="jest" />
import { act, renderHook } from '@testing-library/react-native';

const mockBumpDataRevision = jest.fn();
const mockShowToast = jest.fn();
const mockSetSelectedPeriodOffset = jest.fn();
const mockFlushOutbox = jest.fn(async () => undefined);
const mockPullAndFlush = jest.fn(async () => undefined);

let mockAuthStatus: 'loading' | 'ready' = 'ready';

const mockResolveActiveHouseholdContext = jest.fn();
const mockGetEnvelopeSnapshot = jest.fn();
const mockGetEnvelopeAlertBanner = jest.fn();
const mockGetCategoryPeriodTransactions = jest.fn();
const mockCreateCategory = jest.fn();
const mockUpdateCategory = jest.fn();
const mockDismissBudgetAlertBanner = jest.fn();
const mockSoftDeleteEnvelopeTransfer = jest.fn();

jest.mock('expo-router', () => ({
  useFocusEffect: jest.fn(),
}));

jest.mock('@react-native-firebase/app', () => ({
  getApp: jest.fn(() => ({})),
}));

jest.mock('@react-native-firebase/auth', () => ({
  getAuth: jest.fn(() => ({ currentUser: { uid: 'uid-1' } })),
}));

jest.mock('@/db/client', () => ({
  db: {
    select: jest.fn(() => ({
      from: jest.fn(() => ({
        where: jest.fn(() => ({
          get: jest.fn(() => null),
        })),
      })),
    })),
  },
}));

jest.mock('@/features/auth/store', () => ({
  useAuthStore: (selector: (s: { status: string }) => unknown) =>
    selector({ status: mockAuthStatus }),
}));

jest.mock('@/store/app-store', () => ({
  queryAtRevision: (_key: string, fn: () => unknown) => fn(),
  useAppStore: (selector: (s: Record<string, unknown>) => unknown) =>
    selector({
      selectedPeriodOffset: 0,
      setSelectedPeriodOffset: mockSetSelectedPeriodOffset,
      dataRevision: 1,
      bumpDataRevision: mockBumpDataRevision,
      showToast: mockShowToast,
    }),
}));

jest.mock('@/features/sync/engine', () => ({
  syncEngine: {
    flushOutbox: (...args: unknown[]) => mockFlushOutbox(...(args as [])),
    pullAndFlush: (...args: unknown[]) => mockPullAndFlush(...(args as [])),
  },
}));

jest.mock('@/features/transactions/context', () => ({
  resolveActiveHouseholdContext: () => mockResolveActiveHouseholdContext(),
}));

jest.mock('@/features/envelopes/queries', () => ({
  getEnvelopeSnapshot: (input: unknown) => mockGetEnvelopeSnapshot(input),
  getEnvelopeAlertBanner: (input: unknown) => mockGetEnvelopeAlertBanner(input),
}));

jest.mock('@/features/budgets/queries', () => ({
  getCategoryPeriodTransactions: (input: unknown) => mockGetCategoryPeriodTransactions(input),
}));

jest.mock('@/features/categories/repository', () => ({
  createCategory: (input: unknown) => mockCreateCategory(input),
  updateCategory: (input: unknown) => mockUpdateCategory(input),
}));

jest.mock('@/features/budgets/alerts', () => ({
  dismissBudgetAlertBanner: (input: unknown) => mockDismissBudgetAlertBanner(input),
}));

jest.mock('@/features/envelopes/repository', () => ({
  softDeleteEnvelopeTransfer: (input: unknown) => mockSoftDeleteEnvelopeTransfer(input),
}));

import { useBudgetsDashboard } from '@/features/budgets/use-budgets-dashboard';

const loanCategory = {
  id: 'cat-loan',
  householdId: 'hh-1',
  name: 'Loan Payments',
  kind: 'expense' as const,
  icon: '💳',
  colorToken: '#3B28CC',
  isDefault: false,
  isLoanEnvelope: true,
  sortOrder: 1,
  createdAtMs: 1000,
  updatedAtMs: 1000,
  deletedAtMs: null,
};

const baseSnapshot = {
  household: {
    id: 'hh-1',
    name: 'Family',
    baseCurrency: 'USD',
    budgetResetDay: 1,
    inviteCode: 'ABC123',
    inviteCodeUpdatedAtMs: 1000,
    envelopeModeEnabledAtMs: 1000,
    loanEnvelopeCategoryId: 'cat-loan',
    createdAtMs: 1000,
    updatedAtMs: 1000,
    deletedAtMs: null,
  },
  periods: [],
  selectedPeriod: {
    offset: 0,
    monthKey: '2026-12',
    startMs: 1000,
    endMs: 2000,
    startDate: { year: 2026, month: 12, day: 1 },
    endDateInclusive: { year: 2026, month: 12, day: 31 },
    label: 'December 2026',
    rangeLabel: 'Dec 1 to Dec 31',
  },
  selectedOffset: 0,
  cycleDaysRemaining: 13,
  envelopeModeEnabledAtMs: 1000,
  activeLoanEnvelopeCategoryId: 'cat-loan',
  readyToAssignCents: 25_000,
  leftInEnvelopesCents: 15_000,
  totalCashRemainingCents: 40_000,
  periodIncomeCents: 50_000,
  periodSpentCents: 10_000,
  unassignedSpentCents: 0,
  envelopes: [
    {
      category: loanCategory,
      splitBasisPoints: 2000,
      carriedOverCents: 0,
      fundedCents: 20_000,
      transfersInCents: 0,
      transfersOutCents: 0,
      transfersNetCents: 0,
      spentCents: 5_000,
      availableCents: 15_000,
      needsCover: false,
      isLoanEnvelope: true,
    },
  ],
  recentTransfers: [],
};

describe('useBudgetsDashboard', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAuthStatus = 'ready';
    mockResolveActiveHouseholdContext.mockReturnValue({
      ok: true,
      value: {
        household: baseSnapshot.household,
        actorMember: { id: 'mem-1', role: 'admin' },
      },
    });
    mockGetEnvelopeSnapshot.mockReturnValue({ ok: true, value: baseSnapshot });
    mockGetEnvelopeAlertBanner.mockReturnValue({ tier: 'warning', affectedCount: 1 });
    mockGetCategoryPeriodTransactions.mockReturnValue({ ok: true, value: [] });
    mockCreateCategory.mockReturnValue({ ok: true, value: { id: 'cat-new' } });
    mockUpdateCategory.mockReturnValue({ ok: true, value: loanCategory });
    mockDismissBudgetAlertBanner.mockReturnValue({ ok: true, value: undefined });
    mockSoftDeleteEnvelopeTransfer.mockReturnValue({ ok: true, value: undefined });
  });

  it('returns loading state before auth is ready', async () => {
    mockAuthStatus = 'loading';
    const { result } = await renderHook(() => useBudgetsDashboard());
    expect(result.current.loadState).toBe('loading');
    expect(result.current.envelopeSnapshot).toBeNull();
  });

  it('opens loan envelope detail with includeLoanPayments enabled (AC-4)', async () => {
    const { result } = await renderHook(() => useBudgetsDashboard());

    expect(result.current.loadState).toBe('ready');
    expect(result.current.alertBanner).toEqual({ tier: 'warning', affectedCount: 1 });

    await act(async () => {
      result.current.openDetail('cat-loan');
    });

    expect(result.current.detailEnvelope?.category.id).toBe('cat-loan');
    expect(mockGetCategoryPeriodTransactions).toHaveBeenCalledWith({
      householdId: 'hh-1',
      categoryId: 'cat-loan',
      startMs: 1000,
      endMs: 2000,
      limit: 100,
      includeLoanPayments: true,
    });
  });

  it('creates and edits an envelope category and handles validation errors (AC-2)', async () => {
    const { result } = await renderHook(() => useBudgetsDashboard());

    await act(async () => {
      result.current.openCategoryForm();
    });

    mockCreateCategory.mockReturnValueOnce({
      ok: false,
      error: { code: 'VALIDATION_ERROR', message: 'Category name already exists' },
    });

    let saved = true;
    await act(async () => {
      saved = result.current.saveCategory({
        name: 'Groceries',
        icon: '🛒',
        colorToken: '#3B28CC',
      });
    });

    expect(saved).toBe(false);
    expect(result.current.categoryFormError).toBe('Category name already exists');
    expect(result.current.modalState.type).toBe('category_form');

    await act(async () => {
      saved = result.current.saveCategory({
        name: 'Dining',
        icon: '🍽️',
        colorToken: '#3B28CC',
      });
    });

    expect(saved).toBe(true);
    expect(result.current.modalState.type).toBe('closed');
    expect(mockBumpDataRevision).toHaveBeenCalledTimes(1);
    expect(mockShowToast).toHaveBeenCalledWith('Envelope added');

    await act(async () => {
      result.current.openEditCategoryForm(loanCategory);
    });
    await act(async () => {
      saved = result.current.saveCategory({
        name: 'Auto Loan',
        icon: '🚗',
        colorToken: '#3B28CC',
      });
    });

    expect(saved).toBe(true);
    expect(mockUpdateCategory).toHaveBeenCalledWith({
      householdId: 'hh-1',
      categoryId: 'cat-loan',
      name: 'Auto Loan',
      icon: '🚗',
      colorToken: '#3B28CC',
    });
    expect(mockShowToast).toHaveBeenCalledWith('Envelope updated');
  });

  it('dismisses alert banner and soft deletes transfers (AC-3, AC-4)', async () => {
    const { result } = await renderHook(() => useBudgetsDashboard());

    await act(async () => {
      result.current.dismissAlertBanner();
    });

    expect(mockDismissBudgetAlertBanner).toHaveBeenCalledWith({
      householdId: 'hh-1',
      monthKey: '2026-12',
      tier: 'warning',
    });
    expect(mockBumpDataRevision).toHaveBeenCalledTimes(1);

    await act(async () => {
      result.current.softDeleteTransfer('tr-1');
    });

    expect(mockSoftDeleteEnvelopeTransfer).toHaveBeenCalledWith({
      householdId: 'hh-1',
      actorMemberId: 'mem-1',
      transferId: 'tr-1',
    });
    expect(mockBumpDataRevision).toHaveBeenCalledTimes(2);
    expect(mockFlushOutbox).toHaveBeenCalledWith('hh-1');
    expect(mockShowToast).toHaveBeenCalledWith('Transfer deleted');
  });
});
