import { getApp } from '@react-native-firebase/app';
import { getAuth } from '@react-native-firebase/auth';
import { useState } from 'react';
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
  Button,
  Chip,
  ChipGroup,
  Icon,
  TextInputField,
  useOverlayInsets,
} from '@/components/ui';
import { formatCurrencyCents } from '@/lib/currency';
import { useAppStore } from '@/store/app-store';
import { colors, radii, spacing } from '@/theme/tokens';
import { syncEngine } from '../../sync/engine';
import { useSyncStore } from '../../sync/store';
import type { EnvelopeCategoryComputation } from '../math';
import { createEnvelopeTransfer } from '../repository';

export interface EnvelopeTransferSheetProps {
  readonly visible: boolean;
  readonly householdId: string;
  readonly actorMemberId: string;
  readonly currencyCode: string;
  readonly envelopes: readonly EnvelopeCategoryComputation[];
  readonly readyToAssignCents: number;
  readonly initialFromCategoryId?: string | null;
  readonly initialToCategoryId?: string | null;
  readonly onClose: () => void;
}

function parseAmountCents(raw: string, decimals: number): number {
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
 * Sequential modal sheet for moving funds between two active expense
 * envelopes or between Ready to Assign (`null`) and an envelope.
 */
export function EnvelopeTransferSheet(props: EnvelopeTransferSheetProps) {
  return (
    <Modal visible={props.visible} transparent animationType="slide" onRequestClose={props.onClose}>
      {props.visible ? <EnvelopeTransferContent {...props} /> : null}
    </Modal>
  );
}

function EnvelopeTransferContent({
  householdId,
  actorMemberId,
  currencyCode,
  envelopes,
  readyToAssignCents,
  initialFromCategoryId,
  initialToCategoryId,
  onClose,
}: EnvelopeTransferSheetProps) {
  const { topInset, bottomPadding } = useOverlayInsets();
  const bumpDataRevision = useAppStore((s) => s.bumpDataRevision);
  const showToast = useAppStore((s) => s.showToast);
  const decimals = (currencyCode || 'USD').trim().toUpperCase() === 'JPY' ? 0 : 2;

  const defaultFrom =
    initialFromCategoryId !== undefined
      ? initialFromCategoryId
      : readyToAssignCents > 0
        ? null
        : (envelopes.find((e) => e.availableCents > 0 && e.category.id !== initialToCategoryId)
            ?.category.id ?? null);

  const defaultTo =
    initialToCategoryId !== undefined
      ? initialToCategoryId
      : (envelopes.find((e) => e.category.id !== defaultFrom)?.category.id ?? null);

  const [fromCategoryId, setFromCategoryId] = useState<string | null>(defaultFrom);
  const [toCategoryId, setToCategoryId] = useState<string | null>(defaultTo);
  const [amountText, setAmountText] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleConfirm = () => {
    if (submitting) {
      return;
    }
    const amountCents = parseAmountCents(amountText, decimals);
    if (amountCents <= 0) {
      setError('Enter an amount greater than 0.');
      return;
    }
    if (fromCategoryId === toCategoryId) {
      setError('Source and destination must differ.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = createEnvelopeTransfer({
        householdId,
        actorMemberId,
        fromCategoryId,
        toCategoryId,
        amountCents,
        note: note.trim() || null,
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
      showToast('Envelope transfer saved');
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
        accessibilityLabel="Dismiss transfer sheet"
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
          <AppText variant="title">Move Envelope Funds</AppText>
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close transfer sheet"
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

        <ScrollView style={{ maxHeight: 380 }} contentContainerStyle={{ gap: spacing.md }}>
          <View style={{ gap: spacing.xs }}>
            <AppText variant="caption" weight="semibold" tone="secondary">
              From
            </AppText>
            <ChipGroup>
              <Chip
                label={`Ready to Assign (${formatCurrencyCents(readyToAssignCents, currencyCode)})`}
                selected={fromCategoryId === null}
                onPress={() => setFromCategoryId(null)}
              />
              {envelopes.map((env) => (
                <Chip
                  key={`from-${env.category.id}`}
                  label={`${env.category.icon} ${env.category.name} (${formatCurrencyCents(env.availableCents, currencyCode)})`}
                  selected={fromCategoryId === env.category.id}
                  onPress={() => setFromCategoryId(env.category.id)}
                />
              ))}
            </ChipGroup>
          </View>

          <View style={{ gap: spacing.xs }}>
            <AppText variant="caption" weight="semibold" tone="secondary">
              To
            </AppText>
            <ChipGroup>
              <Chip
                label="Ready to Assign"
                selected={toCategoryId === null}
                onPress={() => setToCategoryId(null)}
              />
              {envelopes.map((env) => (
                <Chip
                  key={`to-${env.category.id}`}
                  label={`${env.category.icon} ${env.category.name} (${formatCurrencyCents(env.availableCents, currencyCode)})`}
                  selected={toCategoryId === env.category.id}
                  onPress={() => setToCategoryId(env.category.id)}
                />
              ))}
            </ChipGroup>
          </View>

          <TextInputField
            label="Amount"
            value={amountText}
            onChangeText={setAmountText}
            placeholder={decimals === 0 ? '0' : '0.00'}
            keyboardType={decimals === 0 ? 'number-pad' : 'decimal-pad'}
            accessibilityLabel="Transfer amount"
          />

          <TextInputField
            label="Note (optional)"
            value={note}
            onChangeText={setNote}
            placeholder="Cover groceries overage"
            accessibilityLabel="Transfer note"
          />
        </ScrollView>

        {error ? (
          <AppText variant="caption" tone="expense">
            {error}
          </AppText>
        ) : null}

        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          <View style={{ flex: 1 }}>
            <Button variant="secondary" label="Cancel" onPress={onClose} />
          </View>
          <View style={{ flex: 1 }}>
            <Button
              variant="primary"
              label={submitting ? 'Moving…' : 'Transfer'}
              onPress={handleConfirm}
              disabled={submitting}
            />
          </View>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}
