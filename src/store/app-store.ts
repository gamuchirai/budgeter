import { create } from 'zustand';

interface AppUiState {
  isQuickAddOpen: boolean;
  setQuickAddOpen: (open: boolean) => void;
}

export const useAppStore = create<AppUiState>((set) => ({
  isQuickAddOpen: false,
  setQuickAddOpen: (open) => set({ isQuickAddOpen: open }),
}));
