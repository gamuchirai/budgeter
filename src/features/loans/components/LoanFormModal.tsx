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
  IconButton,
  TextInputField,
  useOverlayInsets,
} from '@/components/ui';
import { colors, radii, shadows, spacing } from '@/theme/tokens';
import { formatBpsForInput, formatCentsForInput } from '../form-parsers';
import type { LoanCardItem } from '../queries';
import type { LoanFormSubmission } from '../use-loans-dashboard';

const PRESET_LOAN_ICONS = ['🏠', '🚗', '💳', '🎓', '🏥', '🛋️', '💼', '⚡'] as const;

export interface LoanFormModalProps {
  readonly visible: boolean;
  readonly mode: 'create' | 'edit';
  readonly editingItem: LoanCardItem | null;
  readonly currencyCode: string;
  readonly error: string | null;
  readonly isSubmitting: boolean;
  readonly onSave: (submission: LoanFormSubmission) => boolean;
  readonly onClose: () => void;
}

/** React Native modal for creating or editing a household loan. */
export function LoanFormModal(props: LoanFormModalProps) {
  return (
    <Modal visible={props.visible} transparent animationType="slide" onRequestClose={props.onClose}>
      {props.visible ? <LoanFormContent {...props} /> : null}
    </Modal>
  );
}

function LoanFormContent({
  mode,
  editingItem,
  currencyCode,
  error,
  isSubmitting,
  onSave,
  onClose,
}: LoanFormModalProps) {
  const existingLoan = mode === 'edit' ? editingItem?.loan ?? null : null;

  const [name, setName] = useState(existingLoan?.name ?? '');
  const [lender, setLender] = useState(existingLoan?.lender ?? '');
  const [icon, setIcon] = useState(existingLoan?.icon ?? '💳');
  const [originalPrincipalText, setOriginalPrincipalText] = useState(
    existingLoan ? formatCentsForInput(existingLoan.originalPrincipalCents, currencyCode) : '',
  );
  const [minimumPaymentText, setMinimumPaymentText] = useState(
    existingLoan ? formatCentsForInput(existingLoan.minimumPaymentCents, currencyCode) : '',
  );
  const [aprText, setAprText] = useState(
    existingLoan ? formatBpsForInput(existingLoan.interestRateBps) : '',
  );
  const [dueDayOfMonth, setDueDayOfMonth] = useState<number>(existingLoan?.dueDayOfMonth ?? 1);
  const { topInset, bottomPadding } = useOverlayInsets();

  const existingIcon = existingLoan?.icon;
  const iconOptions =
    existingIcon &&
    !PRESET_LOAN_ICONS.includes(existingIcon as (typeof PRESET_LOAN_ICONS)[number])
      ? [existingIcon, ...PRESET_LOAN_ICONS]
      : [...PRESET_LOAN_ICONS];

  const isJpy = (currencyCode || 'USD').trim().toUpperCase() === 'JPY';

  const handleSubmit = () => {
    onSave({
      loanId: existingLoan?.id ?? null,
      name,
      lender,
      icon,
      originalPrincipalText,
      minimumPaymentText,
      aprText,
      dueDayOfMonth,
    });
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
        accessibilityLabel="Dismiss loan form"
        onPress={onClose}
      />
      <View
        style={{
          backgroundColor: colors.bgCard,
          borderTopLeftRadius: radii.sheet,
          borderTopRightRadius: radii.sheet,
          paddingTop: spacing.md,
          paddingBottom: bottomPadding,
          paddingHorizontal: spacing.lg,
          maxHeight: '90%',
          gap: spacing.md,
          boxShadow: shadows.sheet,
        }}
      >
        <View style={{ alignItems: 'center' }}>
          <View
            style={{
              width: 40,
              height: 4,
              borderRadius: radii.track,
              backgroundColor: colors.grabber,
            }}
          />
        </View>

        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <AppText variant="title">{mode === 'edit' ? 'Edit Loan' : 'Add Loan'}</AppText>
          <IconButton
            icon="close"
            accessibilityLabel="Close loan form"
            onPress={onClose}
          />
        </View>

        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ gap: spacing.md, paddingBottom: spacing.md }}
        >
          <TextInputField
            label="Loan Name"
            accessibilityLabel="Loan Name"
            value={name}
            onChangeText={setName}
            maxLength={60}
            placeholder="e.g. Car Loan"
          />

          <TextInputField
            label="Lender (optional)"
            accessibilityLabel="Lender"
            value={lender}
            onChangeText={setLender}
            maxLength={120}
            placeholder="e.g. Chase Auto"
          />

          <View style={{ gap: spacing.xs }}>
            <AppText variant="caption" tone="secondary">
              Icon
            </AppText>
            <ChipGroup>
              {iconOptions.map((emoji) => (
                <Chip
                  key={emoji}
                  emoji={emoji}
                  label={emoji}
                  selected={icon === emoji}
                  onPress={() => setIcon(emoji)}
                  accessibilityLabel={`Icon ${emoji}`}
                />
              ))}
            </ChipGroup>
          </View>

          <TextInputField
            label="Original Principal"
            accessibilityLabel="Original Principal"
            value={originalPrincipalText}
            onChangeText={setOriginalPrincipalText}
            keyboardType={isJpy ? 'number-pad' : 'decimal-pad'}
            placeholder={isJpy ? '1200000' : '12000.00'}
          />

          <View style={{ gap: spacing.xs }}>
            <AppText variant="caption" tone="secondary">
              Due Day of Month (1 to 31)
            </AppText>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                backgroundColor: colors.surfaceSubtle,
                borderRadius: radii.input,
                paddingHorizontal: spacing.sm,
                paddingVertical: spacing.xs,
              }}
            >
              <Button
                variant="soft"
                label="-"
                accessibilityLabel="Decrease due day"
                disabled={dueDayOfMonth <= 1}
                onPress={() => setDueDayOfMonth((prev) => Math.max(1, prev - 1))}
              />
              <AppText variant="pillStat" tabular accessibilityLabel={`Due day ${dueDayOfMonth}`}>
                Day {dueDayOfMonth}
              </AppText>
              <Button
                variant="soft"
                label="+"
                accessibilityLabel="Increase due day"
                disabled={dueDayOfMonth >= 31}
                onPress={() => setDueDayOfMonth((prev) => Math.min(31, prev + 1))}
              />
            </View>
          </View>

          <TextInputField
            label="Minimum Monthly Payment (optional)"
            accessibilityLabel="Minimum Monthly Payment"
            value={minimumPaymentText}
            onChangeText={setMinimumPaymentText}
            keyboardType={isJpy ? 'number-pad' : 'decimal-pad'}
            placeholder={isJpy ? '42000' : '420.00'}
          />

          <TextInputField
            label="APR % (optional)"
            accessibilityLabel="APR percent"
            value={aprText}
            onChangeText={setAprText}
            keyboardType="decimal-pad"
            placeholder="e.g. 5.49"
          />

          {error ? (
            <AppText variant="meta" tone="expense" accessibilityRole="alert">
              {error}
            </AppText>
          ) : null}
        </ScrollView>

        <View style={{ gap: spacing.sm }}>
          <Button
            variant="primary"
            label={mode === 'edit' ? 'Save Loan' : 'Add Loan'}
            loading={isSubmitting}
            disabled={isSubmitting}
            onPress={handleSubmit}
          />
          <Button variant="secondary" label="Cancel" onPress={onClose} />
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}
