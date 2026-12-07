import { useRouter } from 'expo-router';
import { View } from 'react-native';

import { AppText, Badge, Button, Card, Icon, Screen } from '@/components/ui';
import { colors, radii, spacing } from '@/theme/tokens';

export default function ActivityPlaceholderScreen() {
  const router = useRouter();

  return (
    <Screen edges={['top']} contentContainerStyle={{ paddingBottom: 120, gap: spacing.lg }}>
      <View style={{ paddingTop: spacing.sm, gap: spacing.xs }}>
        <AppText variant="title">Activity Ledger</AppText>
        <AppText variant="meta" tone="secondary">
          Searchable family expenses, income, and receipts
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
            <Icon name="activity" size={22} color={colors.brand} />
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: spacing.xs }}>
            <Badge label="Coming in Slice 2" tone="brand" />
            <AppText variant="sectionHeading">Search & Filter Ledger</AppText>
          </View>
        </View>

        <AppText variant="body" tone="secondary">
          Browse every household transaction with instant search, type and member filters, and
          attached receipt previews.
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
