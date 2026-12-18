import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, View } from 'react-native';

import {
  AppText,
  Button,
  Icon,
  TextInputField,
  useOverlayInsets,
} from '@/components/ui';
import { categoryAccents, colors, radii, shadows, spacing } from '@/theme/tokens';

const CURATED_EMOJIS = [
  '🛒',
  '🍽️',
  '💡',
  '🚗',
  '🧸',
  '🏠',
  '📺',
  '🏥',
  '🐾',
  '✈️',
  '🎁',
  '🛍️',
] as const;

const DEFAULT_EMOJI = '🛍️';
const DEFAULT_ACCENT = '#3B82F6';

export interface CategoryFormModalProps {
  readonly visible: boolean;
  readonly mode?: 'create' | 'edit';
  readonly initialValues?: {
    readonly name: string;
    readonly icon: string;
    readonly colorToken: string;
  };
  readonly error: string | null;
  readonly isSubmitting: boolean;
  readonly onSave: (input: {
    readonly name: string;
    readonly icon: string;
    readonly colorToken: string;
  }) => void;
  readonly onClose: () => void;
}

/**
 * Sequential modal for creating or editing an expense envelope category.
 */
export function CategoryFormModal(props: CategoryFormModalProps) {
  return (
    <Modal visible={props.visible} transparent animationType="slide" onRequestClose={props.onClose}>
      {props.visible ? <CategoryFormContent {...props} /> : null}
    </Modal>
  );
}

function CategoryFormContent({
  mode = 'create',
  initialValues,
  error,
  isSubmitting,
  onSave,
  onClose,
}: CategoryFormModalProps) {
  const [name, setName] = useState(initialValues?.name ?? '');
  const [selectedEmoji, setSelectedEmoji] = useState<string>(initialValues?.icon ?? DEFAULT_EMOJI);
  const [selectedColor, setSelectedColor] = useState<string>(
    initialValues?.colorToken ?? DEFAULT_ACCENT,
  );
  const { topInset, bottomPadding } = useOverlayInsets();
  const isEdit = mode === 'edit';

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
          accessibilityLabel="Dismiss category form"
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
            <AppText variant="title">{isEdit ? 'Edit Envelope' : 'New Envelope'}</AppText>
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close envelope form"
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

          <TextInputField
            label="Envelope name"
            value={name}
            onChangeText={setName}
            maxLength={40}
            placeholder="e.g. Pet Care"
            accessibilityLabel="Envelope name"
          />

          <View style={{ gap: spacing.xs }}>
            <AppText variant="caption" tone="secondary">
              Icon
            </AppText>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
              {CURATED_EMOJIS.map((emoji) => {
                const isSelected = selectedEmoji === emoji;
                return (
                  <Pressable
                    key={emoji}
                    onPress={() => setSelectedEmoji(emoji)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isSelected }}
                    accessibilityLabel={`Select icon ${emoji}`}
                    style={{
                      minWidth: spacing.minTouch,
                      minHeight: spacing.minTouch,
                      borderRadius: radii.select,
                      borderWidth: 1,
                      borderColor: isSelected ? colors.brand : colors.borderSubtle,
                      backgroundColor: isSelected ? colors.brandTint : colors.surfaceMuted,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <AppText variant="sectionHeading">{emoji}</AppText>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={{ gap: spacing.xs }}>
            <AppText variant="caption" tone="secondary">
              Color accent
            </AppText>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
              {categoryAccents.map((accent) => {
                const isSelected = selectedColor === accent;
                return (
                  <Pressable
                    key={accent}
                    onPress={() => setSelectedColor(accent)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isSelected }}
                    accessibilityLabel={`Select color ${accent}`}
                    style={{
                      minWidth: spacing.minTouch,
                      minHeight: spacing.minTouch,
                      borderRadius: radii.full,
                      borderWidth: 2,
                      borderColor: isSelected ? colors.textPrimary : colors.borderSubtle,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <View
                      style={{
                        width: 24,
                        height: 24,
                        borderRadius: radii.full,
                        backgroundColor: accent,
                      }}
                    />
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={{ flexDirection: 'row', gap: spacing.sm, paddingTop: spacing.xs }}>
            <Button label="Cancel" variant="secondary" onPress={onClose} style={{ flex: 1 }} />
            <Button
              label={isEdit ? 'Save Changes' : 'Save Envelope'}
              variant="primary"
              disabled={name.trim().length === 0 || isSubmitting}
              loading={isSubmitting}
              onPress={() =>
                onSave({
                  name: name.trim(),
                  icon: selectedEmoji,
                  colorToken: selectedColor,
                })
              }
              style={{ flex: 1 }}
            />
          </View>
        </View>
      </KeyboardAvoidingView>
  );
}
