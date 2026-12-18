import { create } from 'zustand';
import { markInteractionStart } from '@/lib/interaction-perf';
import { createLogger } from '@/lib/logger';

const log = createLogger('ui');

export type QuickAddStubContext = 'default' | 'loan_banner';
export type QuickAddMode = 'expense' | 'income' | 'loan_payment';
export type QuickAddInitialAction = 'scan' | null;

export interface SalarySplitPrompt {
  readonly amountCents: number;
  readonly occurredAtMs: number;
  readonly sourceTitle: string;
}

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
  quickAddLoanId: string | null;
  quickAddEditingTransactionId: string | null;
  quickAddInitialAction: QuickAddInitialAction;
  salarySplitPrompt: SalarySplitPrompt | null;
  activeDetailTransactionId: string | null;
  toastMessage: string | null;
  toastRevision: number;
  selectedPeriodOffset: number;
  dataRevision: number;
  setQuickAddOpen: (open: boolean) => void;
  openQuickAdd: (context?: QuickAddStubContext) => void;
  openQuickAddCreate: (mode?: QuickAddMode) => void;
  openQuickAddScan: () => void;
  openQuickAddLoan: (loanId?: string | null) => void;
  openQuickAddEdit: (transactionId: string) => void;
  closeQuickAdd: () => void;
  openSalarySplit: (prompt: SalarySplitPrompt) => void;
  closeSalarySplit: () => void;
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
  quickAddLoanId: null,
  quickAddEditingTransactionId: null,
  quickAddInitialAction: null,
  salarySplitPrompt: null,
  activeDetailTransactionId: null,
  toastMessage: null,
  toastRevision: 0,
  selectedPeriodOffset: 0,
  dataRevision: 0,
  setQuickAddOpen: (open) =>
    set((state) => ({
      isQuickAddOpen: open,
      quickAddStubContext: open ? state.quickAddStubContext : 'default',
      quickAddLoanId: open ? state.quickAddLoanId : null,
      quickAddEditingTransactionId: open ? state.quickAddEditingTransactionId : null,
      quickAddInitialAction: open ? state.quickAddInitialAction : null,
    })),
  openQuickAdd: (context = 'default') => {
    markInteractionStart('quick_add_open', {
      trigger: context === 'loan_banner' ? 'loan_banner' : 'fab',
    });
    set({
      isQuickAddOpen: true,
      quickAddStubContext: context,
      quickAddMode: context === 'loan_banner' ? 'loan_payment' : 'expense',
      quickAddLoanId: null,
      quickAddEditingTransactionId: null,
      quickAddInitialAction: null,
    });
  },
  openQuickAddCreate: (mode = 'expense') => {
    markInteractionStart('quick_add_open', { trigger: 'create', mode });
    set({
      isQuickAddOpen: true,
      quickAddStubContext: 'default',
      quickAddMode: mode,
      quickAddLoanId: null,
      quickAddEditingTransactionId: null,
      quickAddInitialAction: null,
    });
  },
  openQuickAddScan: () => {
    markInteractionStart('quick_add_open', { trigger: 'scan' });
    set({
      isQuickAddOpen: true,
      quickAddStubContext: 'default',
      quickAddMode: 'expense',
      quickAddLoanId: null,
      quickAddEditingTransactionId: null,
      quickAddInitialAction: 'scan',
    });
  },
  openQuickAddLoan: (loanId = null) => {
    markInteractionStart('quick_add_open', { trigger: 'loan', hasLoanId: Boolean(loanId) });
    set({
      isQuickAddOpen: true,
      quickAddStubContext: 'default',
      quickAddMode: 'loan_payment',
      quickAddLoanId: loanId ?? null,
      quickAddEditingTransactionId: null,
      quickAddInitialAction: null,
    });
  },
  openQuickAddEdit: (transactionId) => {
    markInteractionStart('quick_add_open', { trigger: 'edit' });
    set({
      isQuickAddOpen: true,
      quickAddStubContext: 'default',
      quickAddLoanId: null,
      quickAddEditingTransactionId: transactionId,
      quickAddInitialAction: null,
    });
  },
  closeQuickAdd: () =>
    set({
      isQuickAddOpen: false,
      quickAddStubContext: 'default',
      quickAddLoanId: null,
      quickAddEditingTransactionId: null,
      quickAddInitialAction: null,
    }),
  openSalarySplit: (prompt) =>
    set({
      salarySplitPrompt: prompt,
    }),
  closeSalarySplit: () =>
    set({
      salarySplitPrompt: null,
    }),
  openTransactionDetail: (transactionId) => {
    markInteractionStart('transaction_detail_open');
    set({
      activeDetailTransactionId: transactionId,
    });
  },
  closeTransactionDetail: () =>
    set({
      activeDetailTransactionId: null,
    }),
  showToast: (message) => {
    log.feedback('Toast shown', { message });
    set((state) => ({
      toastMessage: message,
      toastRevision: state.toastRevision + 1,
    }));
  },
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
      quickAddLoanId: null,
      quickAddEditingTransactionId: null,
      quickAddInitialAction: null,
      salarySplitPrompt: null,
      activeDetailTransactionId: null,
      toastMessage: null,
      toastRevision: 0,
      selectedPeriodOffset: 0,
    }),
}));

/**
 * Executes a synchronous query bound to a revision key so React Compiler
 * preserves `dataRevision` / `refreshRevision` memoization dependencies.
 */
export function queryAtRevision<T>(revision: number | string, run: () => T): T {
  void revision;
  return run();
}
