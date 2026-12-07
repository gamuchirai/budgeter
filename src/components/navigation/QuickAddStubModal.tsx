import { Modal, Pressable, View } from 'react-native';

import { AppText, Badge, Button, Icon } from '@/components/ui';
import { useAppStore } from '@/store/app-store';
import { colors, radii, shadows, spacing } from '@/theme/tokens';

/**
 * Temporary Slice 1 modal stub opened by the global `+` FAB or the Home
 * `LoanReminderBanner` `Pay` CTA. Replaced by the full Quick Add sheet in Slice 2.
 */
export function QuickAddStubModal() {
  const isOpen = useAppStore((s) => s.isQuickAddOpen);
  const context = useAppStore((s) => s.quickAddStubContext);
  const setQuickAddOpen = useAppStore((s) => s.setQuickAddOpen);

  const isLoanBanner = context === 'loan_banner';

  return (
    <Modal
      visible={isOpen}
      transparent
      animationType="slide"
      onRequestClose={() => setQuickAddOpen(false)}
    >
      <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: colors.scrim }}>
        <Pressable
          style={{ flex: 1 }}
          accessibilityRole="button"
          accessibilityLabel="Dismiss quick add"
          onPress={() => setQuickAddOpen(false)}
        />
        <View
          style={{
            backgroundColor: colors.bgCard,
            borderTopLeftRadius: radii.sheet,
            borderTopRightRadius: radii.sheet,
            paddingHorizontal: spacing.xl,
            paddingTop: spacing.md,
            paddingBottom: spacing['2xl'],
            gap: spacing.lg,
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
              gap: spacing.md,
            }}
          >
            <View style={{ flex: 1, minWidth: 0, gap: spacing.xs }}>
              <Badge label={isLoanBanner ? 'Loan Payment Mode' : 'Slice 2 Preview'} tone="brand" />
              <AppText variant="title">
                {isLoanBanner ? 'Log Loan Payment' : 'Quick Add Transaction'}
              </AppText>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close quick add"
              onPress={() => setQuickAddOpen(false)}
              style={{
                minWidth: spacing.minTouch,
                minHeight: spacing.minTouch,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Icon name="close" size={22} color={colors.textSecondary} />
            </Pressable>
          </View>

          <AppText variant="body" tone="secondary">
            {isLoanBanner
              ? 'Fast loan payment entry with prefilled principal tracking arrives in Slice 2 & Slice 4.'
              : 'Under-5-second expense and income capture with custom keypad and receipt scanning arrives in Slice 2.'}
          </AppText>

          <Button
            label="Close"
            variant="secondary"
            onPress={() => setQuickAddOpen(false)}
          />
        </View>
      </View>
    </Modal>
  );
}
