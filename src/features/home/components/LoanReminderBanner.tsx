import { View } from 'react-native';

import { AppText, Button } from '@/components/ui';
import { formatCurrencyCents } from '@/lib/currency';
import { colors, radii, spacing } from '@/theme/tokens';
import { type HomeLoanReminder } from '../queries';

export interface LoanReminderBannerProps {
  readonly reminder: HomeLoanReminder;
  readonly currencyCode: string;
  readonly onDismiss: () => void;
  readonly onPay: () => void;
}

export function LoanReminderBanner({
  reminder,
  currencyCode,
  onDismiss,
  onPay,
}: LoanReminderBannerProps) {
  const summary =
    reminder.minimumPaymentCents !== null
      ? `${reminder.name} · ${formatCurrencyCents(reminder.minimumPaymentCents, currencyCode)} ${reminder.dueLabel}`
      : `${reminder.name} · ${reminder.dueLabel}`;

  return (
    <View
      testID="home-loan-reminder-banner"
      style={{
        backgroundColor: colors.brandTint,
        borderColor: colors.brandTintBorder,
        borderWidth: 1,
        borderRadius: radii.cta,
        padding: spacing.lg,
        gap: spacing.md,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        <View
          style={{
            width: 36,
            height: 36,
            borderRadius: radii.select,
            backgroundColor: colors.bgCard,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <AppText variant="body">{reminder.icon}</AppText>
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <AppText variant="micro" weight="bold" tone="brand">
            UPCOMING LOAN PAYMENT
          </AppText>
          <AppText variant="body" weight="semibold" numberOfLines={2}>
            {summary}
          </AppText>
        </View>
      </View>

      <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.sm }}>
        <Button
          label="Dismiss"
          variant="text"
          accessibilityLabel={`Dismiss reminder for ${reminder.name}`}
          onPress={onDismiss}
        />
        <Button
          label="Pay"
          variant="pill"
          accessibilityLabel={`Pay ${reminder.name}`}
          onPress={onPay}
        />
      </View>
    </View>
  );
}
