import {
  clearInteractionMark,
  markInteractionStage,
  markInteractionStart,
} from '@/lib/interaction-perf';

describe('interaction-perf', () => {
  afterEach(() => {
    clearInteractionMark('quick_add_open');
    jest.restoreAllMocks();
  });

  it('logs elapsed milliseconds between markInteractionStart and markInteractionStage', () => {
    const debugSpy = jest.spyOn(console, 'debug').mockImplementation(() => {});

    markInteractionStart('quick_add_open', { trigger: 'fab' });
    const elapsed = markInteractionStage('quick_add_open', 'queries_ready', {
      mode: 'expense',
    });

    expect(typeof elapsed).toBe('number');
    expect(elapsed).toBeGreaterThanOrEqual(0);
    expect(debugSpy).toHaveBeenCalledWith(
      '[ui][debug] Interaction timing',
      expect.objectContaining({
        interaction: 'quick_add_open',
        stage: 'queries_ready',
        trigger: 'fab',
        mode: 'expense',
      }),
    );

    clearInteractionMark('quick_add_open');
    expect(markInteractionStage('quick_add_open', 'sheet_visible')).toBeNull();
  });
});
