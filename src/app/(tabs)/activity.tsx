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
  Chip,
  ChipGroup,
  Icon,
  IconButton,
  Screen,
  TextInputField,
} from '@/components/ui';
import { useTabBarClearance } from '@/components/navigation/HearthTabBar';
import { MemberFilterSheet } from '@/features/activity/components/MemberFilterSheet';
import { useActivityFeed, type ActivityListItem } from '@/features/activity/use-activity-feed';
import type { ActivityFilterType } from '@/features/transactions/queries';
import { formatCurrencyCents } from '@/lib/currency';
import { useTrackTabFocusPerf } from '@/lib/interaction-perf';
import { useAppStore } from '@/store/app-store';
import { colors, radii, spacing } from '@/theme/tokens';

const FILTER_OPTIONS: readonly { readonly value: ActivityFilterType; readonly label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'expense', label: 'Expenses' },
  { value: 'income', label: 'Income' },
  { value: 'loan_payment', label: 'Loans' },
  { value: 'has_receipt', label: 'Has Receipt' },
];

export default function ActivityScreen() {
  useTrackTabFocusPerf('activity');
  const tabBarClearance = useTabBarClearance();
  const {
    searchInput,
    setSearchInput,
    filter,
    setFilter,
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
  const [isMemberSheetOpen, setIsMemberSheetOpen] = useState(false);

  const selectedMemberLabel = useMemo(() => {
    if (!selectedMemberId) return 'Everyone';
    return members.find((m) => m.id === selectedMemberId)?.displayName ?? 'Everyone';
  }, [selectedMemberId, members]);

  const renderItem = useCallback(
    ({ item }: { item: ActivityListItem }) => {
      if (item.kind === 'header') {
        return (
          <View style={{ paddingTop: spacing.md, paddingBottom: spacing.xs }}>
            <AppText variant="caption" tone="secondary">
              {item.label}
            </AppText>
          </View>
        );
      }

      const tx = item.transaction;
      const isIncome = tx.type === 'income';
      const formattedAmount = `${isIncome ? '+' : '-'}${formatCurrencyCents(tx.amountCents, currencyCode)}`;
      const subtitle = tx.note
        ? `${tx.categoryOrLoanLabel} · ${tx.note}`
        : tx.categoryOrLoanLabel;

      return (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${tx.title}, ${formattedAmount}`}
          onPress={() => openTransactionDetail(tx.id)}
          style={{
            minHeight: 56,
            flexDirection: 'row',
            alignItems: 'center',
            gap: spacing.md,
            paddingHorizontal: spacing.cardCompactX,
            paddingVertical: spacing.sm,
            marginBottom: spacing.xs,
            backgroundColor: colors.bgCard,
            borderRadius: radii.pillCard,
            borderWidth: 1,
            borderColor: colors.borderSubtle,
          }}
        >
          <View
            style={{
              width: 40,
              height: 40,
              borderRadius: radii.select,
              backgroundColor: colors.surfaceMuted,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <AppText variant="body">{tx.icon}</AppText>
          </View>

          <View style={{ flex: 1, gap: 2 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
              <AppText variant="body" weight="semibold" numberOfLines={1} style={{ flexShrink: 1 }}>
                {tx.title}
              </AppText>
              {tx.hasReceipt ? (
                <Icon name="receipt" size={14} color={colors.brand} />
              ) : null}
            </View>
            <AppText variant="meta" tone="secondary" numberOfLines={1}>
              {subtitle}
            </AppText>
          </View>

          <View style={{ alignItems: 'flex-end', gap: 4 }}>
            <AppText
              variant="body"
              weight="bold"
              tabular
              tone={isIncome ? 'income' : 'primary'}
            >
              {formattedAmount}
            </AppText>
            <Avatar initial={tx.memberInitial} color={tx.memberColor} size="sm" />
          </View>
        </Pressable>
      );
    },
    [currencyCode, openTransactionDetail],
  );

  const listHeader = useMemo(
    () => (
      <View style={{ gap: spacing.sm, paddingBottom: spacing.sm }}>
        <View
          style={{
            minHeight: spacing.screenHeaderMinHeight,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <AppText variant="title" weight="extrabold">
            Activity
          </AppText>
          <Chip
            label={selectedMemberLabel}
            selected={selectedMemberId !== null}
            onPress={() => setIsMemberSheetOpen(true)}
            accessibilityLabel={`Filter by member: ${selectedMemberLabel}`}
          />
        </View>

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

        <ChipGroup>
          {FILTER_OPTIONS.map((opt) => (
            <Chip
              key={opt.value}
              label={opt.label}
              selected={filter === opt.value}
              onPress={() => setFilter(opt.value)}
            />
          ))}
        </ChipGroup>
      </View>
    ),
    [searchInput, setSearchInput, filter, setFilter, selectedMemberId, selectedMemberLabel],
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
        data={listItems}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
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
              <ActivityIndicator size="small" color={colors.brand} />
            </View>
          ) : undefined
        }
        ListEmptyComponent={
          loadState === 'loading' ? (
            <View style={{ paddingVertical: spacing.xl, alignItems: 'center' }}>
              <ActivityIndicator size="small" color={colors.brand} />
            </View>
          ) : hasActiveFilters ? (
            <Card style={{ alignItems: 'center', gap: spacing.md, marginTop: spacing.md }}>
              <Icon name="search" size={28} color={colors.textSecondary} />
              <AppText variant="sectionHeading" style={{ textAlign: 'center' }}>
                No matching transactions
              </AppText>
              <AppText variant="body" tone="secondary" style={{ textAlign: 'center' }}>
                Try adjusting your search or filter selections.
              </AppText>
              <Button label="Clear filters" variant="secondary" onPress={clearFilters} />
            </Card>
          ) : (
            <Card style={{ alignItems: 'center', gap: spacing.md, marginTop: spacing.md }}>
              <Icon name="activity" size={28} color={colors.brand} />
              <AppText variant="sectionHeading" style={{ textAlign: 'center' }}>
                No transactions yet
              </AppText>
              <AppText variant="body" tone="secondary" style={{ textAlign: 'center' }}>
                Log your first expense or income to start your shared family ledger.
              </AppText>
              <Button
                label="Add transaction"
                variant="primary"
                onPress={() => openQuickAddCreate('expense')}
              />
            </Card>
          )
        }
      />

      <MemberFilterSheet
        visible={isMemberSheetOpen}
        members={members}
        selectedMemberId={selectedMemberId}
        onSelectMember={setSelectedMemberId}
        onDismiss={() => setIsMemberSheetOpen(false)}
      />
    </Screen>
  );
}
