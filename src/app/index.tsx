import { Link } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Pressable, View } from 'react-native';

import { AppText } from '@/components/ui';
import { colors, radii, spacing } from '@/theme/tokens';

export default function BootScreen() {
  return (
    <View
      className="flex-1 items-center justify-center px-6"
      style={{ backgroundColor: colors.bgCanvas }}
    >
      <StatusBar style="dark" />
      <AppText variant="hero">Hearth</AppText>
      <AppText
        variant="body"
        tone="secondary"
        style={{ marginTop: spacing.sm, textAlign: 'center' }}
      >
        Family finance and fast capture foundation ready.
      </AppText>
      {__DEV__ ? (
        <Link href="/design-system" asChild>
          <Pressable
            accessibilityRole="link"
            accessibilityLabel="Open UI Showcase"
            style={({ pressed }) => ({
              marginTop: spacing.xl,
              minHeight: spacing.minTouch,
              minWidth: spacing.minTouch,
              paddingHorizontal: spacing.xl,
              borderRadius: radii.full,
              backgroundColor: colors.brand,
              alignItems: 'center',
              justifyContent: 'center',
              opacity: pressed ? 0.9 : 1,
            })}
          >
            <AppText variant="cta" tone="inverse">
              UI Showcase
            </AppText>
          </Pressable>
        </Link>
      ) : null}
    </View>
  );
}
