import {
  BottomSheetBackdrop,
  BottomSheetModal,
  BottomSheetScrollView,
  type BottomSheetBackdropProps,
} from '@gorhom/bottom-sheet';
import { useCallback, useEffect, useRef } from 'react';
import { Pressable, View } from 'react-native';

import { AppText, Avatar, Icon, IconButton, useOverlayInsets } from '@/components/ui';
import type { MemberRow } from '@/db/schema';
import { colors, radii, shadows, spacing } from '@/theme/tokens';

export interface MemberFilterSheetProps {
  readonly visible: boolean;
  readonly members: readonly MemberRow[];
  readonly selectedMemberId: string | null;
  readonly onSelectMember: (memberId: string | null) => void;
  readonly onDismiss: () => void;
}

/** Bottom sheet for filtering Activity by `Everyone` or a specific active household member. */
export function MemberFilterSheet({
  visible,
  members,
  selectedMemberId,
  onSelectMember,
  onDismiss,
}: MemberFilterSheetProps) {
  const sheetRef = useRef<BottomSheetModal>(null);
  const isPresentedRef = useRef(false);
  const { topInset, bottomPadding } = useOverlayInsets();

  useEffect(() => {
    if (visible) {
      isPresentedRef.current = true;
      sheetRef.current?.present();
    } else if (isPresentedRef.current) {
      isPresentedRef.current = false;
      sheetRef.current?.dismiss();
    }
  }, [visible]);

  const handleDismiss = useCallback(() => {
    isPresentedRef.current = false;
    onDismiss();
  }, [onDismiss]);

  const renderBackdrop = useCallback(
    (props: BottomSheetBackdropProps) => (
      <BottomSheetBackdrop
        {...props}
        appearsOnIndex={0}
        disappearsOnIndex={-1}
        pressBehavior="close"
      />
    ),
    [],
  );

  const handleSelect = useCallback(
    (memberId: string | null) => {
      onSelectMember(memberId);
      onDismiss();
    },
    [onSelectMember, onDismiss],
  );

  return (
    <BottomSheetModal
      ref={sheetRef}
      topInset={topInset}
      enableDynamicSizing
      enablePanDownToClose
      onDismiss={handleDismiss}
      backdropComponent={renderBackdrop}
      handleIndicatorStyle={{ backgroundColor: colors.grabber, width: 40, height: 4 }}
      backgroundStyle={{
        backgroundColor: colors.bgCard,
        borderTopLeftRadius: radii.sheet,
        borderTopRightRadius: radii.sheet,
        boxShadow: shadows.sheet,
      }}
    >
      <BottomSheetScrollView
        contentContainerStyle={{
          paddingHorizontal: spacing.lg,
          paddingBottom: bottomPadding,
          gap: spacing.sm,
        }}
      >
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: spacing.xs,
          }}
        >
          <AppText variant="sectionHeading" weight="extrabold">
            Filter by Member
          </AppText>
          <IconButton
            icon="close"
            accessibilityLabel="Close member filter"
            onPress={() => sheetRef.current?.dismiss()}
          />
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Everyone"
          accessibilityState={{ selected: selectedMemberId === null }}
          onPress={() => handleSelect(null)}
          style={{
            minHeight: spacing.minTouch,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingHorizontal: spacing.md,
            paddingVertical: spacing.sm,
            borderRadius: radii.input,
            backgroundColor: selectedMemberId === null ? colors.brandTint : colors.bgCard,
            borderWidth: 1,
            borderColor: selectedMemberId === null ? colors.brand : colors.borderSubtle,
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
            <Icon name="users" size={20} color={colors.textPrimary} />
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
          const isSelected = selectedMemberId === member.id;
          const initial = member.displayName.trim().charAt(0).toUpperCase() || '?';
          return (
            <Pressable
              key={member.id}
              accessibilityRole="button"
              accessibilityLabel={member.displayName}
              accessibilityState={{ selected: isSelected }}
              onPress={() => handleSelect(member.id)}
              style={{
                minHeight: spacing.minTouch,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                paddingHorizontal: spacing.md,
                paddingVertical: spacing.sm,
                borderRadius: radii.input,
                backgroundColor: isSelected ? colors.brandTint : colors.bgCard,
                borderWidth: 1,
                borderColor: isSelected ? colors.brand : colors.borderSubtle,
              }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                <Avatar initial={initial} color={member.avatarColor} size="sm" />
                <AppText
                  variant="body"
                  weight="semibold"
                  tone={isSelected ? 'brand' : 'primary'}
                >
                  {member.displayName}
                </AppText>
              </View>
              {isSelected ? <Icon name="check" size={18} color={colors.brand} /> : null}
            </Pressable>
          );
        })}
      </BottomSheetScrollView>
    </BottomSheetModal>
  );
}
