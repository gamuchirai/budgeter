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
  Icon,
  TextInputField,
  useOverlayInsets,
} from '@/components/ui';
import { formatCurrencyCents } from '@/lib/currency';
import { toLocalCalendarDate } from '@/lib/period';
import { useAppStore } from '@/store/app-store';
import { colors, radii, spacing } from '@/theme/tokens';
import { syncEngine } from '../../sync/engine';
import { useSyncStore } from '../../sync/store';
import { computeSalarySplitAllocations } from '../math';
import { getEnvelopeSnapshot } from '../queries';
import { applySalarySplit } from '../repository';

export interface SalarySplitSheetProps {
  readonly visible: boolean;
  readonly householdId: string;
  readonly actorMemberId: string;
  readonly currencyCode: string;
  readonly baseCents: number;
  readonly occurredAtMs?: number;
  readonly sourceTitle?: string;
  readonly onClose: () => void;
}

function formatCentsInput(cents: number, decimals: number): string {
  if (cents <= 0) {
    return '0';
  }
  if (decimals === 0) {
    return String(cents);
  }
  return (cents / 10 ** decimals).toFixed(decimals);
}

function parseAmountInput(raw: string, decimals: number): number {
  const cleaned = raw.replace(/[^0-9.]/g, '');
  if (!cleaned) {
    return 0;
  }
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num <= 0) {
    return 0;
  }
  return Math.round(num * 10 ** decimals);
}

/**
 * Sequential modal sheet for splitting a newly logged salary or Ready to Assign
 * cash across active expense envelopes using saved percentages with manual
 * per-envelope overrides.
 */
export function SalarySplitSheet(props: SalarySplitSheetProps) {
  return (
    <Modal visible={props.visible} transparent animationType="slide" onRequestClose={props.onClose}>
      {props.visible ? <SalarySplitContent {...props} /> : null}
    </Modal>
  );
}

function SalarySplitContent({
  householdId,
  actorMemberId,
  currencyCode,
  baseCents,
  occurredAtMs,
  sourceTitle,
  onClose,
}: SalarySplitSheetProps) {
  const { topInset, bottomPadding } = useOverlayInsets();
  const bumpDataRevision = useAppStore((s) => s.bumpDataRevision);
  const showToast = useAppStore((s) => s.showToast);
  const decimals = (currencyCode || 'USD').trim().toUpperCase() === 'JPY' ? 0 : 2;

  const snapshot = useMemo(() => {
    const res = getEnvelopeSnapshot({
      householdId,
      currentDate: toLocalCalendarDate(new Date()),
      selectedOffset: 0,
    });
    return res.ok ? res.value : null;
  }, [householdId]);

  const effectiveBaseCents = useMemo(() => {
    if (!snapshot) {
      return Math.max(0, baseCents);
    }
    return Math.max(0, Math.min(baseCents, snapshot.readyToAssignCents));
  }, [baseCents, snapshot]);

  const [amountsByCategory, setAmountsByCategory] = useState<Record<string, string>>(() => {
    if (!snapshot) {
      return {};
    }
    const prefilled = computeSalarySplitAllocations(
      effectiveBaseCents,
      snapshot.envelopes.map((e) => ({
        category: e.category,
        splitBasisPoints: e.splitBasisPoints,
      })),
    );
    const next: Record<string, string> = {};
    for (const item of prefilled) {
      next[item.categoryId] = formatCentsInput(item.amountCents, decimals);
    }
    return next;
  });
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const totalAllocatedCents = useMemo(() => {
    if (!snapshot) {
      return 0;
    }
    return snapshot.envelopes.reduce((sum, env) => {
      return sum + parseAmountInput(amountsByCategory[env.category.id] ?? '0', decimals);
    }, 0);
  }, [snapshot, amountsByCategory, decimals]);

  const remainingCents = effectiveBaseCents - totalAllocatedCents;

  const handleConfirm = () => {
    if (!snapshot || submitting) {
      return;
    }
    if (totalAllocatedCents <= 0) {
      setError('Assign at least one amount greater than 0.');
      return;
    }
    if (totalAllocatedCents > snapshot.readyToAssignCents) {
      setError('Total split exceeds Ready to Assign cash.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const allocations = snapshot.envelopes.map((env) => ({
        categoryId: env.category.id,
        amountCents: parseAmountInput(amountsByCategory[env.category.id] ?? '0', decimals),
      }));

      const res = applySalarySplit({
        householdId,
        actorMemberId,
        allocations,
        occurredAtMs: occurredAtMs ?? Date.now(),
        note: sourceTitle ? `Split from ${sourceTitle}` : 'Salary split',
      });

      if (!res.ok) {
        setError(res.error.message);
        return;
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
      showToast('Salary split across envelopes');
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
        accessibilityLabel="Dismiss salary split"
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
            <AppText variant="title">Split into Envelopes</AppText>
            <AppText variant="meta" tone="secondary">
              {sourceTitle
                ? `${sourceTitle} · ${formatCurrencyCents(effectiveBaseCents, currencyCode)} to assign`
                : `${formatCurrencyCents(effectiveBaseCents, currencyCode)} Ready to Assign`}
            </AppText>
          </View>
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close salary split"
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
            backgroundColor: remainingCents < 0 ? colors.badgeDangerBg : colors.brandTint,
            borderRadius: radii.input,
            paddingHorizontal: spacing.md,
            paddingVertical: spacing.sm,
          }}
        >
          <AppText variant="caption" weight="semibold" tone={remainingCents < 0 ? 'expense' : 'brand'}>
            {remainingCents < 0 ? 'Over assigned' : 'Remaining to assign'}
          </AppText>
          <AppText
            variant="pillStat"
            tabular
            tone={remainingCents < 0 ? 'expense' : 'brand'}
          >
            {formatCurrencyCents(Math.abs(remainingCents), currencyCode)}
          </AppText>
        </View>

        <ScrollView style={{ maxHeight: 340 }} contentContainerStyle={{ gap: spacing.sm }}>
          {snapshot?.envelopes.map((env) => {
            const pct = (env.splitBasisPoints / 100).toFixed(env.splitBasisPoints % 100 === 0 ? 0 : 1);
            return (
              <View
                key={env.category.id}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: spacing.sm,
                  paddingVertical: spacing.xs,
                  borderBottomWidth: 1,
                  borderBottomColor: colors.borderSubtle,
                }}
              >
                <View style={{ flex: 1, gap: 2 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
                    <AppText variant="body">{env.category.icon}</AppText>
                    <AppText variant="body" weight="semibold" numberOfLines={1}>
                      {env.category.name}
                    </AppText>
                    {env.splitBasisPoints > 0 ? (
                      <Badge label={`${pct}%`} tone="neutral" />
                    ) : null}
                  </View>
                  <AppText variant="caption" tone="secondary" tabular>
                    Available: {formatCurrencyCents(env.availableCents, currencyCode)}
                  </AppText>
                </View>
                <View style={{ width: 120 }}>
                  <TextInputField
                    label=""
                    value={amountsByCategory[env.category.id] ?? '0'}
                    onChangeText={(text) =>
                      setAmountsByCategory((prev) => ({
                        ...prev,
                        [env.category.id]: text,
                      }))
                    }
                    keyboardType={decimals === 0 ? 'number-pad' : 'decimal-pad'}
                    accessibilityLabel={`Split amount for ${env.category.name}`}
                  />
                </View>
              </View>
            );
          })}
        </ScrollView>

        {error ? (
          <AppText variant="caption" tone="expense">
            {error}
          </AppText>
        ) : null}

        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          <View style={{ flex: 1 }}>
            <Button variant="secondary" label="Skip for now" onPress={onClose} />
          </View>
          <View style={{ flex: 1 }}>
            <Button
              variant="primary"
              label={submitting ? 'Splitting…' : 'Confirm Split'}
              onPress={handleConfirm}
              disabled={submitting || totalAllocatedCents <= 0 || remainingCents < 0}
            />
          </View>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}
