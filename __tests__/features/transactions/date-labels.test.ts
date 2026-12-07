/// <reference types="jest" />
import {
  buildCalendarMonthGrid,
  formatActivityDayHeader,
  formatQuickAddDateChip,
  resolveTransactionOccurredAtMs,
} from '../../../src/features/transactions/date-labels';

describe('transactions/date-labels', () => {
  const today = { year: 2026, month: 12, day: 7 };

  it('formats Today, Yesterday, and past dates on device local calendar', () => {
    const todayMs = new Date(2026, 11, 7, 9, 30, 0, 0).getTime();
    const yesterdayMs = new Date(2026, 11, 6, 20, 0, 0, 0).getTime();
    const earlierMs = new Date(2026, 11, 4, 12, 0, 0, 0).getTime();
    const lastYearMs = new Date(2025, 10, 15, 12, 0, 0, 0).getTime();

    expect(formatActivityDayHeader(todayMs, today)).toBe('Today');
    expect(formatActivityDayHeader(yesterdayMs, today)).toBe('Yesterday');
    expect(formatActivityDayHeader(earlierMs, today)).toBe('Dec 4');
    expect(formatActivityDayHeader(lastYearMs, today)).toBe('Nov 15, 2025');

    expect(formatQuickAddDateChip(today, today)).toBe('Today');
    expect(formatQuickAddDateChip({ year: 2026, month: 12, day: 6 }, today)).toBe('Yesterday');
    expect(formatQuickAddDateChip({ year: 2026, month: 12, day: 4 }, today)).toBe('Dec 4');
  });

  it('preserves existingOccurredAtMs on edit if calendar day did not change, else uses nowMs or local noon', () => {
    const existingMs = new Date(2026, 11, 4, 8, 15, 22, 123).getTime();
    expect(
      resolveTransactionOccurredAtMs({ year: 2026, month: 12, day: 4 }, today, existingMs, 999),
    ).toBe(existingMs);

    expect(resolveTransactionOccurredAtMs(today, today, existingMs, 123456)).toBe(123456);

    const pastMs = resolveTransactionOccurredAtMs(
      { year: 2026, month: 12, day: 5 },
      today,
      existingMs,
      123456,
    );
    const pastDate = new Date(pastMs);
    expect(pastDate.getFullYear()).toBe(2026);
    expect(pastDate.getMonth()).toBe(11);
    expect(pastDate.getDate()).toBe(5);
    expect(pastDate.getHours()).toBe(12);
    expect(pastDate.getMinutes()).toBe(0);
  });

  it('builds a Sunday-start 7-column calendar grid', () => {
    // Dec 2026 starts on Tuesday (index 2) and has 31 days -> 2 leading nulls + 31 + 2 trailing = 35 cells
    const grid = buildCalendarMonthGrid(2026, 12);
    expect(grid.length).toBe(35);
    expect(grid[0]).toBeNull();
    expect(grid[1]).toBeNull();
    expect(grid[2]).toEqual({ year: 2026, month: 12, day: 1 });
    expect(grid[32]).toEqual({ year: 2026, month: 12, day: 31 });
    expect(grid[33]).toBeNull();
    expect(grid[34]).toBeNull();
  });
});
