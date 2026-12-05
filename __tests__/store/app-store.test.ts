/// <reference types="jest" />
import { useAppStore } from '../../src/store/app-store';

describe('useAppStore', () => {
  beforeEach(() => {
    useAppStore.setState({ isQuickAddOpen: false });
  });

  it('starts with the quick add sheet closed by default', () => {
    expect(useAppStore.getState().isQuickAddOpen).toBe(false);
  });

  it('opens and closes the quick add sheet via setQuickAddOpen', () => {
    useAppStore.getState().setQuickAddOpen(true);
    expect(useAppStore.getState().isQuickAddOpen).toBe(true);

    useAppStore.getState().setQuickAddOpen(false);
    expect(useAppStore.getState().isQuickAddOpen).toBe(false);
  });

  it('remains idempotent when setting the same open state repeatedly', () => {
    useAppStore.getState().setQuickAddOpen(true);
    useAppStore.getState().setQuickAddOpen(true);
    expect(useAppStore.getState().isQuickAddOpen).toBe(true);

    useAppStore.getState().setQuickAddOpen(false);
    useAppStore.getState().setQuickAddOpen(false);
    expect(useAppStore.getState().isQuickAddOpen).toBe(false);
  });
});
