import { useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  View,
} from 'react-native';

import {
  AppText,
  Avatar,
  Button,
  Card,
  Icon,
  IconBadge,
  IconButton,
  Screen,
  ScreenHeader,
  SegmentedControl,
  TextInputField,
  type SegmentedOption,
} from '@/components/ui';
import { useTabBarClearance } from '@/components/navigation/HearthTabBar';
import { useActivityFeed } from '@/features/activity/use-activity-feed';
import { ActivityFilterSheet } from '@/features/transactions/components/ActivityFilterSheet';
import type { ActivityTransactionItem } from '@/features/transactions/queries';
import { formatCurrencyCents } from '@/lib/currency';
import { useTrackTabFocusPerf } from '@/lib/interaction-perf';
import { useAppStore } from '@/store/app-store';
import { colors, spacing } from '@/theme/tokens';

type ActivitySegment = 'all' | 'income' | 'expense';

const SEGMENT_OPTIONS: readonly SegmentedOption<ActivitySegment>[] = [
  { key: 'all', label: 'All' },
  { key: 'income', label: 'Income' },
  { key: 'expense', label: 'Expense' },
];

interface ActivityDayGroup {
  readonly id: string;
  readonly label: string;
  readonly rows: readonly ActivityTransactionItem[];
}

export default function ActivityScreen() {
  useTrackTabFocusPerf('activity');
  const router = useRouter();
  const tabBarClearance = useTabBarClearance();
  const {
    searchInput,
    setSearchInput,
    filter,
    setFilter,
    hasReceiptOnly = false,
    setHasReceiptOnly,
    selectedMemberId,
    setSelectedMemberId,
    members,
    currencyCode,
    listItems,
    loadState,
    loadingMore,
    refreshing,
    error,
    hasActiveFilters,
    loadMore,
    refresh,
    retry,
    clearFilters,
  } = useActivityFeed();

  const openQuickAddCreate = useAppStore((s) => s.openQuickAddCreate);
  const openTransactionDetail = useAppStore((s) => s.openTransactionDetail);
  const [isFilterSheetOpen, setIsFilterSheetOpen] = useState(false);

  const hasSecondaryFilters =
    filter === 'loan_payment' || hasReceiptOnly || selectedMemberId !== null;

  const dayGroups = useMemo<readonly ActivityDayGroup[]>(() => {
    const groups: { id: string; label: string; rows: ActivityTransactionItem[] }[] = [];
    for (const item of listItems) {
      if (item.kind === 'header') {
        groups.push({ id: item.id, label: item.label, rows: [] });
      } else {
        let current = groups[groups.length - 1];
        if (!current) {
          current = { id: 'header-default', label: 'Transactions', rows: [] };
          groups.push(current);
        }
        current.rows.push(item.transaction);
      }
    }
    return groups;
  }, [listItems]);

  const renderGroup = useCallback(
    ({ item: group }: { item: ActivityDayGroup }) => (
      <View style={{ marginBottom: spacing.md, gap: spacing.xs }}>
        <AppText variant="caption" tone="secondary" style={{ paddingHorizontal: spacing.xs }}>
          {group.label}
        </AppText>
        <Card padding="none" style={{ overflow: 'hidden' }}>
          {group.rows.map((tx, index) => {
            const isIncome = tx.type === 'income';
            const isLoan = tx.type === 'loan_payment';
            const formattedAmount = `${isIncome ? '+' : '-'}${formatCurrencyCents(tx.amountCents, currencyCode)}`;
            const subtitle = tx.note
              ? `${tx.categoryOrLoanLabel} · ${tx.note}`
              : tx.categoryOrLoanLabel;

            return (
              <Pressable
                key={tx.id}
                accessibilityRole="button"
                accessibilityLabel={`${tx.title}, ${formattedAmount}`}
                onPress={() => openTransactionDetail(tx.id)}
                style={{
                  minHeight: 60,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: spacing.md,
                  paddingHorizontal: spacing.cardCompactX,
                  paddingVertical: spacing.md,
                  borderTopWidth: index === 0 ? 0 : 1,
                  borderTopColor: colors.borderSubtle,
                  backgroundColor: colors.bgCard,
                }}
              >
                <IconBadge
                  colorToken={tx.categoryColorToken ?? undefined}
                  backgroundColor={
                    isIncome
                      ? colors.incomeTint
                      : isLoan
                        ? colors.brandTint
                        : undefined
                  }
                >
                  <AppText variant="body">{tx.icon}</AppText>
                </IconBadge>

                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
                    <AppText
                      variant="body"
                      weight="semibold"
                      numberOfLines={1}
                      style={{ flexShrink: 1 }}
                    >
                      {tx.title}
                    </AppText>
                    {tx.hasReceipt ? (
                      <Icon
                        name="receipt"
                        size={14}
                        color={colors.brand}
                        accessibilityLabel="Receipt attached"
                      />
                    ) : null}
                  </View>
                  <AppText variant="meta" tone="secondary" numberOfLines={1}>
                    {subtitle}
                  </AppText>
                </View>

                <View style={{ alignItems: 'flex-end', flexShrink: 0, gap: 4 }}>
                  <AppText
                    variant="body"
                    weight="bold"
                    tabular
                    tone={isIncome ? 'income' : 'expense'}
                  >
                    {formattedAmount}
                  </AppText>
                  <Avatar initial={tx.memberInitial} color={tx.memberColor} size="sm" />
                </View>
              </Pressable>
            );
          })}
        </Card>
      </View>
    ),
    [currencyCode, openTransactionDetail],
  );

  const segmentValue: ActivitySegment =
    filter === 'income' || filter === 'expense' || filter === 'all'
      ? filter
      : ('loan_payment' as ActivitySegment);

  const listHeader = useMemo(
    () => (
      <View style={{ gap: spacing.md, paddingBottom: spacing.md }}>
        <ScreenHeader
          title="Activity"
          left={{
            icon: 'chevronLeft',
            onPress: () => router.navigate('/'),
            accessibilityLabel: 'Back to Home',
            testID: 'activity-back-button',
          }}
          right={{
            icon: 'slidersHorizontal',
            onPress: () => setIsFilterSheetOpen(true),
            accessibilityLabel: 'Open activity filters',
            showDot: hasSecondaryFilters,
            testID: 'activity-filter-button',
          }}
        />

        <SegmentedControl
          options={SEGMENT_OPTIONS}
          value={segmentValue}
          onChange={(next) => setFilter(next)}
        />

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
          <View style={{ flex: 1, position: 'relative', justifyContent: 'center' }}>
            <TextInputField
              variant="search"
              value={searchInput}
              onChangeText={setSearchInput}
              placeholder="Search title, note, category, or member"
              accessibilityLabel="Search transactions"
              style={{ paddingRight: 44 }}
            />
            {searchInput.length > 0 ? (
              <View style={{ position: 'absolute', right: 0 }}>
                <IconButton
                  icon="close"
                  accessibilityLabel="Clear search"
                  onPress={() => setSearchInput('')}
                />
              </View>
            ) : null}
          </View>
        </View>
      </View>
    ),
    [router, hasSecondaryFilters, segmentValue, setFilter, searchInput, setSearchInput],
  );

  if (loadState === 'error') {
    return (
      <Screen edges={['top']} contentContainerStyle={{ flex: 1, justifyContent: 'center' }}>
        <Card style={{ alignItems: 'center', gap: spacing.md }}>
          <Icon name="databaseZap" size={32} color={colors.coral} />
          <AppText variant="title" style={{ textAlign: 'center' }}>
            Could not load activity
          </AppText>
          <AppText variant="body" tone="secondary" style={{ textAlign: 'center' }}>
            {error?.message ?? 'An unexpected local storage error occurred.'}
          </AppText>
          <Button label="Retry" variant="primary" onPress={retry} />
        </Card>
      </Screen>
    );
  }

  return (
    <Screen edges={['top']} contentContainerStyle={{ flex: 1, paddingBottom: 0 }}>
      <FlatList
        data={dayGroups}
        keyExtractor={(group) => group.id}
        renderItem={renderGroup}
        ListHeaderComponent={listHeader}
        onEndReached={loadMore}
        onEndReachedThreshold={0.4}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: tabBarClearance, flexGrow: 1 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={refresh}
            tintColor={colors.brand}
          />
        }
        ListFooterComponent={
          loadingMore ? (
            <View style={{ paddingVertical: spacing.md, alignItems: 'center' }}>
              <ActivityIndicator color={colors.brand} />
            </View>
          ) : undefined
        }
        ListEmptyComponent={
          loadState === 'ready' ? (
            <Card style={{ alignItems: 'center', gap: spacing.md, marginTop: spacing.md }}>
              <Icon name="activity" size={32} color={colors.textSecondary} />
              <AppText variant="title" style={{ textAlign: 'center' }}>
                {hasActiveFilters ? 'No matching transactions' : 'No transactions yet'}
              </AppText>
              <AppText variant="body" tone="secondary" style={{ textAlign: 'center' }}>
                {hasActiveFilters
                  ? 'Try clearing your search or filters to see everything.'
                  : 'Tap + below to log your first household expense or income.'}
              </AppText>
              {hasActiveFilters ? (
                <Button label="Clear filters" variant="secondary" onPress={clearFilters} />
              ) : (
                <Button
                  label="Add transaction"
                  variant="primary"
                  onPress={() => openQuickAddCreate('expense')}
                />
              )}
            </Card>
          ) : undefined
        }
      />

      <ActivityFilterSheet
        visible={isFilterSheetOpen}
        members={members}
        selectedMemberId={selectedMemberId}
        loansOnly={filter === 'loan_payment'}
        hasReceiptOnly={hasReceiptOnly}
        onSelectMember={setSelectedMemberId}
        onToggleLoansOnly={(next) => setFilter(next ? 'loan_payment' : 'all')}
        onToggleHasReceiptOnly={(next) => setHasReceiptOnly?.(next)}
        onClearSecondaryFilters={() => {
          setSelectedMemberId(null);
          if (filter === 'loan_payment') {
            setFilter('all');
          }
          setHasReceiptOnly?.(false);
        }}
        onClose={() => setIsFilterSheetOpen(false)}
      />
    </Screen>
  );
}
