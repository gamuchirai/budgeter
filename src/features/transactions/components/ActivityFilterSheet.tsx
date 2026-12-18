import { Modal, Pressable, ScrollView, View } from 'react-native';

import {
  AppText,
  Avatar,
  Button,
  Card,
  Icon,
  IconButton,
  ToggleSwitch,
} from '@/components/ui';
import type { MemberRow } from '@/db/schema';
import { colors, radii, shadows, spacing } from '@/theme/tokens';

export interface ActivityFilterSheetProps {
  readonly visible: boolean;
  readonly members: readonly MemberRow[];
  readonly selectedMemberId: string | null;
  readonly loansOnly: boolean;
  readonly hasReceiptOnly: boolean;
  readonly onSelectMember: (memberId: string | null) => void;
  readonly onToggleLoansOnly: (next: boolean) => void;
  readonly onToggleHasReceiptOnly: (next: boolean) => void;
  readonly onClearSecondaryFilters: () => void;
  readonly onClose: () => void;
}

/** RN Modal housing secondary Activity filters (`Member`, `Loans`, and `Has Receipt`). */
export function ActivityFilterSheet({
  visible,
  members,
  selectedMemberId,
  loansOnly,
  hasReceiptOnly,
  onSelectMember,
  onToggleLoansOnly,
  onToggleHasReceiptOnly,
  onClearSecondaryFilters,
  onClose,
}: ActivityFilterSheetProps) {
  const hasSecondaryFilters =
    selectedMemberId !== null || loansOnly || hasReceiptOnly;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View
        style={{
          flex: 1,
          backgroundColor: colors.scrim,
          justifyContent: 'center',
          padding: spacing.lg,
        }}
      >
        <Pressable
          accessibilityLabel="Close filters"
          onPress={onClose}
          style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }}
        />

        <Card
          testID="activity-filter-sheet"
          style={{
            backgroundColor: colors.bgCard,
            borderRadius: radii.card,
            padding: spacing.lg,
            gap: spacing.md,
            maxHeight: '85%',
            boxShadow: shadows.sheet,
          }}
        >
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: spacing.md,
            }}
          >
            <AppText variant="sectionHeading">Filters</AppText>
            <IconButton
              icon="close"
              variant="ghost"
              accessibilityLabel="Close filters"
              onPress={onClose}
              testID="activity-filter-close"
            />
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ gap: spacing.md }}
          >
            <View style={{ gap: spacing.xs }}>
              <AppText variant="caption" tone="secondary">
                Type & Receipt
              </AppText>

              <View
                style={{
                  minHeight: spacing.minTouch,
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  paddingVertical: spacing.xs,
                  gap: spacing.md,
                }}
              >
                <AppText variant="body" weight="semibold">
                  Loans only
                </AppText>
                <ToggleSwitch
                  value={loansOnly}
                  onValueChange={onToggleLoansOnly}
                  accessibilityLabel="Filter by loan payments only"
                />
              </View>

              <View
                style={{
                  minHeight: spacing.minTouch,
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  paddingVertical: spacing.xs,
                  gap: spacing.md,
                }}
              >
                <AppText variant="body" weight="semibold">
                  Has receipt
                </AppText>
                <ToggleSwitch
                  value={hasReceiptOnly}
                  onValueChange={onToggleHasReceiptOnly}
                  accessibilityLabel="Filter by transactions with receipt"
                />
              </View>
            </View>

            <View style={{ gap: spacing.xs }}>
              <AppText variant="caption" tone="secondary">
                Member
              </AppText>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Everyone"
                accessibilityState={{ selected: selectedMemberId === null }}
                onPress={() => onSelectMember(null)}
                style={{
                  minHeight: spacing.minTouch,
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  paddingHorizontal: spacing.md,
                  paddingVertical: spacing.sm,
                  borderRadius: radii.input,
                  backgroundColor:
                    selectedMemberId === null ? colors.brandTint : colors.bgCanvas,
                  borderWidth: 1,
                  borderColor:
                    selectedMemberId === null ? colors.brand : colors.borderSubtle,
                }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                  <Icon name="users" size={18} color={colors.textPrimary} />
                  <AppText
                    variant="body"
                    weight="semibold"
                    tone={selectedMemberId === null ? 'brand' : 'primary'}
                  >
                    Everyone
                  </AppText>
                </View>
                {selectedMemberId === null ? (
                  <Icon name="check" size={18} color={colors.brand} />
                ) : null}
              </Pressable>

              {members.map((member) => {
                const selected = selectedMemberId === member.id;
                const initial = member.displayName.trim().charAt(0).toUpperCase() || '?';
                return (
                  <Pressable
                    key={member.id}
                    accessibilityRole="button"
                    accessibilityLabel={member.displayName}
                    accessibilityState={{ selected }}
                    onPress={() => onSelectMember(member.id)}
                    style={{
                      minHeight: spacing.minTouch,
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      paddingHorizontal: spacing.md,
                      paddingVertical: spacing.sm,
                      borderRadius: radii.input,
                      backgroundColor: selected ? colors.brandTint : colors.bgCanvas,
                      borderWidth: 1,
                      borderColor: selected ? colors.brand : colors.borderSubtle,
                    }}
                  >
                    <View
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: spacing.sm,
                        flex: 1,
                        minWidth: 0,
                      }}
                    >
                      <Avatar
                        initial={initial}
                        color={member.avatarColor}
                        size="sm"
                      />
                      <AppText
                        variant="body"
                        weight="semibold"
                        numberOfLines={1}
                        tone={selected ? 'brand' : 'primary'}
                        style={{ flexShrink: 1 }}
                      >
                        {member.displayName}
                      </AppText>
                    </View>
                    {selected ? (
                      <Icon name="check" size={18} color={colors.brand} />
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
          </ScrollView>

          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            {hasSecondaryFilters ? (
              <Button
                label="Reset"
                variant="secondary"
                onPress={onClearSecondaryFilters}
                style={{ flex: 1 }}
              />
            ) : null}
            <Button
              label="Done"
              variant="primary"
              onPress={onClose}
              style={{ flex: 1 }}
            />
          </View>
        </Card>
      </View>
    </Modal>
  );
}
