import { getApp } from '@react-native-firebase/app';
import { getAuth } from '@react-native-firebase/auth';
import { useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  View,
} from 'react-native';

import {
  AppText,
  Badge,
  Button,
  Chip,
  ChipGroup,
  Icon,
  TextInputField,
  useOverlayInsets,
} from '@/components/ui';
import { useAppStore } from '@/store/app-store';
import { colors, radii, spacing } from '@/theme/tokens';
import { syncEngine } from '../../sync/engine';
import { useSyncStore } from '../../sync/store';
import type { EnvelopeCategoryComputation } from '../math';
import { setLoanPaymentEnvelope, updateCategorySplitRules } from '../repository';

export interface SplitRulesSheetProps {
  readonly visible: boolean;
  readonly householdId: string;
  readonly actorMemberId: string;
  readonly actorRole: 'admin' | 'member';
  readonly envelopes: readonly EnvelopeCategoryComputation[];
  readonly activeLoanEnvelopeCategoryId: string | null;
  readonly onClose: () => void;
}

function parsePercentToBps(raw: string): number {
  const cleaned = raw.replace(/[^0-9.]/g, '');
  if (!cleaned) {
    return 0;
  }
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num <= 0) {
    return 0;
  }
  return Math.min(10000, Math.round(num * 100));
}

/**
 * Modal sheet for viewing/editing admin-only `envelope_split_rules`
 * percentages (`sum <= 100%`) and configuring the Loan Payment envelope.
 */
export function SplitRulesSheet(props: SplitRulesSheetProps) {
  return (
    <Modal visible={props.visible} transparent animationType="slide" onRequestClose={props.onClose}>
      {props.visible ? <SplitRulesContent {...props} /> : null}
    </Modal>
  );
}

function SplitRulesContent({
  householdId,
  actorMemberId,
  actorRole,
  envelopes,
  activeLoanEnvelopeCategoryId,
  onClose,
}: SplitRulesSheetProps) {
  const { topInset, bottomPadding } = useOverlayInsets();
  const bumpDataRevision = useAppStore((s) => s.bumpDataRevision);
  const showToast = useAppStore((s) => s.showToast);
  const isAdmin = actorRole === 'admin';

  const [percentByCategory, setPercentByCategory] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    for (const env of envelopes) {
      initial[env.category.id] =
        env.splitBasisPoints > 0
          ? String(Number((env.splitBasisPoints / 100).toFixed(2)))
          : '0';
    }
    return initial;
  });

  const [selectedLoanCategoryId, setSelectedLoanCategoryId] = useState<string | null>(
    activeLoanEnvelopeCategoryId,
  );
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const totalBps = useMemo(() => {
    return envelopes.reduce((sum, env) => {
      return sum + parsePercentToBps(percentByCategory[env.category.id] ?? '0');
    }, 0);
  }, [envelopes, percentByCategory]);

  const totalPctLabel = (totalBps / 100).toFixed(totalBps % 100 === 0 ? 0 : 1);

  const handleSave = () => {
    if (!isAdmin || submitting) {
      return;
    }
    if (totalBps > 10000) {
      setError('Total split percentages cannot exceed 100%.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const splits = envelopes.map((env) => ({
        categoryId: env.category.id,
        splitBasisPoints: parsePercentToBps(percentByCategory[env.category.id] ?? '0'),
      }));

      const rulesRes = updateCategorySplitRules({
        householdId,
        actorMemberId,
        splits,
      });
      if (!rulesRes.ok) {
        setError(rulesRes.error.message);
        return;
      }

      if (selectedLoanCategoryId !== activeLoanEnvelopeCategoryId) {
        const loanRes = setLoanPaymentEnvelope({
          householdId,
          actorMemberId,
          categoryId: selectedLoanCategoryId,
        });
        if (!loanRes.ok) {
          setError(loanRes.error.message);
          return;
        }
      }

      bumpDataRevision();
      useSyncStore.getState().refreshCountsFromDb();
      try {
        if (getAuth(getApp()).currentUser?.uid) {
          void syncEngine.flushOutbox(householdId);
        }
      } catch {
        // Ignore Firebase auth check in test/offline mode
      }
      onClose();
      showToast('Salary split rules saved');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={{
        flex: 1,
        justifyContent: 'flex-end',
        backgroundColor: colors.scrim,
        paddingTop: topInset,
      }}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <Pressable
        style={{ flex: 1 }}
        accessibilityRole="button"
        accessibilityLabel="Dismiss split rules"
        onPress={onClose}
      />
      <View
        style={{
          backgroundColor: colors.bgCard,
          borderTopLeftRadius: radii.sheet,
          borderTopRightRadius: radii.sheet,
          paddingTop: spacing.md,
          paddingHorizontal: spacing.lg,
          paddingBottom: bottomPadding,
          maxHeight: '88%',
          gap: spacing.md,
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <View style={{ flex: 1, gap: 2 }}>
            <AppText variant="title">Salary Split Rules</AppText>
            <AppText variant="meta" tone="secondary">
              {isAdmin
                ? 'Set default paycheck percentages and loan payment envelope'
                : 'Read-only: only household admins can edit split rules'}
            </AppText>
          </View>
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close split rules"
            style={{
              width: spacing.minTouch,
              height: spacing.minTouch,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon name="close" size={20} color={colors.textSecondary} />
          </Pressable>
        </View>

        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            backgroundColor: totalBps > 10000 ? colors.badgeDangerBg : colors.brandTint,
            borderRadius: radii.input,
            paddingHorizontal: spacing.md,
            paddingVertical: spacing.sm,
          }}
        >
          <AppText variant="caption" weight="semibold" tone={totalBps > 10000 ? 'expense' : 'brand'}>
            Total allocated
          </AppText>
          <AppText variant="pillStat" tabular tone={totalBps > 10000 ? 'expense' : 'brand'}>
            {totalPctLabel}% / 100%
          </AppText>
        </View>

        <ScrollView style={{ maxHeight: 360 }} contentContainerStyle={{ gap: spacing.md }}>
          <View style={{ gap: spacing.xs }}>
            {envelopes.map((env) => {
              const pctText = percentByCategory[env.category.id] ?? '0';
              return (
                <View
                  key={env.category.id}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: spacing.sm,
                    paddingVertical: spacing.xs,
                    borderBottomWidth: 1,
                    borderBottomColor: colors.borderSubtle,
                  }}
                >
                  <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
                    <AppText variant="body">{env.category.icon}</AppText>
                    <AppText variant="body" weight="semibold" numberOfLines={1}>
                      {env.category.name}
                    </AppText>
                  </View>
                  {isAdmin ? (
                    <View style={{ width: 96 }}>
                      <TextInputField
                        label=""
                        value={pctText}
                        onChangeText={(text) =>
                          setPercentByCategory((prev) => ({
                            ...prev,
                            [env.category.id]: text,
                          }))
                        }
                        keyboardType="decimal-pad"
                        accessibilityLabel={`Split percentage for ${env.category.name}`}
                      />
                    </View>
                  ) : (
                    <Badge label={`${pctText}%`} tone="neutral" />
                  )}
                </View>
              );
            })}
          </View>

          <View style={{ gap: spacing.xs }}>
            <AppText variant="caption" weight="semibold" tone="secondary">
              Loan payment envelope
            </AppText>
            <ChipGroup>
              {envelopes.map((env) => (
                <Chip
                  key={`loan-env-${env.category.id}`}
                  label={`${env.category.icon} ${env.category.name}`}
                  selected={selectedLoanCategoryId === env.category.id}
                  onPress={isAdmin ? () => setSelectedLoanCategoryId(env.category.id) : undefined}
                />
              ))}
            </ChipGroup>
          </View>
        </ScrollView>

        {error ? (
          <AppText variant="caption" tone="expense">
            {error}
          </AppText>
        ) : null}

        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          <View style={{ flex: 1 }}>
            <Button variant="secondary" label="Close" onPress={onClose} />
          </View>
          {isAdmin ? (
            <View style={{ flex: 1 }}>
              <Button
                variant="primary"
                label={submitting ? 'Saving…' : 'Save Rules'}
                onPress={handleSave}
                disabled={submitting || totalBps > 10000}
              />
            </View>
          ) : null}
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}
