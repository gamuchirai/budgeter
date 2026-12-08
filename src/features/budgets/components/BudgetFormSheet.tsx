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
  Icon,
  TextInputField,
  useOverlayInsets,
} from '@/components/ui';
import { type CategoryRow } from '@/db/schema';
import { colors, radii, shadows, spacing } from '@/theme/tokens';

export interface BudgetFormSheetProps {
  readonly visible: boolean;
  readonly mode: 'create' | 'edit';
  readonly categories: readonly CategoryRow[];
  readonly budgetedCategoryIds: ReadonlySet<string>;
  readonly initialCategoryId: string | null;
  readonly initialAmountText: string;
  readonly currencyCode: string;
  readonly error: string | null;
  readonly isSubmitting: boolean;
  readonly onOpenNewCategory: (draftAmountText: string, currentCategoryId: string | null) => void;
  readonly onSave: (categoryId: string | null, amountText: string) => void;
  readonly onClose: () => void;
}

/**
 * Create/Edit monthly budget modal with category selection (disabled for
 * already-budgeted categories in create mode, locked in edit mode),
 * currency-aware limit input, and `New category` handoff.
 */
export function BudgetFormSheet(props: BudgetFormSheetProps) {
  return (
    <Modal visible={props.visible} transparent animationType="slide" onRequestClose={props.onClose}>
      {props.visible ? <BudgetFormContent {...props} /> : null}
    </Modal>
  );
}

function BudgetFormContent({
  mode,
  categories,
  budgetedCategoryIds,
  initialCategoryId,
  initialAmountText,
  currencyCode,
  error,
  isSubmitting,
  onOpenNewCategory,
  onSave,
  onClose,
}: BudgetFormSheetProps) {
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(initialCategoryId);
  const [amountText, setAmountText] = useState(initialAmountText);
  const { topInset, bottomPadding } = useOverlayInsets();

  const isJpy = (currencyCode || 'USD').trim().toUpperCase() === 'JPY';
  const lockedCategory = categories.find((cat) => cat.id === selectedCategoryId) ?? null;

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
          accessibilityLabel="Dismiss budget form"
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
            maxHeight: '86%',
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

          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <AppText variant="title">{mode === 'edit' ? 'Edit Budget' : 'New Budget'}</AppText>
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close budget form"
              style={{
                minWidth: spacing.minTouch,
                minHeight: spacing.minTouch,
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: radii.full,
              }}
            >
              <Icon name="close" size={20} color={colors.textSecondary} />
            </Pressable>
          </View>

          {error ? (
            <View
              accessibilityRole="alert"
              style={{
                padding: spacing.md,
                borderRadius: radii.input,
                backgroundColor: colors.badgeDangerBg,
                borderWidth: 1,
                borderColor: colors.badgeDangerBorder,
              }}
            >
              <AppText variant="caption" weight="semibold" tone="expense">
                {error}
              </AppText>
            </View>
          ) : null}

          {mode === 'edit' && lockedCategory ? (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: spacing.md,
                padding: spacing.md,
                borderRadius: radii.pillCard,
                backgroundColor: colors.surfaceMuted,
              }}
            >
              <AppText variant="sectionHeading">{lockedCategory.icon}</AppText>
              <AppText variant="body" weight="semibold">
                {lockedCategory.name}
              </AppText>
            </View>
          ) : (
            <View style={{ gap: spacing.sm }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <AppText variant="caption" tone="secondary">
                  Expense category
                </AppText>
                <Pressable
                  onPress={() => onOpenNewCategory(amountText, selectedCategoryId)}
                  accessibilityRole="button"
                  accessibilityLabel="New category"
                  style={{
                    minHeight: spacing.minTouch,
                    minWidth: spacing.minTouch,
                    paddingHorizontal: spacing.sm,
                    justifyContent: 'center',
                  }}
                >
                  <AppText variant="caption" weight="bold" tone="brand">
                    + New category
                  </AppText>
                </Pressable>
              </View>

              {selectedCategoryId === null ? (
                <View
                  style={{
                    padding: spacing.md,
                    borderRadius: radii.input,
                    backgroundColor: colors.surfaceSubtle,
                    gap: spacing.xs,
                  }}
                >
                  <AppText variant="meta" tone="secondary">
                    All expense categories already have a budget this month. Add a new category to
                    create another budget.
                  </AppText>
                </View>
              ) : null}

              <ScrollView style={{ maxHeight: 168 }} showsVerticalScrollIndicator={false}>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
                  {categories.map((cat) => {
                    const isAlreadyBudgeted = budgetedCategoryIds.has(cat.id);
                    const isSelected = selectedCategoryId === cat.id;
                    return (
                      <Pressable
                        key={cat.id}
                        disabled={isAlreadyBudgeted}
                        onPress={() => setSelectedCategoryId(cat.id)}
                        accessibilityRole="button"
                        accessibilityState={{ selected: isSelected, disabled: isAlreadyBudgeted }}
                        accessibilityLabel={
                          isAlreadyBudgeted ? `${cat.name}, Already set` : cat.name
                        }
                        style={{
                          minHeight: spacing.minTouch,
                          paddingHorizontal: spacing.md,
                          paddingVertical: spacing.xs,
                          borderRadius: radii.full,
                          borderWidth: 1,
                          borderColor: isSelected ? colors.brand : colors.borderSubtle,
                          backgroundColor: isSelected
                            ? colors.brandTint
                            : isAlreadyBudgeted
                              ? colors.surfaceSubtle
                              : colors.bgCard,
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: spacing.xs,
                          opacity: isAlreadyBudgeted ? 0.55 : 1,
                        }}
                      >
                        <AppText variant="body">{cat.icon}</AppText>
                        <AppText
                          variant="caption"
                          weight="semibold"
                          tone={isSelected ? 'brand' : 'primary'}
                        >
                          {cat.name}
                        </AppText>
                        {isAlreadyBudgeted ? (
                          <AppText variant="micro" tone="secondary">
                            · Already set
                          </AppText>
                        ) : null}
                      </Pressable>
                    );
                  })}
                </View>
              </ScrollView>
            </View>
          )}

          <TextInputField
            label={`Monthly limit (${currencyCode.toUpperCase()})`}
            value={amountText}
            onChangeText={setAmountText}
            keyboardType={isJpy ? 'number-pad' : 'decimal-pad'}
            placeholder={isJpy ? '50000' : '500.00'}
            accessibilityLabel="Monthly budget limit"
          />

          <View style={{ flexDirection: 'row', gap: spacing.sm, paddingTop: spacing.xs }}>
            <Button label="Cancel" variant="secondary" onPress={onClose} style={{ flex: 1 }} />
            <Button
              label="Save Budget"
              variant="primary"
              disabled={selectedCategoryId === null || isSubmitting}
              loading={isSubmitting}
              onPress={() => onSave(selectedCategoryId, amountText)}
              style={{ flex: 1 }}
            />
          </View>
          </View>
        </KeyboardAvoidingView>
  );
}
