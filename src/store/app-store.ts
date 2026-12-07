import { create } from 'zustand';

export type QuickAddStubContext = 'default' | 'loan_banner';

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
  selectedPeriodOffset: number;
  dataRevision: number;
  setQuickAddOpen: (open: boolean) => void;
  openQuickAdd: (context?: QuickAddStubContext) => void;
  setSelectedPeriodOffset: (offset: number) => void;
  bumpDataRevision: () => void;
  resetSessionUi: () => void;
}

export const useAppStore = create<AppUiState>((set) => ({
  isQuickAddOpen: false,
  quickAddStubContext: 'default',
  selectedPeriodOffset: 0,
  dataRevision: 0,
  setQuickAddOpen: (open) =>
    set((state) => ({
      isQuickAddOpen: open,
      quickAddStubContext: open ? state.quickAddStubContext : 'default',
    })),
  openQuickAdd: (context = 'default') =>
    set({
      isQuickAddOpen: true,
      quickAddStubContext: context,
    }),
  setSelectedPeriodOffset: (offset) =>
    set({ selectedPeriodOffset: clampPeriodOffset(offset) }),
  bumpDataRevision: () => set((state) => ({ dataRevision: state.dataRevision + 1 })),
  resetSessionUi: () =>
    set({
      isQuickAddOpen: false,
      quickAddStubContext: 'default',
      selectedPeriodOffset: 0,
    }),
}));
