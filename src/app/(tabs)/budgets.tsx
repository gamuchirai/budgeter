import { useRouter } from 'expo-router';
import { View } from 'react-native';

import { AppText, Badge, Button, Card, Icon, Screen } from '@/components/ui';
import { colors, radii, spacing } from '@/theme/tokens';

export default function BudgetsPlaceholderScreen() {
  const router = useRouter();

  return (
    <Screen edges={['top']} contentContainerStyle={{ paddingBottom: 120, gap: spacing.lg }}>
      <View style={{ paddingTop: spacing.sm, gap: spacing.xs }}>
        <AppText variant="title">Monthly Budgets</AppText>
        <AppText variant="meta" tone="secondary">
          Per-category spending caps and threshold alerts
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
            <Icon name="budgets" size={22} color={colors.brand} />
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: spacing.xs }}>
            <Badge label="Coming in Slice 3" tone="brand" />
            <AppText variant="sectionHeading">Category Budgets & Alerts</AppText>
          </View>
        </View>

        <AppText variant="body" tone="secondary">
          Track monthly category caps with color-coded progress bars, copy limits from last month,
          and monitor household spending in real time.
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
