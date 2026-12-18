import { useRouter } from 'expo-router';
import { Pressable, View } from 'react-native';

import {
  AppText,
  Avatar,
  Badge,
  Button,
  Card,
  Icon,
  Screen,
  ToggleSwitch,
} from '@/components/ui';
import { HouseholdSettingsSheet } from '@/features/family-hub/components/HouseholdSettingsSheet';
import { useFamilyHub } from '@/features/family-hub/use-family-hub';
import { useSyncStore } from '@/features/sync/store';
import { getAppUpdateSummary } from '@/features/updates/info';
import { formatCurrencyCents } from '@/lib/currency';
import { colors, radii, spacing } from '@/theme/tokens';

export default function FamilyHubModal() {
  const router = useRouter();
  const familyHub = useFamilyHub();
  const syncStatus = useSyncStore((state) => state.syncStatus);
  const pendingCount = useSyncStore((state) => state.pendingCount);
  const failedCount = useSyncStore((state) => state.failedCount);
  const lastSyncedAtMs = useSyncStore((state) => state.lastSyncedAtMs);
  const lastError = useSyncStore((state) => state.lastError);
  const updateSummary = getAppUpdateSummary();

  if (familyHub.loadState === 'loading') {
    return (
      <Screen contentContainerStyle={{ flex: 1, justifyContent: 'center' }}>
        <Card testID="family-hub-loading" style={{ alignItems: 'center', gap: spacing.md }}>
          <Icon name="users" size={32} color={colors.brand} />
          <AppText variant="title" style={{ textAlign: 'center' }}>
            Loading Family Hub
          </AppText>
          <AppText variant="meta" tone="secondary" style={{ textAlign: 'center' }}>
            Reading your household summary from this device.
          </AppText>
        </Card>
      </Screen>
    );
  }

  if (familyHub.loadState === 'error') {
    return (
      <Screen contentContainerStyle={{ flex: 1, justifyContent: 'center' }}>
        <Card testID="family-hub-error" style={{ gap: spacing.md }}>
          <Icon name="alertCircle" size={32} color={colors.expenseText} />
          <AppText variant="title">Family Hub could not load</AppText>
          <AppText variant="meta" tone="secondary" accessibilityLiveRegion="assertive">
            {familyHub.error?.message ?? 'Please try again.'}
          </AppText>
          <Button label="Retry" onPress={familyHub.retry} />
          <Button label="Close" variant="secondary" onPress={() => router.back()} />
        </Card>
      </Screen>
    );
  }

  const snapshot = familyHub.snapshot;
  if (familyHub.loadState === 'empty' || !snapshot) {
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

  const isAdmin = snapshot.actor.role === 'admin';
  const canEditCurrency = familyHub.freshPullSucceeded && !familyHub.hasFinancialHistory;
  const lastSyncedLabel = lastSyncedAtMs
    ? new Date(lastSyncedAtMs).toLocaleTimeString('en-US', {
        hour: 'numeric',
        minute: '2-digit',
      })
    : 'Never';
  const hasSyncAttention =
    syncStatus === 'paused_auth' ||
    syncStatus === 'offline' ||
    syncStatus === 'error' ||
    pendingCount > 0 ||
    failedCount > 0;

  return (
    <>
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
              {snapshot.household.name}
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
              borderRadius: radii.full,
            }}
          >
            <Icon name="close" size={22} color={colors.textSecondary} />
          </Pressable>
        </View>

        <Card style={{ gap: spacing.md }}>
          <View style={{ gap: spacing.xs }}>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: spacing.md,
              }}
            >
              <AppText variant="sectionHeading">This period</AppText>
              <Badge label={snapshot.period.label} tone="brand" />
            </View>
            <AppText variant="caption" tone="secondary">
              {snapshot.period.rangeLabel}
            </AppText>
          </View>

          <View style={{ gap: spacing.xs }}>
            {snapshot.members.map((member) => {
              const initial = member.displayName?.trim().charAt(0).toUpperCase() || '?';
              return (
                <View
                  key={member.memberId}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: spacing.sm,
                    minHeight: 72,
                    paddingVertical: spacing.sm,
                    borderBottomWidth: 1,
                    borderBottomColor: colors.borderSubtle,
                  }}
                >
                  <Avatar
                    initial={initial}
                    color={member.avatarColor ?? colors.textSecondary}
                    size="md"
                  />
                  <View style={{ flex: 1, minWidth: 0, gap: spacing.xs }}>
                    <View
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: spacing.xs,
                        flexWrap: 'wrap',
                      }}
                    >
                      <AppText variant="body" weight="semibold" numberOfLines={1}>
                        {member.displayName}
                      </AppText>
                      {member.isCurrentMember ? (
                        <AppText variant="micro" tone="brand">
                          You
                        </AppText>
                      ) : null}
                    </View>
                    <Badge
                      label={
                        member.isActiveMember
                          ? member.role === 'admin'
                            ? 'Admin'
                            : 'Member'
                          : 'Former member'
                      }
                      tone={
                        !member.isActiveMember
                          ? 'neutral'
                          : member.role === 'admin'
                            ? 'brand'
                            : 'neutral'
                      }
                    />
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: spacing.xs, flexShrink: 0 }}>
                    <AppText variant="caption" tone="income" tabular>
                      Earned {formatCurrencyCents(member.earnedCents, snapshot.household.baseCurrency)}
                    </AppText>
                    <AppText variant="caption" tone="expense" tabular>
                      Spent {formatCurrencyCents(member.spentCents, snapshot.household.baseCurrency)}
                    </AppText>
                  </View>
                </View>
              );
            })}
          </View>
        </Card>

        {isAdmin ? (
          <Card style={{ gap: spacing.md }}>
            <View style={{ gap: spacing.xs }}>
              <AppText variant="sectionHeading">Invite your family</AppText>
              <AppText variant="meta" tone="secondary">
                Share the six character code or a ready to use join link.
              </AppText>
            </View>
            <View style={{ flexDirection: 'row', gap: spacing.sm }}>
              <Button
                label="Copy code"
                variant="secondary"
                onPress={() => void familyHub.copyInvite()}
                style={{ flex: 1 }}
              />
              <Button
                label="Share invite"
                onPress={() => void familyHub.shareInvite()}
                style={{ flex: 1 }}
              />
            </View>
          </Card>
        ) : null}

        <Card style={{ gap: spacing.sm }}>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: spacing.md,
            }}
          >
            <AppText variant="sectionHeading">Household settings</AppText>
            {isAdmin ? (
              <Button
                label="Edit"
                variant="text"
                accessibilityLabel="Edit household settings"
                onPress={familyHub.openSettings}
              />
            ) : null}
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md }}>
            <AppText variant="meta" tone="secondary">
              Base currency
            </AppText>
            <AppText variant="meta" weight="semibold" tabular>
              {snapshot.household.baseCurrency}
            </AppText>
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md }}>
            <AppText variant="meta" tone="secondary">
              Envelope reset day
            </AppText>
            <AppText variant="meta" weight="semibold" tabular>
              Day {snapshot.household.budgetResetDay}
            </AppText>
          </View>
        </Card>

        <Card style={{ gap: spacing.xs }}>
          <AppText variant="sectionHeading">My alert preferences</AppText>
          <AppText variant="meta" tone="secondary">
            These settings affect only your member profile. Notifications are not scheduled here.
          </AppText>
          <ToggleSwitch
            label="80% envelope alerts"
            value={snapshot.actor.alert80PctEnabled}
            disabled={familyHub.savingPreference !== null}
            onValueChange={(value) => familyHub.savePreference('alert80PctEnabled', value)}
          />
          <ToggleSwitch
            label="Bill due alert"
            value={snapshot.actor.billDueAlertsEnabled}
            disabled={familyHub.savingPreference !== null}
            onValueChange={(value) => familyHub.savePreference('billDueAlertsEnabled', value)}
          />
        </Card>

        <Card style={{ gap: spacing.sm }}>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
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
            <AppText variant="caption" tone="expense" accessibilityLiveRegion="polite">
              {lastError}
            </AppText>
          ) : null}
          {hasSyncAttention ? (
            <Button
              label="Retry Sync"
              loading={familyHub.isRetryingSync || syncStatus === 'syncing'}
              onPress={() => void familyHub.retrySync()}
            />
          ) : null}
        </Card>

        <View style={{ gap: spacing.sm }}>
          <Button
            label="Sign Out"
            variant="secondary"
            loading={familyHub.isSigningOut}
            onPress={() => void familyHub.signOut()}
          />
          {__DEV__ ? (
            <Button
              label="UI Showcase"
              variant="text"
              onPress={() => router.push('/design-system')}
            />
          ) : null}
        </View>

        <View
          testID="family-hub-version-footer"
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            flexWrap: 'wrap',
            gap: spacing.xs,
            paddingTop: spacing.xs,
          }}
        >
          <AppText variant="micro" tone="secondary">
            {`Version ${updateSummary.appVersion ?? 'unknown'} · ${updateSummary.displayLabel}`}
          </AppText>
          {updateSummary.channel ? (
            <Badge label={updateSummary.channel} tone="neutral" />
          ) : null}
        </View>
      </Screen>

      <HouseholdSettingsSheet
        visible={familyHub.settingsVisible}
        baseCurrency={snapshot.household.baseCurrency}
        budgetResetDay={snapshot.household.budgetResetDay}
        canEditCurrency={canEditCurrency}
        isCheckingCurrency={familyHub.isCheckingCurrency}
        hasFinancialHistory={familyHub.hasFinancialHistory}
        error={familyHub.settingsError}
        isSubmitting={familyHub.isSavingSettings}
        onSave={familyHub.saveSettings}
        onDismiss={familyHub.closeSettings}
      />
    </>
  );
}
