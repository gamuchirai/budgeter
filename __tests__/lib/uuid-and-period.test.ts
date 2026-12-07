/// <reference types="jest" />
import {
  formatPeriodRangeLabel,
  getBudgetPeriodWindow,
  listSelectablePeriods,
  resolveInclusiveEndDate,
  toLocalCalendarDate,
} from '../../src/lib/period';
import { generateUuid, UUID_V4_REGEX } from '../../src/lib/uuid';

describe('uuid', () => {
  it('generates RFC 4122 v4 UUIDs with pure JS without native modules', () => {
    const ids = new Set<string>();
    for (let i = 0; i < 50; i += 1) {
      const id = generateUuid();
      expect(id).toMatch(UUID_V4_REGEX);
      ids.add(id);
    }
    expect(ids.size).toBe(50);
  });
});

describe('budget period window', () => {
  it('assigns Nov 26 to [Nov 25, Dec 25) and monthKey 2026-11 when budgetResetDay=25', () => {
    const result = getBudgetPeriodWindow({ year: 2026, month: 11, day: 26 }, 25);
    expect(result.monthKey).toBe('2026-11');
    expect(result.startMs).toBe(new Date(2026, 10, 25, 0, 0, 0, 0).getTime());
    expect(result.endMs).toBe(new Date(2026, 11, 25, 0, 0, 0, 0).getTime());
  });

  it('steps back one month when day < budgetResetDay, including across year boundary', () => {
    const nov24 = getBudgetPeriodWindow({ year: 2026, month: 11, day: 24 }, 25);
    expect(nov24.monthKey).toBe('2026-10');
    expect(nov24.startMs).toBe(new Date(2026, 9, 25, 0, 0, 0, 0).getTime());
    expect(nov24.endMs).toBe(new Date(2026, 10, 25, 0, 0, 0, 0).getTime());

    const jan10 = getBudgetPeriodWindow({ year: 2026, month: 1, day: 10 }, 25);
    expect(jan10.monthKey).toBe('2025-12');
    expect(jan10.startMs).toBe(new Date(2025, 11, 25, 0, 0, 0, 0).getTime());
    expect(jan10.endMs).toBe(new Date(2026, 0, 25, 0, 0, 0, 0).getTime());
  });

  it('clamps reset days 29, 30, and 31 in leap and non-leap February and restores in March', () => {
    // Non-leap Feb 2026 with reset day 31
    const feb27 = getBudgetPeriodWindow({ year: 2026, month: 2, day: 27 }, 31);
    expect(feb27.monthKey).toBe('2026-01');
    expect(feb27.startDate).toEqual({ year: 2026, month: 1, day: 31 });
    expect(feb27.endDateInclusive).toEqual({ year: 2026, month: 2, day: 27 });

    const feb28 = getBudgetPeriodWindow({ year: 2026, month: 2, day: 28 }, 31);
    expect(feb28.monthKey).toBe('2026-02');
    expect(feb28.startDate).toEqual({ year: 2026, month: 2, day: 28 });
    expect(feb28.endDateInclusive).toEqual({ year: 2026, month: 3, day: 30 });
    expect(feb28.endMs).toBe(new Date(2026, 2, 31, 0, 0, 0, 0).getTime());

    // Leap Feb 2024 with reset days 29 and 30
    const leap29 = getBudgetPeriodWindow({ year: 2024, month: 2, day: 29 }, 29);
    expect(leap29.monthKey).toBe('2024-02');
    expect(leap29.startDate).toEqual({ year: 2024, month: 2, day: 29 });

    const leap30 = getBudgetPeriodWindow({ year: 2024, month: 2, day: 29 }, 30);
    expect(leap30.monthKey).toBe('2024-02');
    expect(leap30.startDate).toEqual({ year: 2024, month: 2, day: 29 });
    expect(leap30.endDateInclusive).toEqual({ year: 2024, month: 3, day: 29 });
  });

  it('produces 13 contiguous non-overlapping periods and cross-year inclusive labels', () => {
    const periods = listSelectablePeriods({ year: 2026, month: 2, day: 27 }, 31, 13);
    expect(periods).toHaveLength(13);
    expect(periods[0]?.offset).toBe(0);
    expect(periods[0]?.monthKey).toBe('2026-01');
    expect(periods[12]?.offset).toBe(-12);

    for (let i = 0; i < periods.length - 1; i += 1) {
      expect(periods[i + 1]?.endMs).toBe(periods[i]?.startMs);
    }

    expect(
      formatPeriodRangeLabel({ year: 2025, month: 12, day: 15 }, { year: 2026, month: 1, day: 14 }),
    ).toBe('Dec 15, 2025 to Jan 14, 2026');

    // Calendar-day inclusive end never drifts across DST boundaries
    expect(resolveInclusiveEndDate({ year: 2026, month: 3, day: 1 })).toEqual({
      year: 2026,
      month: 2,
      day: 28,
    });
  });

  it('rejects budgetResetDay outside 1..31 and extracts local calendar dates', () => {
    expect(() => getBudgetPeriodWindow({ year: 2026, month: 5, day: 1 }, 32)).toThrow(RangeError);
    expect(() => getBudgetPeriodWindow({ year: 2026, month: 5, day: 1 }, 0)).toThrow(RangeError);
    expect(() => getBudgetPeriodWindow({ year: 2026, month: 5, day: 1 }, 1.5)).toThrow(RangeError);

    const local = toLocalCalendarDate(new Date(2026, 10, 26, 14, 30, 0));
    expect(local).toEqual({ year: 2026, month: 11, day: 26 });
  });
});
