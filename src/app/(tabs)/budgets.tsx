import { useRouter, type Href } from 'expo-router';
import { useState } from 'react';
import { Modal, Pressable, RefreshControl, View } from 'react-native';

import { useTabBarClearance } from '@/components/navigation/HearthTabBar';
import {
  AppText,
  Button,
  Card,
  Icon,
  IconButton,
  PeriodPickerSheet,
  Screen,
  ScreenHeader,
} from '@/components/ui';
import { BudgetAlertBanner } from '@/features/budgets/components/BudgetAlertBanner';
import { BudgetDetailSheet } from '@/features/budgets/components/BudgetDetailSheet';
import { CategoryFormModal } from '@/features/budgets/components/CategoryFormModal';
import { useBudgetsDashboard } from '@/features/budgets/use-budgets-dashboard';
import { EnvelopeCategoryCard } from '@/features/envelopes/components/EnvelopeCategoryCard';
import { EnvelopeSummaryCard } from '@/features/envelopes/components/EnvelopeSummaryCard';
import { EnvelopeTransferSheet } from '@/features/envelopes/components/EnvelopeTransferSheet';
import { SalarySplitSheet } from '@/features/envelopes/components/SalarySplitSheet';
import { SplitRulesSheet } from '@/features/envelopes/components/SplitRulesSheet';
import { formatCurrencyCents } from '@/lib/currency';
import { useTrackTabFocusPerf } from '@/lib/interaction-perf';
import { colors, radii, shadows, spacing } from '@/theme/tokens';

/**
 * Live `Envelopes` tab screen backed by `getEnvelopeSnapshot`,
 * envelope threshold alerts, and sequential envelope/category modals.
 */
export default function BudgetsScreen() {
  useTrackTabFocusPerf('budgets');
  const router = useRouter();
  const tabBarClearance = useTabBarClearance();
  const [isOverflowOpen, setIsOverflowOpen] = useState(false);
  const {
    loadState,
    envelopeSnapshot,
    alertBanner,
    actorMember,
    error,
    refreshing,
    currentDate,
    modalState,
    detailEnvelope,
    detailTransactions,
    categoryFormError,
    isSubmitting,
    refresh,
    retry,
    setSelectedPeriodOffset,
    openPeriodPicker,
    openDetail,
    openCategoryForm,
    openEditCategoryForm,
    openSalarySplit,
    openEnvelopeTransfer,
    openSplitRules,
    softDeleteTransfer,
    closeModal,
    dismissAlertBanner,
    saveCategory,
  } = useBudgetsDashboard();

  if (loadState === 'loading') {
    return (
      <Screen
        edges={['top']}
        contentContainerStyle={{ paddingBottom: tabBarClearance, gap: spacing.lg }}
      >
        <View style={{ paddingTop: spacing.sm, gap: spacing.xs }}>
          <AppText variant="title">Envelopes</AppText>
          <AppText variant="meta" tone="secondary">
            Loading envelope balances...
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
          <AppText variant="title">Envelopes</AppText>
        </View>
        <Card style={{ gap: spacing.md }}>
          <AppText variant="sectionHeading" tone="expense">
            Unable to load envelopes
          </AppText>
          <AppText variant="body" tone="secondary">
            {error?.message ?? 'An unexpected storage error occurred.'}
          </AppText>
          <Button label="Retry" variant="primary" onPress={retry} />
        </Card>
      </Screen>
    );
  }

  if (!envelopeSnapshot) {
    return (
      <Screen
        edges={['top']}
        contentContainerStyle={{ paddingBottom: tabBarClearance, gap: spacing.lg }}
      >
        <View style={{ paddingTop: spacing.sm }}>
          <AppText variant="title">Envelopes</AppText>
        </View>
        <Card style={{ gap: spacing.md }}>
          <AppText variant="sectionHeading">No household set up yet</AppText>
          <AppText variant="body" tone="secondary">
            Create or join a family household to split income into envelopes and track shared
            spending.
          </AppText>
        </Card>
      </Screen>
    );
  }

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
      <ScreenHeader
        title="Envelopes"
        left={{
          icon: 'menu',
          onPress: () => router.push('/family-hub' as Href),
          accessibilityLabel: 'Open Family Hub',
          testID: 'envelopes-menu-button',
        }}
        right={{
          icon: 'moreVertical',
          onPress: () => setIsOverflowOpen(true),
          accessibilityLabel: 'Envelope options',
          testID: 'envelopes-overflow-button',
        }}
      />

      {alertBanner ? (
        <BudgetAlertBanner banner={alertBanner} onDismiss={dismissAlertBanner} />
      ) : null}

      <EnvelopeSummaryCard
        periodLabel={envelopeSnapshot.selectedPeriod.label}
        rangeLabel={envelopeSnapshot.selectedPeriod.rangeLabel}
        budgetResetDay={envelopeSnapshot.household.budgetResetDay}
        selectedOffset={envelopeSnapshot.selectedOffset}
        cycleDaysRemaining={envelopeSnapshot.cycleDaysRemaining}
        leftInEnvelopesCents={envelopeSnapshot.leftInEnvelopesCents}
        readyToAssignCents={envelopeSnapshot.readyToAssignCents}
        periodSpentCents={envelopeSnapshot.periodSpentCents}
        currencyCode={envelopeSnapshot.household.baseCurrency}
        onPressSplitSalary={openSalarySplit}
        onPressTransfer={() => openEnvelopeTransfer(undefined, undefined)}
      />

      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: spacing.sm,
        }}
      >
        <AppText variant="sectionHeading">Envelopes</AppText>
        <Pressable
          onPress={openCategoryForm}
          accessibilityRole="button"
          accessibilityLabel="New Envelope"
          testID="envelopes-new-button"
          style={{
            minHeight: spacing.minTouch,
            minWidth: spacing.minTouch,
            paddingHorizontal: spacing.sm,
            justifyContent: 'center',
            alignItems: 'flex-end',
          }}
        >
          <AppText variant="meta" weight="semibold" tone="brand">
            + New Envelope
          </AppText>
        </Pressable>
      </View>

      {envelopeSnapshot.envelopes.length === 0 ? (
        <Card style={{ gap: spacing.md }}>
          <AppText variant="sectionHeading">No envelopes yet</AppText>
          <AppText variant="body" tone="secondary">
            Create an expense envelope or split incoming salary to start tracking your household
            spending.
          </AppText>
          <Button label="Create envelope" variant="primary" onPress={openCategoryForm} />
        </Card>
      ) : (
        <View style={{ gap: spacing.md }}>
          {envelopeSnapshot.envelopes.map((item) => (
            <EnvelopeCategoryCard
              key={item.category.id}
              item={item}
              currencyCode={envelopeSnapshot.household.baseCurrency}
              onPress={() => openDetail(item.category.id)}
              onPressCover={
                item.needsCover
                  ? () => openEnvelopeTransfer(null, item.category.id)
                  : undefined
              }
            />
          ))}
        </View>
      )}

      {envelopeSnapshot.unassignedSpentCents > 0 ? (
        <Card style={{ gap: spacing.xs }}>
          <AppText variant="sectionHeading">Unassigned Spending</AppText>
          <AppText variant="body" tone="secondary" tabular>
            {formatCurrencyCents(
              envelopeSnapshot.unassignedSpentCents,
              envelopeSnapshot.household.baseCurrency,
            )}{' '}
            spent in deleted or uncategorized categories this period.
          </AppText>
        </Card>
      ) : null}

      <PeriodPickerSheet
        visible={modalState.type === 'period_picker'}
        periods={envelopeSnapshot.periods}
        selectedOffset={envelopeSnapshot.selectedOffset}
        budgetResetDay={envelopeSnapshot.household.budgetResetDay}
        onSelect={setSelectedPeriodOffset}
        onClose={closeModal}
      />

      <BudgetDetailSheet
        visible={modalState.type === 'detail'}
        envelopeItem={detailEnvelope}
        transactions={detailTransactions}
        currentDate={currentDate}
        currencyCode={envelopeSnapshot.household.baseCurrency}
        onEditEnvelope={openEditCategoryForm}
        envelopeTransfers={
          detailEnvelope
            ? envelopeSnapshot.recentTransfers.filter(
                (t) =>
                  t.transfer.fromCategoryId === detailEnvelope.category.id ||
                  t.transfer.toCategoryId === detailEnvelope.category.id,
              )
            : []
        }
        onSoftDeleteTransfer={softDeleteTransfer}
        onOpenTransfer={(categoryId) => openEnvelopeTransfer(undefined, categoryId)}
        onClose={closeModal}
      />

      {actorMember ? (
        <SalarySplitSheet
          visible={modalState.type === 'salary_split'}
          householdId={envelopeSnapshot.household.id}
          actorMemberId={actorMember.id}
          currencyCode={envelopeSnapshot.household.baseCurrency}
          baseCents={Math.max(0, envelopeSnapshot.readyToAssignCents)}
          onClose={closeModal}
        />
      ) : null}

      {actorMember ? (
        <EnvelopeTransferSheet
          visible={modalState.type === 'envelope_transfer'}
          householdId={envelopeSnapshot.household.id}
          actorMemberId={actorMember.id}
          currencyCode={envelopeSnapshot.household.baseCurrency}
          envelopes={envelopeSnapshot.envelopes}
          readyToAssignCents={envelopeSnapshot.readyToAssignCents}
          initialFromCategoryId={
            modalState.type === 'envelope_transfer' ? modalState.initialFromCategoryId : undefined
          }
          initialToCategoryId={
            modalState.type === 'envelope_transfer' ? modalState.initialToCategoryId : undefined
          }
          onClose={closeModal}
        />
      ) : null}

      {actorMember ? (
        <SplitRulesSheet
          visible={modalState.type === 'split_rules'}
          householdId={envelopeSnapshot.household.id}
          actorMemberId={actorMember.id}
          actorRole={actorMember.role}
          envelopes={envelopeSnapshot.envelopes}
          activeLoanEnvelopeCategoryId={envelopeSnapshot.activeLoanEnvelopeCategoryId}
          onClose={closeModal}
        />
      ) : null}

      <CategoryFormModal
        visible={modalState.type === 'category_form'}
        mode={modalState.type === 'category_form' ? modalState.mode : 'create'}
        initialValues={
          modalState.type === 'category_form'
            ? {
                name: modalState.initialName,
                icon: modalState.initialIcon,
                colorToken: modalState.initialColorToken,
              }
            : undefined
        }
        error={categoryFormError}
        isSubmitting={isSubmitting}
        onSave={(input) => {
          saveCategory(input);
        }}
        onClose={closeModal}
      />

      <Modal
        visible={isOverflowOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setIsOverflowOpen(false)}
      >
        <View
          style={{
            flex: 1,
            backgroundColor: colors.scrim,
            justifyContent: 'center',
            padding: spacing.lg,
          }}
        >
          <Pressable
            accessibilityLabel="Close envelope options"
            onPress={() => setIsOverflowOpen(false)}
            style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }}
          />
          <Card
            testID="envelopes-overflow-menu"
            style={{
              backgroundColor: colors.bgCard,
              borderRadius: radii.card,
              padding: spacing.lg,
              gap: spacing.sm,
              boxShadow: shadows.sheet,
            }}
          >
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: spacing.xs,
              }}
            >
              <AppText variant="sectionHeading">Envelope Options</AppText>
              <IconButton
                icon="close"
                variant="ghost"
                accessibilityLabel="Close envelope options"
                onPress={() => setIsOverflowOpen(false)}
              />
            </View>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Period Picker, ${envelopeSnapshot.selectedPeriod.label}`}
              testID="envelopes-menu-period-picker"
              onPress={() => {
                setIsOverflowOpen(false);
                openPeriodPicker();
              }}
              style={{
                minHeight: spacing.minTouch,
                paddingHorizontal: spacing.md,
                paddingVertical: spacing.sm,
                borderRadius: radii.pillCard,
                borderWidth: 1,
                borderColor: colors.borderSubtle,
                backgroundColor: colors.bgCanvas,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: spacing.md,
              }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flex: 1, minWidth: 0 }}>
                <Icon name="calendar" size={20} color={colors.brand} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <AppText variant="body" weight="semibold" numberOfLines={1}>
                    Period Picker
                  </AppText>
                  <AppText variant="caption" tone="secondary" numberOfLines={1}>
                    {envelopeSnapshot.household.budgetResetDay > 1
                      ? `${envelopeSnapshot.selectedPeriod.label} · ${envelopeSnapshot.selectedPeriod.rangeLabel}`
                      : envelopeSnapshot.selectedPeriod.label}
                  </AppText>
                </View>
              </View>
              <Icon name="chevronRight" size={18} color={colors.textSecondary} />
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Split Rules"
              testID="envelopes-menu-split-rules"
              onPress={() => {
                setIsOverflowOpen(false);
                openSplitRules();
              }}
              style={{
                minHeight: spacing.minTouch,
                paddingHorizontal: spacing.md,
                paddingVertical: spacing.sm,
                borderRadius: radii.pillCard,
                borderWidth: 1,
                borderColor: colors.borderSubtle,
                backgroundColor: colors.bgCanvas,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: spacing.md,
              }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flex: 1, minWidth: 0 }}>
                <Icon name="slidersHorizontal" size={20} color={colors.brand} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <AppText variant="body" weight="semibold" numberOfLines={1}>
                    Split Rules
                  </AppText>
                  <AppText variant="caption" tone="secondary" numberOfLines={1}>
                    Configure default salary split percentages
                  </AppText>
                </View>
              </View>
              <Icon name="chevronRight" size={18} color={colors.textSecondary} />
            </Pressable>
          </Card>
        </View>
      </Modal>
    </Screen>
  );
}
