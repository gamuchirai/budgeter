/// <reference types="jest" />
import { getBudgetPeriodWindow, toLocalCalendarDate } from '../../src/lib/period';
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

  it('rejects budgetResetDay outside 1..28 and extracts local calendar dates', () => {
    expect(() => getBudgetPeriodWindow({ year: 2026, month: 5, day: 1 }, 29)).toThrow(RangeError);
    expect(() => getBudgetPeriodWindow({ year: 2026, month: 5, day: 1 }, 0)).toThrow(RangeError);

    const local = toLocalCalendarDate(new Date(2026, 10, 26, 14, 30, 0));
    expect(local).toEqual({ year: 2026, month: 11, day: 26 });
  });
});
