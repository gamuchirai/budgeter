import { useRouter, type Href } from 'expo-router';
import { useState } from 'react';
import { RefreshControl, View } from 'react-native';

import {
  AppText,
  Button,
  Card,
  Icon,
  PeriodPickerSheet,
  Screen,
  Toast,
} from '@/components/ui';
import { useTabBarClearance } from '@/components/navigation/HearthTabBar';
import { dismissLoanReminder } from '@/features/home/actions';
import { HomeAlertsSheet } from '@/features/home/components/HomeAlertsSheet';
import { HomeHeader } from '@/features/home/components/HomeHeader';
import { LoanReminderBanner } from '@/features/home/components/LoanReminderBanner';
import { RecentTransactionsCard } from '@/features/home/components/RecentTransactionsCard';
import { SafeToSpendCard } from '@/features/home/components/SafeToSpendCard';
import { SummaryPills } from '@/features/home/components/SummaryPills';
import { useHomeDashboard } from '@/features/home/use-home-dashboard';
import { useTrackTabFocusPerf } from '@/lib/interaction-perf';
import { useAppStore } from '@/store/app-store';
import { colors, radii, spacing } from '@/theme/tokens';

function HomeLoadingSkeleton() {
  const tabBarClearance = useTabBarClearance();

  return (
    <Screen
      edges={['top']}
      contentContainerStyle={{ paddingBottom: tabBarClearance, gap: spacing.lg }}
    >
      <View
        testID="home-loading-skeleton"
        style={{ gap: spacing.lg, paddingTop: spacing.sm }}
      >
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <View
            style={{
              width: 140,
              height: 44,
              borderRadius: radii.full,
              backgroundColor: colors.surfaceSubtle,
            }}
          />
          <View
            style={{
              width: 72,
              height: 36,
              borderRadius: radii.full,
              backgroundColor: colors.surfaceSubtle,
            }}
          />
        </View>
        <View
          style={{
            height: 164,
            borderRadius: radii.hero,
            backgroundColor: colors.surfaceSubtle,
          }}
        />
        <View style={{ flexDirection: 'row', gap: spacing.md }}>
          <View
            style={{
              flex: 1,
              height: 80,
              borderRadius: radii.card,
              backgroundColor: colors.surfaceSubtle,
            }}
          />
          <View
            style={{
              flex: 1,
              height: 80,
              borderRadius: radii.card,
              backgroundColor: colors.surfaceSubtle,
            }}
          />
        </View>
        <View
          style={{
            height: 200,
            borderRadius: radii.card,
            backgroundColor: colors.surfaceSubtle,
          }}
        />
      </View>
    </Screen>
  );
}

export default function HomeDashboardScreen() {
  useTrackTabFocusPerf('index');
  const router = useRouter();
  const tabBarClearance = useTabBarClearance();
  const { loadState, snapshot, error, refreshing, refresh, retry } = useHomeDashboard();

  const selectedPeriodOffset = useAppStore((s) => s.selectedPeriodOffset);
  const setSelectedPeriodOffset = useAppStore((s) => s.setSelectedPeriodOffset);
  const openQuickAdd = useAppStore((s) => s.openQuickAdd);
  const openTransactionDetail = useAppStore((s) => s.openTransactionDetail);

  const [isPeriodPickerVisible, setPeriodPickerVisible] = useState(false);
  const [isAlertsVisible, setAlertsVisible] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  if (loadState === 'loading') {
    return <HomeLoadingSkeleton />;
  }

  if (loadState === 'validation_error') {
    return (
      <Screen
        edges={['top']}
        contentContainerStyle={{
          flex: 1,
          justifyContent: 'center',
          paddingBottom: tabBarClearance,
        }}
      >
        <Card testID="home-validation-error" style={{ alignItems: 'center', gap: spacing.md }}>
          <Icon name="alertCircle" size={32} color={colors.coral} />
          <AppText variant="title" style={{ textAlign: 'center' }}>
            Invalid household settings
          </AppText>
          <AppText variant="body" tone="secondary" style={{ textAlign: 'center' }}>
            {error?.message ??
              'Your household budget reset day setting is invalid. Update it in Household Settings or sync a valid configuration.'}
          </AppText>
        </Card>
      </Screen>
    );
  }

  if (loadState === 'error') {
    return (
      <Screen
        edges={['top']}
        contentContainerStyle={{
          flex: 1,
          justifyContent: 'center',
          paddingBottom: tabBarClearance,
        }}
      >
        <Card testID="home-sqlite-error" style={{ alignItems: 'center', gap: spacing.md }}>
          <Icon name="databaseZap" size={32} color={colors.coral} />
          <AppText variant="title" style={{ textAlign: 'center' }}>
            Could not load dashboard
          </AppText>
          <AppText variant="body" tone="secondary" style={{ textAlign: 'center' }}>
            {error?.message ?? 'An unexpected local storage error occurred.'}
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
        contentContainerStyle={{
          flex: 1,
          justifyContent: 'center',
          paddingBottom: tabBarClearance,
        }}
      >
        <Card testID="home-empty-household" style={{ alignItems: 'center', gap: spacing.md }}>
          <Icon name="users" size={32} color={colors.brand} />
          <AppText variant="title" style={{ textAlign: 'center' }}>
            No household set up yet
          </AppText>
          <AppText variant="body" tone="secondary" style={{ textAlign: 'center' }}>
            Create or join a household to start tracking shared budgets and expenses.
          </AppText>
          <Button
            label="Set up household"
            variant="primary"
            onPress={() => router.replace('/(onboarding)')}
          />
        </Card>
      </Screen>
    );
  }

  const handleDismissReminder = () => {
    if (!snapshot.loanReminder) return;
    const result = dismissLoanReminder({
      householdId: snapshot.household.id,
      loanId: snapshot.loanReminder.loanId,
      monthKey: snapshot.selectedPeriod.monthKey,
    });
    if (!result.ok) {
      setToastMessage(result.error.message);
    }
  };

  return (
    <>
      <Screen
        scroll
        edges={['top']}
        contentContainerStyle={{ paddingBottom: tabBarClearance, gap: spacing.lg }}
        scrollProps={{
          refreshControl: (
            <RefreshControl
              refreshing={refreshing}
              onRefresh={refresh}
              tintColor={colors.brand}
            />
          ),
        }}
      >
        <HomeHeader
          members={snapshot.members}
          hasAlerts={snapshot.alerts.length > 0}
          onPressFamilyHub={() => router.push('/family-hub' as Href)}
          onPressAlerts={() => setAlertsVisible(true)}
        />

        <SafeToSpendCard
          currencyCode={snapshot.household.baseCurrency}
          heroBasis={snapshot.heroBasis}
          budgetTargetCents={snapshot.budgetTargetCents}
          totalOutflowCents={snapshot.totalOutflowCents}
          safeToSpendCents={snapshot.safeToSpendCents}
          isOver={snapshot.isOver}
          progressRatio={snapshot.progressRatio}
          periodLabel={snapshot.selectedPeriod.label}
          rangeLabel={snapshot.selectedPeriod.rangeLabel}
          showRangeLabel={snapshot.household.budgetResetDay > 1}
          onPressPeriod={() => setPeriodPickerVisible(true)}
          envelopeSummary={snapshot.envelopeSummary}
        />

        <SummaryPills
          currencyCode={snapshot.household.baseCurrency}
          periodIncomeCents={snapshot.periodIncomeCents}
          totalOutflowCents={snapshot.totalOutflowCents}
        />

        {snapshot.loanReminder ? (
          <LoanReminderBanner
            reminder={snapshot.loanReminder}
            currencyCode={snapshot.household.baseCurrency}
            onDismiss={handleDismissReminder}
            onPay={() => openQuickAdd('loan_banner')}
          />
        ) : null}

        <RecentTransactionsCard
          transactions={snapshot.recentTransactions}
          currencyCode={snapshot.household.baseCurrency}
          onPressSeeAll={() => router.navigate('/activity' as Href)}
          onPressTransaction={(tx) => openTransactionDetail(tx.id)}
        />
      </Screen>

      <HomeAlertsSheet
        visible={isAlertsVisible}
        alerts={snapshot.alerts}
        onClose={() => setAlertsVisible(false)}
        onSelectLoanAlert={() => openQuickAdd('loan_banner')}
        onSelectEnvelopeAlert={() => router.navigate('/(tabs)/budgets')}
      />

      <PeriodPickerSheet
        visible={isPeriodPickerVisible}
        periods={snapshot.periods}
        selectedOffset={selectedPeriodOffset}
        budgetResetDay={snapshot.household.budgetResetDay}
        onSelect={setSelectedPeriodOffset}
        onClose={() => setPeriodPickerVisible(false)}
      />

      <Toast message={toastMessage} onDismiss={() => setToastMessage(null)} />
    </>
  );
}
