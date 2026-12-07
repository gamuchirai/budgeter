import { create } from 'zustand';

export type QuickAddStubContext = 'default' | 'loan_banner';
export type QuickAddMode = 'expense' | 'income';

const MIN_PERIOD_OFFSET = -12;
const MAX_PERIOD_OFFSET = 0;

function clampPeriodOffset(offset: number): number {
  if (!Number.isFinite(offset)) return 0;
  const truncated = Math.trunc(offset);
  return Math.max(MIN_PERIOD_OFFSET, Math.min(MAX_PERIOD_OFFSET, truncated));
}

interface AppUiState {
  isQuickAddOpen: boolean;
  quickAddStubContext: QuickAddStubContext;
  quickAddMode: QuickAddMode;
  quickAddEditingTransactionId: string | null;
  activeDetailTransactionId: string | null;
  toastMessage: string | null;
  selectedPeriodOffset: number;
  dataRevision: number;
  setQuickAddOpen: (open: boolean) => void;
  openQuickAdd: (context?: QuickAddStubContext) => void;
  openQuickAddCreate: (mode?: QuickAddMode) => void;
  openQuickAddEdit: (transactionId: string) => void;
  closeQuickAdd: () => void;
  openTransactionDetail: (transactionId: string) => void;
  closeTransactionDetail: () => void;
  showToast: (message: string) => void;
  clearToast: () => void;
  setSelectedPeriodOffset: (offset: number) => void;
  bumpDataRevision: () => void;
  resetSessionUi: () => void;
}

export const useAppStore = create<AppUiState>((set) => ({
  isQuickAddOpen: false,
  quickAddStubContext: 'default',
  quickAddMode: 'expense',
  quickAddEditingTransactionId: null,
  activeDetailTransactionId: null,
  toastMessage: null,
  selectedPeriodOffset: 0,
  dataRevision: 0,
  setQuickAddOpen: (open) =>
    set((state) => ({
      isQuickAddOpen: open,
      quickAddStubContext: open ? state.quickAddStubContext : 'default',
      quickAddEditingTransactionId: open ? state.quickAddEditingTransactionId : null,
    })),
  openQuickAdd: (context = 'default') =>
    set({
      isQuickAddOpen: true,
      quickAddStubContext: context,
      quickAddMode: 'expense',
      quickAddEditingTransactionId: null,
    }),
  openQuickAddCreate: (mode = 'expense') =>
    set({
      isQuickAddOpen: true,
      quickAddStubContext: 'default',
      quickAddMode: mode,
      quickAddEditingTransactionId: null,
    }),
  openQuickAddEdit: (transactionId) =>
    set({
      isQuickAddOpen: true,
      quickAddStubContext: 'default',
      quickAddEditingTransactionId: transactionId,
    }),
  closeQuickAdd: () =>
    set({
      isQuickAddOpen: false,
      quickAddStubContext: 'default',
      quickAddEditingTransactionId: null,
    }),
  openTransactionDetail: (transactionId) =>
    set({
      activeDetailTransactionId: transactionId,
    }),
  closeTransactionDetail: () =>
    set({
      activeDetailTransactionId: null,
    }),
  showToast: (message) =>
    set({
      toastMessage: message,
    }),
  clearToast: () =>
    set({
      toastMessage: null,
    }),
  setSelectedPeriodOffset: (offset) =>
    set({ selectedPeriodOffset: clampPeriodOffset(offset) }),
  bumpDataRevision: () => set((state) => ({ dataRevision: state.dataRevision + 1 })),
  resetSessionUi: () =>
    set({
      isQuickAddOpen: false,
      quickAddStubContext: 'default',
      quickAddMode: 'expense',
      quickAddEditingTransactionId: null,
      activeDetailTransactionId: null,
      toastMessage: null,
      selectedPeriodOffset: 0,
    }),
}));
