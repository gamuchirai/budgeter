/// <reference types="jest" />
import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { type MemberRow } from '../../../src/db/schema';
import {
  formatGreetingDisplayName,
  getTimeOfDayGreeting,
  HomeHeader,
} from '../../../src/features/home/components/HomeHeader';
import { RecentTransactionsCard } from '../../../src/features/home/components/RecentTransactionsCard';
import { SafeToSpendCard } from '../../../src/features/home/components/SafeToSpendCard';
import { type HomeRecentTransaction } from '../../../src/features/home/queries';
import { type SelectablePeriod } from '../../../src/lib/period';
import { useAuthStore } from '../../../src/features/auth/store';
import { spacing } from '../../../src/theme/tokens';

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
  beforeEach(() => {
    useAuthStore.setState({ uid: 'u1', memberId: 'm1' });
  });

  // covers: AC-3
  it('renders ScreenHeader menu/alerts buttons, unread dot, and active member greeting', async () => {
    const onPressFamilyHub = jest.fn();
    const onPressAlerts = jest.fn();

    await render(
      <HomeHeader
        members={[baseMember]}
        hasAlerts={true}
        onPressFamilyHub={onPressFamilyHub}
        onPressAlerts={onPressAlerts}
      />,
    );

    expect(screen.getByTestId('home-greeting-text')).toHaveTextContent(/^Good (Morning|Afternoon|Evening)$/);
    expect(screen.getByTestId('home-greeting-name')).toHaveTextContent('Alex');
    expect(screen.getByTestId('home-alerts-button-dot')).toBeOnTheScreen();

    await fireEvent.press(screen.getByTestId('home-menu-button'));
    expect(onPressFamilyHub).toHaveBeenCalledTimes(1);

    await fireEvent.press(screen.getByTestId('home-alerts-button'));
    expect(onPressAlerts).toHaveBeenCalledTimes(1);
  });

  it('falls back to "there" when no matching member exists and hides dot when no alerts', async () => {
    useAuthStore.setState({ uid: 'unknown', memberId: null });
    await render(
      <HomeHeader
        members={[]}
        hasAlerts={false}
        onPressFamilyHub={jest.fn()}
        onPressAlerts={jest.fn()}
      />,
    );

    expect(screen.getByTestId('home-greeting-name')).toHaveTextContent('there');
    expect(screen.queryByTestId('home-alerts-button-dot')).toBeNull();
    expect(getTimeOfDayGreeting(8)).toBe('Good Morning');
    expect(getTimeOfDayGreeting(14)).toBe('Good Afternoon');
    expect(getTimeOfDayGreeting(21)).toBe('Good Evening');
    expect(formatGreetingDisplayName('Gamuchirai Tanaka Moyo', true)).toBe('Gamuchirai T. Moyo');
    expect(formatGreetingDisplayName('Gamuchirai Moyo', true)).toBe('G. Moyo');
  });

  it('shortens long multi-part names to first name, middle initial, and surname', async () => {
    useAuthStore.setState({ uid: 'u1', memberId: 'm1' });
    await render(
      <HomeHeader
        members={[
          {
            ...baseMember,
            displayName: 'Gamuchirai Tanaka Mupfumi',
          },
        ]}
        hasAlerts={false}
        onPressFamilyHub={jest.fn()}
        onPressAlerts={jest.fn()}
      />,
    );

    expect(screen.getByTestId('home-greeting-name')).toHaveTextContent('Gamuchirai T. Mupfumi');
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
  it('always displays Left in Envelopes, Ready to Assign, and interactive period pill', async () => {
    const onPressPeriod = jest.fn();
    await render(
      <SafeToSpendCard
        currencyCode="USD"
        safeToSpendCents={42_500}
        progressRatio={0.4}
        periodLabel={basePeriod.label}
        rangeLabel={basePeriod.rangeLabel}
        showRangeLabel={true}
        onPressPeriod={onPressPeriod}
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
    expect(screen.getByTestId('home-period-range-caption')).toHaveTextContent('Dec 15 to Jan 14');
    await fireEvent.press(screen.getByTestId('home-period-pill'));
    expect(onPressPeriod).toHaveBeenCalledTimes(1);
  });
});
