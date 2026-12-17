import { RefreshControl, View } from 'react-native';

import { AppText, Button, Card, Screen } from '@/components/ui';
import { useTabBarClearance } from '@/components/navigation/HearthTabBar';
import { LoanCard } from '@/features/loans/components/LoanCard';
import { LoanDetailSheet } from '@/features/loans/components/LoanDetailSheet';
import { LoanFormModal } from '@/features/loans/components/LoanFormModal';
import { LoanSummaryCard } from '@/features/loans/components/LoanSummaryCard';
import { useLoansDashboard } from '@/features/loans/use-loans-dashboard';
import { useTrackTabFocusPerf } from '@/lib/interaction-perf';
import { colors, spacing } from '@/theme/tokens';

/**
 * Live `Loans & Debt` tab screen backed by local SQLite snapshots,
 * sequential CRUD modals, and `QuickAddSheet` `Loan Payment` mode.
 */
export default function LoansScreen() {
  useTrackTabFocusPerf('loans');
  const tabBarClearance = useTabBarClearance();
  const {
    loadState,
    snapshot,
    error,
    refreshing,
    currentDate,
    modalState,
    detailSnapshot,
    editingLoanItem,
    formError,
    isSubmitting,
    refresh,
    retry,
    openCreateForm,
    openDetail,
    openEditFromDetail,
    openLogPayment,
    closeModal,
    saveLoan,
    deleteLoan,
  } = useLoansDashboard();

  if (loadState === 'loading') {
    return (
      <Screen
        edges={['top']}
        contentContainerStyle={{ paddingBottom: tabBarClearance, gap: spacing.lg }}
      >
        <View style={{ paddingTop: spacing.sm, gap: spacing.xs }}>
          <AppText variant="title">Loans & Debt</AppText>
          <AppText variant="meta" tone="secondary">
            Loading household loans...
          </AppText>
        </View>
        <Card style={{ height: 128, backgroundColor: colors.surfaceMuted }}>
          <View />
        </Card>
        <Card style={{ height: 148, backgroundColor: colors.surfaceMuted }}>
          <View />
        </Card>
      </Screen>
    );
  }

  if (loadState === 'error') {
    return (
      <Screen
        edges={['top']}
        contentContainerStyle={{ paddingBottom: tabBarClearance, gap: spacing.lg }}
      >
        <View style={{ paddingTop: spacing.sm }}>
          <AppText variant="title">Loans & Debt</AppText>
        </View>
        <Card style={{ gap: spacing.md }}>
          <AppText variant="sectionHeading" tone="expense">
            Unable to load loans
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
          <AppText variant="title">Loans & Debt</AppText>
        </View>
        <Card style={{ gap: spacing.sm }}>
          <AppText variant="sectionHeading">No household set up yet</AppText>
          <AppText variant="body" tone="secondary">
            Create or join a household first to track loans and debt payments.
          </AppText>
        </Card>
      </Screen>
    );
  }

  return (
    <>
      <Screen
        scroll
        edges={['top']}
        contentContainerStyle={{ paddingBottom: tabBarClearance, gap: spacing.lg }}
        scrollProps={{
          refreshControl: <RefreshControl refreshing={refreshing} onRefresh={refresh} />,
        }}
      >
        <View
          style={{
            paddingTop: spacing.sm,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: spacing.sm,
            minHeight: spacing.screenHeaderMinHeight,
          }}
        >
          <AppText variant="title">Loans & Debt</AppText>
          <Button variant="pill" label="+ Add Loan" onPress={openCreateForm} />
        </View>

        <LoanSummaryCard
          summary={snapshot.summary}
          currencyCode={snapshot.household.baseCurrency}
        />

        {snapshot.loans.length === 0 ? (
          <Card padding="default" style={{ gap: spacing.md }}>
            <AppText variant="sectionHeading">No loans tracked yet</AppText>
            <AppText variant="body" tone="secondary">
              Add a car loan, mortgage, or student loan to track remaining principal and due dates.
            </AppText>
            <Button
              variant="primary"
              label="Add your first loan"
              onPress={openCreateForm}
            />
          </Card>
        ) : (
          <View style={{ gap: spacing.md }}>
            {snapshot.loans.map((item) => (
              <LoanCard
                key={item.loan.id}
                item={item}
                currencyCode={snapshot.household.baseCurrency}
                currentDate={currentDate}
                onPressCard={openDetail}
                onLogPayment={openLogPayment}
              />
            ))}
          </View>
        )}
      </Screen>

      <LoanDetailSheet
        visible={modalState.type === 'detail'}
        detail={detailSnapshot}
        currentDate={currentDate}
        isSubmitting={isSubmitting}
        onLogPayment={openLogPayment}
        onEdit={openEditFromDetail}
        onDelete={deleteLoan}
        onClose={closeModal}
      />

      <LoanFormModal
        visible={modalState.type === 'form'}
        mode={modalState.type === 'form' ? modalState.mode : 'create'}
        editingItem={editingLoanItem}
        currencyCode={snapshot.household.baseCurrency}
        error={formError}
        isSubmitting={isSubmitting}
        onSave={saveLoan}
        onClose={closeModal}
      />
    </>
  );
}
