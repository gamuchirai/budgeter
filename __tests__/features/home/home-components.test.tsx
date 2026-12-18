/// <reference types="jest" />
import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { type HouseholdRow, type MemberRow } from '../../../src/db/schema';
import { HomeHeader } from '../../../src/features/home/components/HomeHeader';
import { RecentTransactionsCard } from '../../../src/features/home/components/RecentTransactionsCard';
import { SafeToSpendCard } from '../../../src/features/home/components/SafeToSpendCard';
import { type HomeRecentTransaction } from '../../../src/features/home/queries';
import { type SelectablePeriod } from '../../../src/lib/period';
import { spacing } from '../../../src/theme/tokens';

const baseHousehold: HouseholdRow = {
  id: 'hh-1',
  name: 'Miller Family',
  baseCurrency: 'USD',
  budgetResetDay: 15,
  inviteCode: 'ABC123',
  inviteCodeUpdatedAtMs: 1000,
  envelopeModeEnabledAtMs: null,
  loanEnvelopeCategoryId: null,
  createdAtMs: 1000,
  updatedAtMs: 1000,
  deletedAtMs: null,
};

const baseMember: MemberRow = {
  id: 'm1',
  householdId: 'hh-1',
  userId: 'u1',
  displayName: 'Alex',
  avatarColor: '#3B28CC',
  role: 'admin',
  alert80PctEnabled: true,
  billDueAlertsEnabled: true,
  createdAtMs: 1000,
  updatedAtMs: 1000,
  deletedAtMs: null,
};

const basePeriod: SelectablePeriod = {
  offset: 0,
  monthKey: '2026-12',
  startMs: new Date(2026, 11, 15, 0, 0, 0, 0).getTime(),
  endMs: new Date(2027, 0, 15, 0, 0, 0, 0).getTime(),
  startDate: { year: 2026, month: 12, day: 15 },
  endDateInclusive: { year: 2027, month: 1, day: 14 },
  label: 'Dec 2026 Cycle',
  rangeLabel: 'Dec 15 to Jan 14',
};

describe('HomeHeader', () => {
  // covers: AC-4, AC-6
  it('enforces >= 44pt header and period pill height with plain style press feedback', async () => {
    const onPressPeriodPicker = jest.fn();
    const onPressFamilyHub = jest.fn();

    await render(
      <HomeHeader
        household={baseHousehold}
        members={[baseMember]}
        selectedPeriod={basePeriod}
        onPressPeriodPicker={onPressPeriodPicker}
        onPressFamilyHub={onPressFamilyHub}
      />,
    );

    const periodPill = screen.getByTestId('home-period-pill');
    expect(typeof periodPill.props.style).not.toBe('function');
    const pillStyle = StyleSheet.flatten(periodPill.props.style) as Record<string, unknown>;
    expect(Number(pillStyle.minHeight)).toBeGreaterThanOrEqual(spacing.minTouch);
    expect(pillStyle.opacity).toBe(1);

    const headerRootStyle = StyleSheet.flatten(
      periodPill.parent?.parent?.props.style,
    ) as Record<string, unknown>;
    expect(headerRootStyle.minHeight).toBe(spacing.screenHeaderMinHeight);

    expect(screen.getByTestId('home-period-range-caption')).toHaveTextContent('Dec 15 to Jan 14');

    await fireEvent(periodPill, 'pressIn');
    expect((StyleSheet.flatten(periodPill.props.style) as Record<string, unknown>).opacity).toBe(0.85);
    await fireEvent(periodPill, 'pressOut');
    expect((StyleSheet.flatten(periodPill.props.style) as Record<string, unknown>).opacity).toBe(1);

    await fireEvent.press(periodPill);
    expect(onPressPeriodPicker).toHaveBeenCalledTimes(1);

    await fireEvent.press(screen.getByRole('button', { name: 'Open Family Hub' }));
    expect(onPressFamilyHub).toHaveBeenCalledTimes(1);
  });

  it('hides range caption when reset day is 1 and falls back to household initial when members are empty', async () => {
    await render(
      <HomeHeader
        household={{ ...baseHousehold, budgetResetDay: 1 }}
        members={[]}
        selectedPeriod={basePeriod}
        onPressPeriodPicker={jest.fn()}
        onPressFamilyHub={jest.fn()}
      />,
    );

    expect(screen.queryByTestId('home-period-range-caption')).toBeNull();
    expect(screen.getByText('M')).toBeOnTheScreen();
  });
});

describe('RecentTransactionsCard', () => {
  const sampleTx: HomeRecentTransaction = {
    id: 'tx-1',
    type: 'income',
    amountCents: 250_000,
    title: 'Paycheck',
    note: null,
    occurredAtMs: 1000,
    dateLabel: 'Today',
    hasReceipt: true,
    icon: '💰',
    categoryOrLoanLabel: 'Salary',
    memberInitial: 'A',
    memberDisplayName: 'Alex',
    memberColor: '#3B28CC',
  };

  it('renders empty state when no transactions exist', async () => {
    await render(
      <RecentTransactionsCard
        transactions={[]}
        currencyCode="USD"
        onPressSeeAll={jest.fn()}
        onPressTransaction={jest.fn()}
      />,
    );

    expect(screen.getByText('No transactions this period')).toBeOnTheScreen();
  });

  // covers: AC-6
  it('renders See all and transaction rows with plain style objects and >= 44pt touch targets', async () => {
    const onPressSeeAll = jest.fn();
    const onPressTransaction = jest.fn();

    await render(
      <RecentTransactionsCard
        transactions={[sampleTx]}
        currencyCode="USD"
        onPressSeeAll={onPressSeeAll}
        onPressTransaction={onPressTransaction}
      />,
    );

    const seeAllBtn = screen.getByRole('button', { name: 'See all activity' });
    expect(typeof seeAllBtn.props.style).not.toBe('function');
    const seeAllStyle = StyleSheet.flatten(seeAllBtn.props.style) as Record<string, unknown>;
    expect(Number(seeAllStyle.minWidth)).toBeGreaterThanOrEqual(spacing.minTouch);
    expect(Number(seeAllStyle.minHeight)).toBeGreaterThanOrEqual(spacing.minTouch);

    await fireEvent(seeAllBtn, 'pressIn');
    expect((StyleSheet.flatten(seeAllBtn.props.style) as Record<string, unknown>).opacity).toBe(0.7);
    await fireEvent(seeAllBtn, 'pressOut');
    expect((StyleSheet.flatten(seeAllBtn.props.style) as Record<string, unknown>).opacity).toBe(1);

    await fireEvent.press(seeAllBtn);
    expect(onPressSeeAll).toHaveBeenCalledTimes(1);

    const txRow = screen.getByTestId('recent-tx-tx-1');
    expect(typeof txRow.props.style).not.toBe('function');
    expect(screen.getByText('+$2,500.00')).toBeOnTheScreen();
    expect(screen.getByLabelText('Receipt attached')).toBeOnTheScreen();

    await fireEvent.press(txRow);
    expect(onPressTransaction).toHaveBeenCalledWith(sampleTx);
  });
});

describe('SafeToSpendCard (Envelope Hero)', () => {
  it('always displays Left in Envelopes and Ready to Assign', async () => {
    await render(
      <SafeToSpendCard
        currencyCode="USD"
        safeToSpendCents={42_500}
        progressRatio={0.4}
        envelopeSummary={{
          leftInEnvelopesCents: 42_500,
          readyToAssignCents: 15_000,
          isEnvelopeModeActive: true,
        }}
      />,
    );

    expect(screen.getByText('Left in Envelopes')).toBeOnTheScreen();
    expect(screen.getByTestId('home-safe-to-spend-value')).toHaveTextContent('$425.00');
    expect(screen.getByTestId('home-safe-to-spend-subtitle')).toHaveTextContent(
      'Ready to Assign: $150.00',
    );
  });
});
