import { useMemo } from 'react';
import { Pressable, RefreshControl, View } from 'react-native';

import { AppText, Button, Card, Icon, PeriodPickerSheet, Screen } from '@/components/ui';
import { useTabBarClearance } from '@/components/navigation/HearthTabBar';
import { BudgetAlertBanner } from '@/features/budgets/components/BudgetAlertBanner';
import { BudgetCategoryCard } from '@/features/budgets/components/BudgetCategoryCard';
import { BudgetDetailSheet } from '@/features/budgets/components/BudgetDetailSheet';
import { BudgetFormSheet } from '@/features/budgets/components/BudgetFormSheet';
import { BudgetSummaryCard } from '@/features/budgets/components/BudgetSummaryCard';
import { CategoryFormModal } from '@/features/budgets/components/CategoryFormModal';
import { UnbudgetedSpendingSection } from '@/features/budgets/components/UnbudgetedSpendingSection';
import { useBudgetsDashboard } from '@/features/budgets/use-budgets-dashboard';
import { EnvelopeTransferSheet } from '@/features/envelopes/components/EnvelopeTransferSheet';
import { SalarySplitSheet } from '@/features/envelopes/components/SalarySplitSheet';
import { SplitRulesSheet } from '@/features/envelopes/components/SplitRulesSheet';
import { formatCurrencyCents } from '@/lib/currency';
import { useTrackTabFocusPerf } from '@/lib/interaction-perf';
import { colors, radii, spacing } from '@/theme/tokens';

/**
 * Live `Monthly Budgets` tab screen backed by local SQLite snapshots,
 * threshold alerts, sequential CRUD modals, and previous-month copy.
 */
export default function BudgetsScreen() {
  useTrackTabFocusPerf('budgets');
  const tabBarClearance = useTabBarClearance();
  const {
    loadState,
    snapshot,
    envelopeSnapshot,
    actorMember,
    error,
    refreshing,
    currentDate,
    modalState,
    detailTransactions,
    detailBudget,
    formError,
    categoryFormError,
    isSubmitting,
    refresh,
    retry,
    setSelectedPeriodOffset,
    openPeriodPicker,
    openDetail,
    openCreateForm,
    openEditForm,
    openCategoryForm,
    closeCategoryForm,
    openSalarySplit,
    openEnvelopeTransfer,
    openSplitRules,
    softDeleteTransfer,
    closeModal,
    saveBudget,
    deleteBudget,
    copyFromLastMonth,
    dismissAlertBanner,
    saveCategory,
  } = useBudgetsDashboard();

  const budgetedCategoryIds = useMemo(
    () => new Set(snapshot?.budgetItems.map((item) => item.category.id) ?? []),
    [snapshot?.budgetItems],
  );

  const envelopeByCategoryId = useMemo(() => {
    const map = new Map<string, NonNullable<typeof envelopeSnapshot>['envelopes'][number]>();
    for (const env of envelopeSnapshot?.envelopes ?? []) {
      map.set(env.category.id, env);
    }
    return map;
  }, [envelopeSnapshot]);

  if (loadState === 'loading') {
    return (
      <Screen
        edges={['top']}
        contentContainerStyle={{ paddingBottom: tabBarClearance, gap: spacing.lg }}
      >
        <View style={{ paddingTop: spacing.sm, gap: spacing.xs }}>
          <AppText variant="title">Monthly Budgets</AppText>
          <AppText variant="meta" tone="secondary">
            Loading category spending caps...
          </AppText>
        </View>
        <Card style={{ height: 112, backgroundColor: colors.surfaceMuted }}>
          <View />
        </Card>
        <Card style={{ height: 96, backgroundColor: colors.surfaceMuted }}>
          <View />
        </Card>
        <Card style={{ height: 96, backgroundColor: colors.surfaceMuted }}>
          <View />
        </Card>
      </Screen>
    );
  }

  if (loadState === 'error' || loadState === 'validation_error') {
    return (
      <Screen
        edges={['top']}
        contentContainerStyle={{ paddingBottom: tabBarClearance, gap: spacing.lg }}
      >
        <View style={{ paddingTop: spacing.sm }}>
          <AppText variant="title">Monthly Budgets</AppText>
        </View>
        <Card style={{ gap: spacing.md }}>
          <AppText variant="sectionHeading" tone="expense">
            Unable to load budgets
          </AppText>
          <AppText variant="body" tone="secondary">
            {error?.message ?? 'An unexpected storage error occurred.'}
          </AppText>
          <Button label="Retry" variant="primary" onPress={retry} />
        </Card>
      </Screen>
    );
  }

  if (!snapshot) {
    return (
      <Screen
        edges={['top']}
        contentContainerStyle={{ paddingBottom: tabBarClearance, gap: spacing.lg }}
      >
        <View style={{ paddingTop: spacing.sm }}>
          <AppText variant="title">Monthly Budgets</AppText>
        </View>
        <Card style={{ gap: spacing.md }}>
          <AppText variant="sectionHeading">No household set up yet</AppText>
          <AppText variant="body" tone="secondary">
            Create or join a family household to set monthly category budgets and track shared
            spending.
          </AppText>
        </Card>
      </Screen>
    );
  }

  const copyHeaderLabel =
    snapshot.copyableFromPrevCount === 1
      ? 'Copy 1 from last month'
      : `Copy ${snapshot.copyableFromPrevCount} from last month`;

  return (
    <Screen
      scroll
      edges={['top']}
      contentContainerStyle={{ paddingBottom: tabBarClearance, gap: spacing.md }}
      scrollProps={{
        refreshControl: (
          <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.brand} />
        ),
      }}
    >
      <View
        style={{
          paddingTop: spacing.sm,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: spacing.sm,
          flexWrap: 'wrap',
          minHeight: spacing.screenHeaderMinHeight,
        }}
      >
        <View style={{ flex: 1, minWidth: 0, gap: spacing.xs }}>
          <AppText variant="title">Monthly Budgets</AppText>
          <Pressable
            onPress={openPeriodPicker}
            accessibilityRole="button"
            accessibilityLabel={`Select billing period, currently ${snapshot.selectedPeriod.label}`}
            style={{
              alignSelf: 'flex-start',
              minHeight: spacing.minTouch,
              paddingHorizontal: spacing.md,
              borderRadius: radii.full,
              backgroundColor: colors.bgCard,
              borderWidth: 1,
              borderColor: colors.borderSubtle,
              flexDirection: 'row',
              alignItems: 'center',
              gap: spacing.xs,
            }}
          >
            <AppText variant="meta" weight="semibold" numberOfLines={1}>
              {snapshot.household.budgetResetDay > 1
                ? `${snapshot.selectedPeriod.label} · ${snapshot.selectedPeriod.rangeLabel}`
                : snapshot.selectedPeriod.label}
            </AppText>
            <Icon name="chevronDown" size={16} color={colors.textSecondary} />
          </Pressable>
        </View>

        <Pressable
          onPress={() => openCreateForm(null)}
          accessibilityRole="button"
          accessibilityLabel="New Budget"
          style={{
            minHeight: spacing.minTouch,
            minWidth: spacing.minTouch,
            paddingHorizontal: spacing.md,
            borderRadius: radii.full,
            backgroundColor: colors.brand,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: spacing.xs,
          }}
        >
          <Icon name="plus" size={16} color={colors.textInverse} />
          <AppText variant="caption" weight="bold" tone="inverse">
            + New Budget
          </AppText>
        </Pressable>
      </View>

      {snapshot.alertBanner ? (
        <BudgetAlertBanner banner={snapshot.alertBanner} onDismiss={dismissAlertBanner} />
      ) : null}

      <BudgetSummaryCard
        periodLabel={snapshot.selectedPeriod.label}
        rangeLabel={snapshot.selectedPeriod.rangeLabel}
        budgetResetDay={snapshot.household.budgetResetDay}
        selectedOffset={snapshot.selectedOffset}
        cycleDaysRemaining={snapshot.cycleDaysRemaining}
        budgetedSpentCents={snapshot.budgetedSpentCents}
        totalAllocatedCents={snapshot.totalAllocatedCents}
        progressRatio={snapshot.summaryProgressRatio}
        currencyCode={snapshot.household.baseCurrency}
      />

      {envelopeSnapshot ? (
        <Card style={{ gap: spacing.sm }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <View style={{ gap: 2 }}>
              <AppText variant="caption" tone="secondary">
                Ready to Assign
              </AppText>
              <AppText variant="pillStat" tabular tone="brand">
                {formatCurrencyCents(
                  envelopeSnapshot.readyToAssignCents,
                  snapshot.household.baseCurrency,
                )}
              </AppText>
            </View>
            <View style={{ alignItems: 'flex-end', gap: 2 }}>
              <AppText variant="caption" tone="secondary">
                Left in Envelopes
              </AppText>
              <AppText variant="pillStat" tabular>
                {formatCurrencyCents(
                  envelopeSnapshot.leftInEnvelopesCents,
                  snapshot.household.baseCurrency,
                )}
              </AppText>
            </View>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
            {envelopeSnapshot.readyToAssignCents > 0 && openSalarySplit ? (
              <Button
                label="Split Salary"
                variant="primary"
                onPress={openSalarySplit}
                style={{ flexGrow: 1 }}
              />
            ) : null}
            {openEnvelopeTransfer ? (
              <Button
                label="Transfer"
                variant="secondary"
                onPress={() => openEnvelopeTransfer(undefined, undefined)}
                style={{ flexGrow: 1 }}
              />
            ) : null}
            {openSplitRules ? (
              <Button
                label="Split Rules"
                variant="soft"
                onPress={openSplitRules}
                style={{ flexGrow: 1 }}
              />
            ) : null}
          </View>
        </Card>
      ) : null}

      {snapshot.budgetItems.length > 0 && snapshot.copyableFromPrevCount > 0 ? (
        <Pressable
          onPress={copyFromLastMonth}
          accessibilityRole="button"
          accessibilityLabel={copyHeaderLabel}
          style={{
            alignSelf: 'flex-start',
            minHeight: spacing.minTouch,
            paddingHorizontal: spacing.md,
            borderRadius: radii.full,
            backgroundColor: colors.brandTint,
            borderWidth: 1,
            borderColor: colors.brandTintBorder,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <AppText variant="caption" weight="bold" tone="brand">
            {copyHeaderLabel}
          </AppText>
        </Pressable>
      ) : null}

      {snapshot.budgetItems.length === 0 ? (
        <Card style={{ gap: spacing.md, alignItems: 'flex-start' }}>
          <AppText variant="sectionHeading">No budgets for {snapshot.selectedPeriod.label}</AppText>
          <AppText variant="body" tone="secondary">
            Set spending limits per category so your family catches overspending early.
          </AppText>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, width: '100%' }}>
            {snapshot.copyableFromPrevCount > 0 ? (
              <Button
                label="Copy from last month"
                variant="primary"
                onPress={copyFromLastMonth}
                style={{ flexGrow: 1 }}
              />
            ) : null}
            <Button
              label="Create a budget"
              variant={snapshot.copyableFromPrevCount > 0 ? 'secondary' : 'primary'}
              onPress={() => openCreateForm(null)}
              style={{ flexGrow: 1 }}
            />
          </View>
        </Card>
      ) : (
        <View style={{ gap: spacing.sm }}>
          {snapshot.budgetItems.map((item) => (
            <BudgetCategoryCard
              key={item.budget.id}
              item={item}
              currencyCode={snapshot.household.baseCurrency}
              envelopeItem={envelopeByCategoryId.get(item.category.id) ?? null}
              onPressCover={
                openEnvelopeTransfer
                  ? () => openEnvelopeTransfer(undefined, item.category.id)
                  : undefined
              }
              onPress={() => openDetail(item.budget.id)}
            />
          ))}
        </View>
      )}

      {envelopeSnapshot && envelopeSnapshot.unassignedSpentCents > 0 ? (
        <Card style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <View style={{ flex: 1, gap: 2 }}>
            <AppText variant="body" weight="semibold">
              Unassigned Spending
            </AppText>
            <AppText variant="caption" tone="secondary">
              Outflows without an active envelope
            </AppText>
          </View>
          <AppText variant="meta" weight="semibold" tone="expense" tabular>
            {formatCurrencyCents(
              envelopeSnapshot.unassignedSpentCents,
              snapshot.household.baseCurrency,
            )}
          </AppText>
        </Card>
      ) : null}

      <UnbudgetedSpendingSection
        items={snapshot.unbudgetedItems}
        currencyCode={snapshot.household.baseCurrency}
        onSetBudget={(categoryId) => openCreateForm(categoryId)}
      />

      <PeriodPickerSheet
        visible={modalState.type === 'period_picker'}
        periods={snapshot.periods}
        selectedOffset={snapshot.selectedOffset}
        budgetResetDay={snapshot.household.budgetResetDay}
        onSelect={setSelectedPeriodOffset}
        onClose={closeModal}
      />

      <BudgetDetailSheet
        visible={modalState.type === 'detail' && detailBudget !== null}
        item={detailBudget}
        transactions={detailTransactions}
        currentDate={currentDate}
        currencyCode={snapshot.household.baseCurrency}
        isSubmitting={isSubmitting}
        envelopeItem={
          detailBudget ? (envelopeByCategoryId.get(detailBudget.category.id) ?? null) : null
        }
        envelopeTransfers={
          detailBudget && envelopeSnapshot
            ? envelopeSnapshot.recentTransfers.filter(
                (tr) =>
                  tr.transfer.fromCategoryId === detailBudget.category.id ||
                  tr.transfer.toCategoryId === detailBudget.category.id,
              )
            : []
        }
        onSoftDeleteTransfer={softDeleteTransfer}
        onOpenTransfer={
          openEnvelopeTransfer
            ? (catId) => openEnvelopeTransfer(catId, undefined)
            : undefined
        }
        onEditLimit={openEditForm}
        onDelete={(budgetId) => {
          void deleteBudget(budgetId);
        }}
        onClose={closeModal}
      />

      {envelopeSnapshot && actorMember ? (
        <>
          <SalarySplitSheet
            visible={modalState.type === 'salary_split'}
            householdId={snapshot.household.id}
            actorMemberId={actorMember.id}
            currencyCode={snapshot.household.baseCurrency}
            baseCents={envelopeSnapshot.readyToAssignCents}
            onClose={closeModal}
          />
          <EnvelopeTransferSheet
            visible={modalState.type === 'envelope_transfer'}
            householdId={snapshot.household.id}
            actorMemberId={actorMember.id}
            currencyCode={snapshot.household.baseCurrency}
            envelopes={envelopeSnapshot.envelopes}
            readyToAssignCents={envelopeSnapshot.readyToAssignCents}
            initialFromCategoryId={
              modalState.type === 'envelope_transfer'
                ? modalState.initialFromCategoryId
                : undefined
            }
            initialToCategoryId={
              modalState.type === 'envelope_transfer'
                ? modalState.initialToCategoryId
                : undefined
            }
            onClose={closeModal}
          />
          <SplitRulesSheet
            visible={modalState.type === 'split_rules'}
            householdId={snapshot.household.id}
            actorMemberId={actorMember.id}
            actorRole={actorMember.role}
            envelopes={envelopeSnapshot.envelopes}
            activeLoanEnvelopeCategoryId={envelopeSnapshot.activeLoanEnvelopeCategoryId}
            onClose={closeModal}
          />
        </>
      ) : null}

      <BudgetFormSheet
        visible={modalState.type === 'form'}
        mode={modalState.type === 'form' ? modalState.mode : 'create'}
        categories={snapshot.expenseCategories}
        budgetedCategoryIds={budgetedCategoryIds}
        initialCategoryId={modalState.type === 'form' ? modalState.draftCategoryId : null}
        initialAmountText={modalState.type === 'form' ? modalState.draftAmountText : ''}
        currencyCode={snapshot.household.baseCurrency}
        error={formError}
        isSubmitting={isSubmitting}
        onOpenNewCategory={openCategoryForm}
        onSave={(categoryId, amountText) => {
          void saveBudget(categoryId, amountText);
        }}
        onClose={closeModal}
      />

      <CategoryFormModal
        visible={modalState.type === 'category_form'}
        error={categoryFormError}
        isSubmitting={isSubmitting}
        onSave={(input) => {
          if (modalState.type !== 'category_form') return;
          void saveCategory({
            ...input,
            returnDraftAmountText: modalState.returnDraftAmountText,
          });
        }}
        onClose={closeCategoryForm}
      />
    </Screen>
  );
}
