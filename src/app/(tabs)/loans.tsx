import { useRouter } from 'expo-router';
import { View } from 'react-native';

import { AppText, Badge, Button, Card, Icon, Screen } from '@/components/ui';
import { colors, radii, spacing } from '@/theme/tokens';

export default function LoansPlaceholderScreen() {
  const router = useRouter();

  return (
    <Screen edges={['top']} contentContainerStyle={{ paddingBottom: 120, gap: spacing.lg }}>
      <View style={{ paddingTop: spacing.sm, gap: spacing.xs }}>
        <AppText variant="title">Loans & Debt</AppText>
        <AppText variant="meta" tone="secondary">
          Remaining principal, payoff progress, and due reminders
        </AppText>
      </View>

      <Card style={{ gap: spacing.md }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
          <View
            style={{
              width: 44,
              height: 44,
              borderRadius: radii.pillCard,
              backgroundColor: colors.brandTint,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon name="loans" size={22} color={colors.brand} />
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: spacing.xs }}>
            <Badge label="Coming in Slice 4" tone="brand" />
            <AppText variant="sectionHeading">Loan Payoff Tracker</AppText>
          </View>
        </View>

        <AppText variant="body" tone="secondary">
          Track mortgages, auto loans, and family debts with scheduled payment reminders and
          extra-principal payoff progress.
        </AppText>

        <Button
          label="Back to Home"
          variant="secondary"
          onPress={() => router.navigate('/')}
        />
      </Card>
    </Screen>
  );
}
