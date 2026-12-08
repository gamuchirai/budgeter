import { asc, and, eq, isNull } from 'drizzle-orm';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import {
  AppText,
  Avatar,
  Badge,
  Button,
  Card,
  Icon,
  Screen,
} from '@/components/ui';
import { db } from '@/db/client';
import { households, members, type HouseholdRow, type MemberRow } from '@/db/schema';
import { useAuthStore } from '@/features/auth/store';
import { syncEngine } from '@/features/sync/engine';
import { useSyncStore } from '@/features/sync/store';
import { useAppStore } from '@/store/app-store';
import { colors, spacing } from '@/theme/tokens';

function loadFamilyHubData(): {
  readonly household: HouseholdRow | null;
  readonly activeMembers: readonly MemberRow[];
} {
  const household =
    db
      .select()
      .from(households)
      .where(isNull(households.deletedAtMs))
      .orderBy(asc(households.createdAtMs))
      .limit(1)
      .get() ?? null;

  if (!household) {
    return { household: null, activeMembers: [] };
  }

  const activeMembers = db
    .select()
    .from(members)
    .where(and(eq(members.householdId, household.id), isNull(members.deletedAtMs)))
    .orderBy(asc(members.createdAtMs))
    .all();

  return { household, activeMembers };
}

export default function FamilyHubModal() {
  const router = useRouter();
  const dataRevision = useAppStore((s) => s.dataRevision);
  const resetSessionUi = useAppStore((s) => s.resetSessionUi);

  const syncStatus = useSyncStore((s) => s.syncStatus);
  const pendingCount = useSyncStore((s) => s.pendingCount);
  const failedCount = useSyncStore((s) => s.failedCount);
  const lastSyncedAtMs = useSyncStore((s) => s.lastSyncedAtMs);
  const lastError = useSyncStore((s) => s.lastError);

  const uid = useAuthStore((s) => s.uid);
  const wipeAndSignOut = useAuthStore((s) => s.wipeAndSignOut);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [isRetryingSync, setIsRetryingSync] = useState(false);

  const { household, activeMembers } = useMemo(
    () => loadFamilyHubData(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dataRevision],
  );

  const handleRetrySync = async () => {
    if (!household || !uid || isRetryingSync) {
      return;
    }
    setIsRetryingSync(true);
    try {
      await syncEngine.pullAndFlush(household.id, uid);
    } finally {
      setIsRetryingSync(false);
    }
  };

  const handleSignOut = async () => {
    setIsSigningOut(true);
    try {
      resetSessionUi();
      await wipeAndSignOut();
    } finally {
      setIsSigningOut(false);
    }
  };

  if (!household) {
    return (
      <Screen contentContainerStyle={{ flex: 1, justifyContent: 'center' }}>
        <Card testID="family-hub-empty" style={{ alignItems: 'center', gap: spacing.md }}>
          <Icon name="users" size={32} color={colors.textSecondary} />
          <AppText variant="title" style={{ textAlign: 'center' }}>
            No active household found
          </AppText>
          <Button label="Close" variant="secondary" onPress={() => router.back()} />
        </Card>
      </Screen>
    );
  }

  const lastSyncedLabel = lastSyncedAtMs
    ? new Date(lastSyncedAtMs).toLocaleTimeString('en-US', {
        hour: 'numeric',
        minute: '2-digit',
      })
    : 'Never';

  return (
    <Screen scroll contentContainerStyle={{ gap: spacing.lg, paddingTop: spacing.md }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: spacing.md,
          minHeight: spacing.screenHeaderMinHeight,
        }}
      >
        <View style={{ flex: 1, minWidth: 0 }}>
          <AppText variant="title" numberOfLines={1}>
            Family Hub
          </AppText>
          <AppText variant="meta" tone="secondary" numberOfLines={1}>
            {household.name}
          </AppText>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close Family Hub"
          onPress={() => router.back()}
          style={{
            minWidth: spacing.minTouch,
            minHeight: spacing.minTouch,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name="close" size={22} color={colors.textSecondary} />
        </Pressable>
      </View>

      <Card style={{ gap: spacing.sm }}>
        <AppText variant="sectionHeading">Household</AppText>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md }}>
          <AppText variant="meta" tone="secondary">
            Invite Code
          </AppText>
          <AppText variant="meta" weight="bold" tabular>
            {household.inviteCode}
          </AppText>
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md }}>
          <AppText variant="meta" tone="secondary">
            Base Currency
          </AppText>
          <AppText variant="meta" weight="semibold">
            {household.baseCurrency}
          </AppText>
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md }}>
          <AppText variant="meta" tone="secondary">
            Budget Reset Day
          </AppText>
          <AppText variant="meta" weight="semibold" tabular>
            Day {household.budgetResetDay}
          </AppText>
        </View>
      </Card>

      <Card style={{ gap: spacing.md }}>
        <AppText variant="sectionHeading">Members ({activeMembers.length})</AppText>
        {activeMembers.length === 0 ? (
          <AppText variant="meta" tone="secondary">
            No active members found.
          </AppText>
        ) : (
          <View style={{ gap: spacing.sm }}>
            {activeMembers.map((member) => (
              <View
                key={member.id}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: spacing.md,
                }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flex: 1, minWidth: 0 }}>
                  <Avatar
                    initial={member.displayName.trim().charAt(0).toUpperCase() || '?'}
                    color={member.avatarColor}
                    size="md"
                  />
                  <AppText variant="body" weight="semibold" numberOfLines={1}>
                    {member.displayName}
                  </AppText>
                </View>
                <Badge
                  label={member.role === 'admin' ? 'Admin' : 'Member'}
                  tone={member.role === 'admin' ? 'brand' : 'neutral'}
                />
              </View>
            ))}
          </View>
        )}
      </Card>

      <Card style={{ gap: spacing.sm }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <AppText variant="sectionHeading">Sync Status</AppText>
          <Badge
            label={syncStatus}
            tone={
              syncStatus === 'error'
                ? 'warning'
                : syncStatus === 'idle'
                  ? 'income'
                  : 'neutral'
            }
          />
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <AppText variant="meta" tone="secondary">
            Pending uploads
          </AppText>
          <AppText variant="meta" weight="semibold" tabular>
            {pendingCount}
          </AppText>
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <AppText variant="meta" tone="secondary">
            Failed items
          </AppText>
          <AppText variant="meta" weight="semibold" tabular>
            {failedCount}
          </AppText>
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <AppText variant="meta" tone="secondary">
            Last synced
          </AppText>
          <AppText variant="meta" weight="semibold" tabular>
            {lastSyncedLabel}
          </AppText>
        </View>
        {lastError ? (
          <AppText variant="caption" tone="expense">
            {lastError}
          </AppText>
        ) : null}
        {(syncStatus === 'paused_auth' ||
          syncStatus === 'offline' ||
          syncStatus === 'error' ||
          pendingCount > 0 ||
          failedCount > 0) &&
        uid ? (
          <Button
            label="Retry Sync"
            variant="primary"
            loading={isRetryingSync || syncStatus === 'syncing'}
            onPress={() => {
              void handleRetrySync();
            }}
          />
        ) : null}
      </Card>

      <View style={{ gap: spacing.sm }}>
        <Button
          label="Sign Out"
          variant="secondary"
          loading={isSigningOut}
          onPress={() => {
            void handleSignOut();
          }}
        />
        {__DEV__ ? (
          <Button
            label="UI Showcase"
            variant="text"
            onPress={() => router.push('/design-system')}
          />
        ) : null}
      </View>
    </Screen>
  );
}
