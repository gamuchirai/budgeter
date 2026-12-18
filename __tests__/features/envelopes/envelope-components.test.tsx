/// <reference types="jest" />
import { fireEvent, render, screen } from '@testing-library/react-native';

import { BudgetCategoryCard } from '@/features/budgets/components/BudgetCategoryCard';
import { BudgetDetailSheet } from '@/features/budgets/components/BudgetDetailSheet';
import { EnvelopeCategoryCard } from '@/features/envelopes/components/EnvelopeCategoryCard';
import { EnvelopeSummaryCard } from '@/features/envelopes/components/EnvelopeSummaryCard';
import { EnvelopeTransferSheet } from '@/features/envelopes/components/EnvelopeTransferSheet';
import { SalarySplitSheet } from '@/features/envelopes/components/SalarySplitSheet';
import { SplitRulesSheet } from '@/features/envelopes/components/SplitRulesSheet';
import { SafeToSpendCard } from '@/features/home/components/SafeToSpendCard';
import * as envelopeQueries from '@/features/envelopes/queries';
import * as envelopeRepo from '@/features/envelopes/repository';
import { ok } from '@/lib/result';

jest.mock('@react-native-firebase/app', () => ({
  getApp: jest.fn(() => ({})),
}));
jest.mock('@react-native-firebase/auth', () => ({
  getAuth: jest.fn(() => ({ currentUser: null })),
}));
jest.mock('@/features/sync/engine', () => ({
  syncEngine: { flushOutbox: jest.fn(async () => undefined) },
}));
jest.mock('@/features/sync/store', () => ({
  useSyncStore: { getState: () => ({ refreshCountsFromDb: jest.fn() }) },
}));

describe('Envelope UI components', () => {
  beforeEach(() => {
    jest.restoreAllMocks();
  });

  it('renders SafeToSpendCard in envelope mode with Left in Envelopes and Ready to Assign (AC-7)', async () => {
    await render(
      <SafeToSpendCard
        currencyCode="USD"
        heroBasis="income"
        budgetTargetCents={100_000}
        totalOutflowCents={20_000}
        safeToSpendCents={80_000}
        isOver={false}
        progressRatio={0.2}
        envelopeSummary={{
          leftInEnvelopesCents: 65_000,
          readyToAssignCents: 15_000,
          isEnvelopeModeActive: true,
        }}
      />,
    );

    expect(screen.getByText('Left in Envelopes')).toBeOnTheScreen();
    expect(screen.getByText('$650.00')).toBeOnTheScreen();
    expect(screen.getByText('Ready to Assign: $150.00')).toBeOnTheScreen();
  });

  it('renders Needs Cover badge and Cover button on BudgetCategoryCard when negative (AC-4)', async () => {
    const onPressCover = jest.fn();
    const category = {
      id: 'cat-1',
      householdId: 'hh-1',
      name: 'Groceries',
      kind: 'expense' as const,
      icon: '🛒',
      colorToken: '#3B28CC',
      isDefault: true,
      isLoanEnvelope: false,
      sortOrder: 0,
      createdAtMs: 1000,
      updatedAtMs: 1000,
      deletedAtMs: null,
    };

    await render(
      <BudgetCategoryCard
        currencyCode="USD"
        onPress={jest.fn()}
        onPressCover={onPressCover}
        item={{
          budget: {
            id: 'hh-1_cat-1_2026-12',
            householdId: 'hh-1',
            categoryId: 'cat-1',
            monthKey: '2026-12',
            limitCents: 20_000,
            createdAtMs: 1000,
            updatedAtMs: 1000,
            deletedAtMs: null,
          },
          category,
          spentCents: 21_000,
          limitCents: 20_000,
          remainingCents: -1_000,
          ratio: 1,
          percentUsed: 105,
          status: 'over',
        }}
        envelopeItem={{
          category,
          splitBasisPoints: 5000,
          carriedOverCents: 0,
          fundedCents: 20_000,
          transfersInCents: 0,
          transfersOutCents: 0,
          transfersNetCents: 0,
          spentCents: 21_000,
          availableCents: -1_000,
          needsCover: true,
          isLoanEnvelope: false,
        }}
      />,
    );

    expect(screen.getByText('Needs Cover')).toBeOnTheScreen();
    await fireEvent.press(screen.getByLabelText('Cover Groceries'));
    expect(onPressCover).toHaveBeenCalledTimes(1);
  });

  it('prefills SalarySplitSheet and submits applySalarySplit (AC-3)', async () => {
    const category = {
      id: 'cat-1',
      householdId: 'hh-1',
      name: 'Groceries',
      kind: 'expense' as const,
      icon: '🛒',
      colorToken: '#3B28CC',
      isDefault: true,
      isLoanEnvelope: false,
      sortOrder: 0,
      createdAtMs: 1000,
      updatedAtMs: 1000,
      deletedAtMs: null,
    };

    jest.spyOn(envelopeQueries, 'getEnvelopeSnapshot').mockReturnValue(
      ok({
        household: {
          id: 'hh-1',
          name: 'Family',
          baseCurrency: 'USD',
          budgetResetDay: 1,
          inviteCode: 'ABC123',
          inviteCodeUpdatedAtMs: 1000,
          envelopeModeEnabledAtMs: 1000,
          loanEnvelopeCategoryId: null,
          createdAtMs: 1000,
          updatedAtMs: 1000,
          deletedAtMs: null,
        },
        periods: [],
        selectedPeriod: {
          monthKey: '2026-12',
          startMs: 1000,
          endMs: 2000,
          startDate: { year: 2026, month: 12, day: 1 },
          endDateInclusive: { year: 2026, month: 12, day: 31 },
          label: 'December 2026',
          rangeLabel: 'Dec 1 to Dec 31',
          offset: 0,
        },
        selectedOffset: 0,
        cycleDaysRemaining: 10,
        envelopeModeEnabledAtMs: 1000,
        activeLoanEnvelopeCategoryId: null,
        readyToAssignCents: 100_000,
        leftInEnvelopesCents: 0,
        totalCashRemainingCents: 100_000,
        periodIncomeCents: 100_000,
        periodSpentCents: 0,
        unassignedSpentCents: 0,
        envelopes: [
          {
            category,
            splitBasisPoints: 5000,
            carriedOverCents: 0,
            fundedCents: 0,
            transfersInCents: 0,
            transfersOutCents: 0,
            transfersNetCents: 0,
            spentCents: 0,
            availableCents: 0,
            needsCover: false,
            isLoanEnvelope: false,
          },
        ],
        recentTransfers: [],
      }),
    );

    const applySpy = jest.spyOn(envelopeRepo, 'applySalarySplit').mockReturnValue(ok([]));
    const onClose = jest.fn();

    await render(
      <SalarySplitSheet
        visible
        householdId="hh-1"
        actorMemberId="mem-1"
        currencyCode="USD"
        baseCents={100_000}
        occurredAtMs={1500}
        sourceTitle="Paycheck"
        onClose={onClose}
      />,
    );

    expect(screen.getByText('Split into Envelopes')).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('Confirm Split'));
    expect(applySpy).toHaveBeenCalledWith(
      expect.objectContaining({
        householdId: 'hh-1',
        actorMemberId: 'mem-1',
        allocations: [{ categoryId: 'cat-1', amountCents: 50_000 }],
      }),
    );
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('submits EnvelopeTransferSheet transfer (AC-5)', async () => {
    const cat1 = {
      id: 'cat-1',
      householdId: 'hh-1',
      name: 'Groceries',
      kind: 'expense' as const,
      icon: '🛒',
      colorToken: '#3B28CC',
      isDefault: true,
      isLoanEnvelope: false,
      sortOrder: 0,
      createdAtMs: 1000,
      updatedAtMs: 1000,
      deletedAtMs: null,
    };
    const cat2 = {
      id: 'cat-2',
      householdId: 'hh-1',
      name: 'Transport',
      kind: 'expense' as const,
      icon: '🚌',
      colorToken: '#F59E0B',
      isDefault: true,
      isLoanEnvelope: false,
      sortOrder: 1,
      createdAtMs: 1000,
      updatedAtMs: 1000,
      deletedAtMs: null,
    };

    const transferSpy = jest.spyOn(envelopeRepo, 'createEnvelopeTransfer').mockReturnValue(
      ok({
        id: 'tr-1',
        householdId: 'hh-1',
        memberId: 'mem-1',
        fromCategoryId: 'cat-2',
        toCategoryId: 'cat-1',
        amountCents: 2500,
        note: null,
        occurredAtMs: 1500,
        createdAtMs: 1500,
        updatedAtMs: 1500,
        deletedAtMs: null,
      }),
    );
    const onClose = jest.fn();

    await render(
      <EnvelopeTransferSheet
        visible
        householdId="hh-1"
        actorMemberId="mem-1"
        currencyCode="USD"
        readyToAssignCents={0}
        initialFromCategoryId="cat-2"
        initialToCategoryId="cat-1"
        envelopes={[
          {
            category: cat1,
            splitBasisPoints: 0,
            carriedOverCents: 0,
            fundedCents: 0,
            transfersInCents: 0,
            transfersOutCents: 0,
            transfersNetCents: 0,
            spentCents: 0,
            availableCents: 1000,
            needsCover: false,
            isLoanEnvelope: false,
          },
          {
            category: cat2,
            splitBasisPoints: 0,
            carriedOverCents: 0,
            fundedCents: 0,
            transfersInCents: 0,
            transfersOutCents: 0,
            transfersNetCents: 0,
            spentCents: 0,
            availableCents: 5000,
            needsCover: false,
            isLoanEnvelope: false,
          },
        ]}
        onClose={onClose}
      />,
    );

    await fireEvent.changeText(screen.getByLabelText('Transfer amount'), '25.00');
    await fireEvent.press(screen.getByText('Transfer'));

    expect(transferSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        householdId: 'hh-1',
        actorMemberId: 'mem-1',
        fromCategoryId: 'cat-2',
        toCategoryId: 'cat-1',
        amountCents: 2500,
      }),
    );
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('allows admin to edit SplitRulesSheet percentages and loan envelope, while blocking >100% (AC-6, AC-7)', async () => {
    const cat1 = {
      id: 'cat-1',
      householdId: 'hh-1',
      name: 'Groceries',
      kind: 'expense' as const,
      icon: '🛒',
      colorToken: '#3B28CC',
      isDefault: true,
      isLoanEnvelope: false,
      sortOrder: 0,
      createdAtMs: 1000,
      updatedAtMs: 1000,
      deletedAtMs: null,
    };
    const cat2 = {
      id: 'cat-2',
      householdId: 'hh-1',
      name: 'Transport',
      kind: 'expense' as const,
      icon: '🚌',
      colorToken: '#F59E0B',
      isDefault: true,
      isLoanEnvelope: false,
      sortOrder: 1,
      createdAtMs: 1000,
      updatedAtMs: 1000,
      deletedAtMs: null,
    };

    const rulesSpy = jest.spyOn(envelopeRepo, 'updateCategorySplitRules').mockReturnValue(ok([]));
    const loanEnvSpy = jest.spyOn(envelopeRepo, 'setLoanPaymentEnvelope').mockReturnValue(
      ok({
        id: 'hh-1',
        name: 'Family',
        baseCurrency: 'USD',
        budgetResetDay: 1,
        inviteCode: 'ABC123',
        inviteCodeUpdatedAtMs: 1000,
        envelopeModeEnabledAtMs: 1000,
        loanEnvelopeCategoryId: 'cat-2',
        createdAtMs: 1000,
        updatedAtMs: 2000,
        deletedAtMs: null,
      }),
    );
    const onClose = jest.fn();

    await render(
      <SplitRulesSheet
        visible
        householdId="hh-1"
        actorMemberId="mem-admin"
        actorRole="admin"
        activeLoanEnvelopeCategoryId="cat-1"
        envelopes={[
          {
            category: cat1,
            splitBasisPoints: 5000,
            carriedOverCents: 0,
            fundedCents: 0,
            transfersInCents: 0,
            transfersOutCents: 0,
            transfersNetCents: 0,
            spentCents: 0,
            availableCents: 0,
            needsCover: false,
            isLoanEnvelope: true,
          },
          {
            category: cat2,
            splitBasisPoints: 5000,
            carriedOverCents: 0,
            fundedCents: 0,
            transfersInCents: 0,
            transfersOutCents: 0,
            transfersNetCents: 0,
            spentCents: 0,
            availableCents: 0,
            needsCover: false,
            isLoanEnvelope: false,
          },
        ]}
        onClose={onClose}
      />,
    );

    // Entering > 100% total shows inline error and prevents save
    await fireEvent.changeText(screen.getByLabelText('Split percentage for Groceries'), '70');
    expect(screen.getByText('120% / 100%')).toBeOnTheScreen();

    // Adjust back to 60% + 40% and switch loan payment envelope to Transport
    await fireEvent.changeText(screen.getByLabelText('Split percentage for Groceries'), '60');
    await fireEvent.changeText(screen.getByLabelText('Split percentage for Transport'), '40');
    await fireEvent.press(screen.getByText('🚌 Transport'));
    await fireEvent.press(screen.getByText('Save Rules'));

    expect(rulesSpy).toHaveBeenCalledWith({
      householdId: 'hh-1',
      actorMemberId: 'mem-admin',
      splits: [
        { categoryId: 'cat-1', splitBasisPoints: 6000 },
        { categoryId: 'cat-2', splitBasisPoints: 4000 },
      ],
    });
    expect(loanEnvSpy).toHaveBeenCalledWith({
      householdId: 'hh-1',
      actorMemberId: 'mem-admin',
      categoryId: 'cat-2',
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('renders SplitRulesSheet as read-only for non-admin members (AC-6)', async () => {
    const cat1 = {
      id: 'cat-1',
      householdId: 'hh-1',
      name: 'Groceries',
      kind: 'expense' as const,
      icon: '🛒',
      colorToken: '#3B28CC',
      isDefault: true,
      isLoanEnvelope: false,
      sortOrder: 0,
      createdAtMs: 1000,
      updatedAtMs: 1000,
      deletedAtMs: null,
    };

    await render(
      <SplitRulesSheet
        visible
        householdId="hh-1"
        actorMemberId="mem-member"
        actorRole="member"
        activeLoanEnvelopeCategoryId="cat-1"
        envelopes={[
          {
            category: cat1,
            splitBasisPoints: 5000,
            carriedOverCents: 0,
            fundedCents: 0,
            transfersInCents: 0,
            transfersOutCents: 0,
            transfersNetCents: 0,
            spentCents: 0,
            availableCents: 0,
            needsCover: false,
            isLoanEnvelope: true,
          },
        ]}
        onClose={jest.fn()}
      />,
    );

    expect(
      screen.getByText('Read-only: only household admins can edit split rules'),
    ).toBeOnTheScreen();
    expect(screen.getByText('50%')).toBeOnTheScreen();
    expect(screen.queryByText('Save Rules')).toBeNull();
  });

  it('renders envelope transfers inside BudgetDetailSheet and invokes soft delete (AC-5)', async () => {
    const onSoftDeleteTransfer = jest.fn();
    const cat1 = {
      id: 'cat-1',
      householdId: 'hh-1',
      name: 'Groceries',
      kind: 'expense' as const,
      icon: '🛒',
      colorToken: '#3B28CC',
      isDefault: true,
      isLoanEnvelope: false,
      sortOrder: 0,
      createdAtMs: 1000,
      updatedAtMs: 1000,
      deletedAtMs: null,
    };

    await render(
      <BudgetDetailSheet
        visible
        transactions={[]}
        currentDate={{ year: 2026, month: 12, day: 18 }}
        currencyCode="USD"
        envelopeItem={{
          category: cat1,
          splitBasisPoints: 5000,
          carriedOverCents: 1_000,
          fundedCents: 10_000,
          transfersInCents: 2_000,
          transfersOutCents: 0,
          transfersNetCents: 2_000,
          spentCents: 5_000,
          availableCents: 8_000,
          needsCover: false,
          isLoanEnvelope: false,
        }}
        envelopeTransfers={[
          {
            transfer: {
              id: 'tr-1',
              householdId: 'hh-1',
              memberId: 'mem-1',
              fromCategoryId: null,
              toCategoryId: 'cat-1',
              amountCents: 10_000,
              note: 'Paycheck split',
              occurredAtMs: 1500,
              createdAtMs: 1500,
              updatedAtMs: 1500,
              deletedAtMs: null,
            },
            memberDisplayName: 'Alex',
            fromCategoryName: null,
            fromCategoryIcon: null,
            toCategoryName: 'Groceries',
            toCategoryIcon: '🛒',
          },
        ]}
        onSoftDeleteTransfer={onSoftDeleteTransfer}
        onClose={jest.fn()}
      />,
    );

    expect(screen.getByText('Transfers')).toBeOnTheScreen();
    expect(screen.getByText('From Ready to Assign')).toBeOnTheScreen();
    await fireEvent.press(screen.getByLabelText('Delete transfer tr-1'));
    expect(onSoftDeleteTransfer).toHaveBeenCalledWith('tr-1');
  });

  it('renders EnvelopeSummaryCard with period labels, conditional Split Salary, and action callbacks (AC-2)', async () => {
    const onPressSplitSalary = jest.fn();
    const onPressTransfer = jest.fn();
    const onPressSplitRules = jest.fn();

    await render(
      <EnvelopeSummaryCard
        periodLabel="December 2026"
        rangeLabel="Dec 15 to Jan 14"
        budgetResetDay={15}
        selectedOffset={0}
        cycleDaysRemaining={1}
        leftInEnvelopesCents={40_000}
        readyToAssignCents={15_000}
        periodSpentCents={10_000}
        currencyCode="USD"
        onPressSplitSalary={onPressSplitSalary}
        onPressTransfer={onPressTransfer}
        onPressSplitRules={onPressSplitRules}
      />,
    );

    expect(screen.getByText('December 2026 (Dec 15 to Jan 14)')).toBeOnTheScreen();
    expect(screen.getByText('1 day left')).toBeOnTheScreen();
    expect(screen.getByText('Left in Envelopes')).toBeOnTheScreen();
    expect(screen.getByText('$400.00')).toBeOnTheScreen();
    expect(screen.getByText('Ready to Assign')).toBeOnTheScreen();
    expect(screen.getByText('$150.00')).toBeOnTheScreen();
    expect(screen.getByText('$100.00 spent this period')).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: 'Split Salary' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Transfer' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Split Rules' }));
    expect(onPressSplitSalary).toHaveBeenCalledTimes(1);
    expect(onPressTransfer).toHaveBeenCalledTimes(1);
    expect(onPressSplitRules).toHaveBeenCalledTimes(1);
  });

  it('hides Split Salary when Ready to Assign is zero and shows Period ended for past periods (AC-2)', async () => {
    await render(
      <EnvelopeSummaryCard
        periodLabel="November 2026"
        rangeLabel="Nov 1 to Nov 30"
        budgetResetDay={1}
        selectedOffset={-1}
        cycleDaysRemaining={0}
        leftInEnvelopesCents={-2_500}
        readyToAssignCents={0}
        periodSpentCents={12_500}
        currencyCode="USD"
        onPressSplitSalary={jest.fn()}
        onPressTransfer={jest.fn()}
      />,
    );

    expect(screen.getByText('November 2026')).toBeOnTheScreen();
    expect(screen.getByText('Period ended')).toBeOnTheScreen();
    expect(screen.getByText('-$25.00')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Split Salary' })).toBeNull();
  });

  it('renders EnvelopeCategoryCard 80%+ used warning, carried over, split %, and Cover CTA (AC-3)', async () => {
    const onPress = jest.fn();
    const onPressCover = jest.fn();
    const category = {
      id: 'cat-1',
      householdId: 'hh-1',
      name: 'Groceries',
      kind: 'expense' as const,
      icon: '🛒',
      colorToken: '#3B28CC',
      isDefault: true,
      isLoanEnvelope: false,
      sortOrder: 0,
      createdAtMs: 1000,
      updatedAtMs: 1000,
      deletedAtMs: null,
    };

    const { rerender } = await render(
      <EnvelopeCategoryCard
        currencyCode="USD"
        onPress={onPress}
        onPressCover={onPressCover}
        item={{
          category,
          splitBasisPoints: 2500,
          carriedOverCents: 2_000,
          fundedCents: 8_000,
          transfersInCents: 0,
          transfersOutCents: 0,
          transfersNetCents: 0,
          spentCents: 8_500,
          availableCents: 1_500,
          needsCover: false,
          isLoanEnvelope: false,
        }}
      />,
    );

    expect(screen.getByText('80%+ used')).toBeOnTheScreen();
    expect(screen.getByText('$15.00 left')).toBeOnTheScreen();
    expect(screen.getByText('$85.00 spent · 25% split')).toBeOnTheScreen();
    expect(screen.getByText('Carried over: $20.00')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: /Groceries envelope/ }));
    expect(onPress).toHaveBeenCalledTimes(1);

    await rerender(
      <EnvelopeCategoryCard
        currencyCode="USD"
        onPress={onPress}
        onPressCover={onPressCover}
        item={{
          category,
          splitBasisPoints: 0,
          carriedOverCents: 0,
          fundedCents: 5_000,
          transfersInCents: 0,
          transfersOutCents: 0,
          transfersNetCents: 0,
          spentCents: 7_500,
          availableCents: -2_500,
          needsCover: true,
          isLoanEnvelope: false,
        }}
      />,
    );

    expect(screen.getByText('Needs Cover')).toBeOnTheScreen();
    expect(screen.getByText('$25.00 over')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Cover Groceries' }));
    expect(onPressCover).toHaveBeenCalledTimes(1);
  });

  it('renders BudgetDetailSheet envelope breakdown, Transfer CTA, empty expenses, and omits legacy buttons (AC-4)', async () => {
    const onOpenTransfer = jest.fn();
    const cat1 = {
      id: 'cat-1',
      householdId: 'hh-1',
      name: 'Groceries',
      kind: 'expense' as const,
      icon: '🛒',
      colorToken: '#3B28CC',
      isDefault: true,
      isLoanEnvelope: false,
      sortOrder: 0,
      createdAtMs: 1000,
      updatedAtMs: 1000,
      deletedAtMs: null,
    };

    await render(
      <BudgetDetailSheet
        visible
        transactions={[]}
        currentDate={{ year: 2026, month: 12, day: 18 }}
        currencyCode="USD"
        envelopeItem={{
          category: cat1,
          splitBasisPoints: 5000,
          carriedOverCents: 1_000,
          fundedCents: 10_000,
          transfersInCents: 2_000,
          transfersOutCents: 0,
          transfersNetCents: 2_000,
          spentCents: 5_000,
          availableCents: 8_000,
          needsCover: false,
          isLoanEnvelope: false,
        }}
        onOpenTransfer={onOpenTransfer}
        onClose={jest.fn()}
      />,
    );

    expect(screen.getByText('Envelope details')).toBeOnTheScreen();
    expect(screen.getByText('Available: $80.00')).toBeOnTheScreen();
    expect(
      screen.getByText(/Carried over \$10\.00 ·\s*Funded \$100\.00 · Transfers\s*\$20\.00/),
    ).toBeOnTheScreen();
    expect(screen.getByText('No expenses in this envelope yet')).toBeOnTheScreen();
    expect(screen.queryByText('Edit Limit')).toBeNull();
    expect(screen.queryByText('Delete budget')).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: 'Transfer' }));
    expect(onOpenTransfer).toHaveBeenCalledWith('cat-1');
  });
});
