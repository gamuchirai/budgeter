import { useRouter, type Href } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, Share, View } from 'react-native';

import {
  AppText,
  Button,
  Card,
  Chip,
  ChipGroup,
  Icon,
  Screen,
  SegmentedControl,
  TextInputField,
} from '@/components/ui';
import { getAuthLinkOrigin } from '@/features/auth/auth-service';
import { INVITE_CODE_REGEX, useAuthStore } from '@/features/auth/store';
import { createLogger } from '@/lib/logger';
import { avatarPalette, colors, radii, spacing } from '@/theme/tokens';

const log = createLogger('onboarding');

const CURATED_CURRENCIES = [
  'USD',
  'EUR',
  'GBP',
  'CAD',
  'AUD',
  'ZAR',
  'MAD',
  'JPY',
  'INR',
] as const;

type OnboardingMode = 'create' | 'join';

function deriveDefaultDisplayName(
  displayName: string | null,
  email: string | null,
): string {
  const candidate = displayName?.trim() || email?.split('@')[0]?.trim() || '';
  return candidate.slice(0, 60);
}

export default function OnboardingScreen() {
  const router = useRouter();
  const status = useAuthStore((s) => s.status);
  const email = useAuthStore((s) => s.email);
  const authDisplayName = useAuthStore((s) => s.displayName);
  const pendingInviteCode = useAuthStore((s) => s.pendingInviteCode);
  const createdInviteCode = useAuthStore((s) => s.createdInviteCode);
  const storeError = useAuthStore((s) => s.error);
  const isBusy = useAuthStore((s) => s.isBusy);

  const createHousehold = useAuthStore((s) => s.createHousehold);
  const joinHousehold = useAuthStore((s) => s.joinHousehold);
  const continueAfterInvite = useAuthStore((s) => s.continueAfterInvite);
  const retryBootstrap = useAuthStore((s) => s.retryBootstrap);
  const wipeAndSignOut = useAuthStore((s) => s.wipeAndSignOut);
  const clearError = useAuthStore((s) => s.clearError);

  const [modeOverride, setModeOverride] = useState<OnboardingMode | null>(null);
  const [householdName, setHouseholdName] = useState('');
  const [baseCurrency, setBaseCurrency] = useState<string>('USD');
  const [budgetResetDay, setBudgetResetDay] = useState<number>(1);
  const [inviteCodeDraft, setInviteCodeDraft] = useState<string | null>(null);
  const [displayNameDraft, setDisplayNameDraft] = useState<string | null>(null);
  const [avatarColor, setAvatarColor] = useState<string>(avatarPalette[0]);
  const [localError, setLocalError] = useState<string | null>(null);

  const mode: OnboardingMode = modeOverride ?? (pendingInviteCode ? 'join' : 'create');
  const inviteCode = inviteCodeDraft ?? pendingInviteCode ?? '';
  const displayName = displayNameDraft ?? deriveDefaultDisplayName(authDisplayName, email);

  const hasRedirectedRef = useRef(false);

  useEffect(() => {
    if (status === 'ready' && !hasRedirectedRef.current) {
      hasRedirectedRef.current = true;
      router.replace('/(tabs)' as Href);
    } else if (status !== 'ready') {
      hasRedirectedRef.current = false;
    }
  }, [status, router]);

  if (status === 'initializing' || status === 'bootstrapping' || status === 'ready') {
    return (
      <Screen contentContainerStyle={{ flex: 1, justifyContent: 'center' }}>
        <Card>
          <View style={{ alignItems: 'center', gap: spacing.md, paddingVertical: spacing.lg }}>
            <ActivityIndicator size="large" color={colors.brand} />
            <AppText variant="sectionHeading">Setting up your household</AppText>
            <AppText variant="body" tone="secondary" style={{ textAlign: 'center' }}>
              Syncing your family categories, members, and budgets…
            </AppText>
          </View>
        </Card>
      </Screen>
    );
  }

  if (status === 'bootstrap_error') {
    return (
      <Screen scroll contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }}>
        <Card>
          <View style={{ alignItems: 'center', marginBottom: spacing.lg, gap: spacing.xs }}>
            <Icon name="wifiOff" size={32} color={colors.coral} />
            <AppText variant="title" style={{ textAlign: 'center', marginTop: spacing.sm }}>
              Sync paused
            </AppText>
            <AppText variant="body" tone="secondary" style={{ textAlign: 'center' }}>
              {storeError?.message ??
                'We could not finish syncing your household. Check your connection and retry.'}
            </AppText>
          </View>
          <View style={{ gap: spacing.sm }}>
            <Button
              label="Retry Sync"
              variant="primary"
              loading={isBusy}
              onPress={() => {
                log.action('Retry Sync pressed on bootstrap_error screen');
                void retryBootstrap();
              }}
            />
            <Button
              label="Sign Out"
              variant="secondary"
              disabled={isBusy}
              onPress={() => {
                log.action('Sign Out pressed on bootstrap_error screen');
                void wipeAndSignOut();
              }}
            />
          </View>
        </Card>
      </Screen>
    );
  }

  if (status === 'invite_created' && createdInviteCode) {
    const shareUrl = `${getAuthLinkOrigin()}/join/${createdInviteCode}`;

    async function handleShareInvite() {
      log.action('Share Invite Link pressed', { inviteCode: createdInviteCode });
      await Share.share({
        message: `Join our family on Hearth! Use invite code ${createdInviteCode} or open ${shareUrl}`,
      });
    }

    return (
      <Screen scroll contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }}>
        <Card>
          <View style={{ alignItems: 'center', gap: spacing.sm, marginBottom: spacing.lg }}>
            <Icon name="users" size={32} color={colors.brand} />
            <AppText variant="title" style={{ textAlign: 'center' }}>
              Invite your family
            </AppText>
            <AppText variant="body" tone="secondary" style={{ textAlign: 'center' }}>
              Share this 6-character code or link with your partner so they can join right away.
            </AppText>
            <View
              style={{
                backgroundColor: colors.brandTint,
                borderColor: colors.brandTintBorder,
                borderWidth: 1,
                borderRadius: radii.card,
                paddingHorizontal: spacing.xl,
                paddingVertical: spacing.md,
                marginTop: spacing.sm,
              }}
            >
              <AppText variant="hero" tone="brand" tabular>
                {createdInviteCode}
              </AppText>
            </View>
          </View>

          <View style={{ gap: spacing.sm }}>
            <Button
              label="Share Invite Link"
              variant="primary"
              onPress={() => {
                void handleShareInvite();
              }}
            />
            <Button
              label="Continue to Hearth"
              variant="secondary"
              onPress={() => {
                log.action('Continue to Hearth pressed');
                void continueAfterInvite();
              }}
            />
          </View>
        </Card>
      </Screen>
    );
  }

  async function handleCreateHousehold() {
    log.action('Create Household submitted', { baseCurrency, budgetResetDay });
    setLocalError(null);
    clearError();
    const trimmedName = householdName.trim();
    const trimmedDisplay = displayName.trim();
    if (!trimmedName) {
      log.feedback('Showing create household validation error', {
        level: 'warn',
        field: 'householdName',
      });
      setLocalError('Please enter a household name.');
      return;
    }
    if (!trimmedDisplay) {
      log.feedback('Showing create household validation error', {
        level: 'warn',
        field: 'displayName',
      });
      setLocalError('Please enter your display name.');
      return;
    }
    const res = await createHousehold({
      name: trimmedName,
      baseCurrency,
      budgetResetDay,
      displayName: trimmedDisplay,
      avatarColor,
    });
    if (!res.ok) {
      log.feedback('Showing create household error', {
        level: 'error',
        code: res.error.code,
        message: res.error.message,
      });
      setLocalError(res.error.message);
    }
  }

  async function handleJoinHousehold() {
    const normalizedCode = inviteCode.trim().toUpperCase();
    log.action('Join Household submitted', { inviteCode: normalizedCode });
    setLocalError(null);
    clearError();
    const trimmedDisplay = displayName.trim();
    if (!INVITE_CODE_REGEX.test(normalizedCode)) {
      log.feedback('Showing join household validation error', {
        level: 'warn',
        field: 'inviteCode',
      });
      setLocalError('Enter a valid 6-character invite code.');
      return;
    }
    if (!trimmedDisplay) {
      log.feedback('Showing join household validation error', {
        level: 'warn',
        field: 'displayName',
      });
      setLocalError('Please enter your display name.');
      return;
    }
    const res = await joinHousehold({
      inviteCode: normalizedCode,
      displayName: trimmedDisplay,
      avatarColor,
    });
    if (!res.ok) {
      log.feedback('Showing join household error', {
        level: 'error',
        code: res.error.code,
        message: res.error.message,
      });
      setLocalError(res.error.message);
    }
  }

  const displayedError = localError ?? storeError?.message ?? null;

  return (
    <Screen
      scroll
      keyboardAvoiding
      contentContainerStyle={{ paddingVertical: spacing.lg, gap: spacing.lg }}
    >
      <View style={{ gap: spacing.xs }}>
        <AppText variant="title">Welcome to Hearth</AppText>
        <AppText variant="body" tone="secondary">
          Create a new family household or join one with an invite code.
        </AppText>
      </View>

      <SegmentedControl
        value={mode}
        onChange={(next) => {
          log.action('Onboarding mode switched', { mode: next });
          setModeOverride(next);
          setLocalError(null);
          clearError();
        }}
        options={[
          { key: 'create', label: 'Create Household' },
          { key: 'join', label: 'Join Household' },
        ]}
      />

      <Card>
        <View style={{ gap: spacing.md }}>
          <TextInputField
            label="Your display name"
            accessibilityLabel="Your display name"
            value={displayName}
            onChangeText={setDisplayNameDraft}
            placeholder="Alex"
            maxLength={60}
          />

          <View style={{ gap: spacing.xs }}>
            <AppText variant="caption" tone="secondary">
              Avatar color
            </AppText>
            <View
              accessibilityRole="radiogroup"
              style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}
            >
              {avatarPalette.map((swatch) => {
                const selected = avatarColor === swatch;
                return (
                  <Pressable
                    key={swatch}
                    accessibilityRole="radio"
                    accessibilityLabel={`Select avatar color ${swatch}`}
                    accessibilityState={{ selected }}
                    onPress={() => setAvatarColor(swatch)}
                    style={{
                      width: spacing.minTouch,
                      height: spacing.minTouch,
                      borderRadius: radii.full,
                      backgroundColor: swatch,
                      alignItems: 'center',
                      justifyContent: 'center',
                      borderWidth: selected ? 3 : 0,
                      borderColor: colors.textPrimary,
                    }}
                  >
                    {selected ? <Icon name="check" size={18} color={colors.textInverse} /> : null}
                  </Pressable>
                );
              })}
            </View>
          </View>

          {mode === 'create' ? (
            <>
              <TextInputField
                label="Household name"
                accessibilityLabel="Household name"
                value={householdName}
                onChangeText={setHouseholdName}
                placeholder="The Miller Family"
                maxLength={60}
              />

              <View style={{ gap: spacing.xs }}>
                <AppText variant="caption" tone="secondary">
                  Base currency
                </AppText>
                <ChipGroup style={{ flexWrap: 'wrap' }}>
                  {CURATED_CURRENCIES.map((currency) => (
                    <Chip
                      key={currency}
                      label={currency}
                      selected={baseCurrency === currency}
                      onPress={() => setBaseCurrency(currency)}
                    />
                  ))}
                </ChipGroup>
              </View>

              <View style={{ gap: spacing.xs }}>
                <AppText variant="caption" tone="secondary">
                  Monthly budget reset day (1 to 31)
                </AppText>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                  <Button
                    label="−"
                    variant="secondary"
                    accessibilityLabel="Decrease reset day"
                    disabled={budgetResetDay <= 1}
                    onPress={() => setBudgetResetDay((d) => Math.max(1, d - 1))}
                  />
                  <AppText
                    variant="pillStat"
                    tabular
                    style={{ minWidth: 44, textAlign: 'center' }}
                  >
                    {budgetResetDay}
                  </AppText>
                  <Button
                    label="+"
                    variant="secondary"
                    accessibilityLabel="Increase reset day"
                    disabled={budgetResetDay >= 31}
                    onPress={() => setBudgetResetDay((d) => Math.min(31, d + 1))}
                  />
                </View>
              </View>

              {displayedError ? (
                <AppText variant="meta" tone="expense" accessibilityLiveRegion="assertive">
                  {displayedError}
                </AppText>
              ) : null}

              <Button
                label="Create Household"
                variant="primary"
                loading={isBusy}
                onPress={() => {
                  void handleCreateHousehold();
                }}
              />
            </>
          ) : (
            <>
              <TextInputField
                label="6-character invite code"
                accessibilityLabel="6-character invite code"
                value={inviteCode}
                onChangeText={(text) => setInviteCodeDraft(text.toUpperCase())}
                placeholder="ABCD23"
                autoCapitalize="characters"
                maxLength={6}
              />

              {displayedError ? (
                <AppText variant="meta" tone="expense" accessibilityLiveRegion="assertive">
                  {displayedError}
                </AppText>
              ) : null}

              <Button
                label="Join Household"
                variant="primary"
                loading={isBusy}
                onPress={() => {
                  void handleJoinHousehold();
                }}
              />
            </>
          )}
        </View>
      </Card>

      <Button
        label="Sign Out"
        variant="text"
        disabled={isBusy}
        onPress={() => {
          log.action('Sign Out pressed on onboarding screen');
          void wipeAndSignOut();
        }}
      />
    </Screen>
  );
}
