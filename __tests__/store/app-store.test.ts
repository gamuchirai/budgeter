/// <reference types="jest" />
import { useAppStore } from '../../src/store/app-store';

describe('useAppStore', () => {
  beforeEach(() => {
    useAppStore.setState({
      isQuickAddOpen: false,
      quickAddStubContext: 'default',
      selectedPeriodOffset: 0,
      dataRevision: 0,
    });
  });

  it('starts with the quick add sheet closed by default', () => {
    expect(useAppStore.getState().isQuickAddOpen).toBe(false);
    expect(useAppStore.getState().quickAddStubContext).toBe('default');
  });

  it('opens with context and resets quickAddStubContext when closing', () => {
    useAppStore.getState().openQuickAdd('loan_banner');
    expect(useAppStore.getState().isQuickAddOpen).toBe(true);
    expect(useAppStore.getState().quickAddStubContext).toBe('loan_banner');

    useAppStore.getState().setQuickAddOpen(false);
    expect(useAppStore.getState().isQuickAddOpen).toBe(false);
    expect(useAppStore.getState().quickAddStubContext).toBe('default');
  });

  it('clamps selectedPeriodOffset to -12..0 and bumps dataRevision', () => {
    useAppStore.getState().setSelectedPeriodOffset(-20);
    expect(useAppStore.getState().selectedPeriodOffset).toBe(-12);

    useAppStore.getState().setSelectedPeriodOffset(5);
    expect(useAppStore.getState().selectedPeriodOffset).toBe(0);

    useAppStore.getState().setSelectedPeriodOffset(-3);
    expect(useAppStore.getState().selectedPeriodOffset).toBe(-3);

    useAppStore.getState().bumpDataRevision();
    useAppStore.getState().bumpDataRevision();
    expect(useAppStore.getState().dataRevision).toBe(2);

    useAppStore.getState().resetSessionUi();
    expect(useAppStore.getState().selectedPeriodOffset).toBe(0);
    expect(useAppStore.getState().isQuickAddOpen).toBe(false);
  });

  it('logs toast feedback when showToast is called', () => {
    const infoSpy = jest.spyOn(console, 'info').mockImplementation(() => undefined);
    useAppStore.getState().showToast('Saved to Activity');
    expect(infoSpy).toHaveBeenCalledWith('[Hearth][ui][feedback] Toast shown', {
      message: 'Saved to Activity',
    });
    infoSpy.mockRestore();
  });
});
