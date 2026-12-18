import { View, type StyleProp, type ViewStyle } from 'react-native';

import { AppText } from './AppText';
import type { IconName } from './Icon';
import { IconButton, type IconButtonVariant } from './IconButton';
import { colors, radii, spacing } from '@/theme/tokens';

export interface ScreenHeaderAction {
  readonly icon: IconName;
  readonly onPress: () => void;
  readonly accessibilityLabel: string;
  readonly variant?: IconButtonVariant;
  readonly showDot?: boolean;
  readonly dotColor?: string;
  readonly testID?: string;
}

export interface ScreenHeaderProps {
  readonly title?: string;
  readonly left?: ScreenHeaderAction;
  readonly right?: ScreenHeaderAction;
  readonly style?: StyleProp<ViewStyle>;
  readonly testID?: string;
}

function HeaderActionSlot({ action }: { readonly action?: ScreenHeaderAction }) {
  if (!action) {
    return (
      <View
        style={{
          width: spacing.minTouch,
          height: spacing.minTouch,
          flexShrink: 0,
        }}
      />
    );
  }

  return (
    <View style={{ position: 'relative', flexShrink: 0 }}>
      <IconButton
        variant={action.variant ?? 'surface'}
        icon={action.icon}
        onPress={action.onPress}
        accessibilityLabel={action.accessibilityLabel}
        testID={action.testID}
      />
      {action.showDot ? (
        <View
          pointerEvents="none"
          testID={action.testID ? `${action.testID}-dot` : undefined}
          style={{
            position: 'absolute',
            top: spacing.xs,
            right: spacing.xs,
            width: 9,
            height: 9,
            borderRadius: radii.full,
            backgroundColor: action.dotColor ?? colors.coral,
            borderWidth: 1.5,
            borderColor: colors.bgCard,
          }}
        />
      ) : null}
    </View>
  );
}

/** Shared 3-slot top bar with 44pt circular touch targets and optional centered title. */
export function ScreenHeader({
  title,
  left,
  right,
  style,
  testID,
}: ScreenHeaderProps) {
  return (
    <View
      testID={testID}
      style={[
        {
          minHeight: spacing.screenHeaderMinHeight,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: spacing.sm,
        },
        style,
      ]}
    >
      <HeaderActionSlot action={left} />
      <View style={{ flex: 1, minWidth: 0, alignItems: 'center', justifyContent: 'center' }}>
        {title ? (
          <AppText
            variant="sectionHeading"
            numberOfLines={1}
            style={{ textAlign: 'center' }}
          >
            {title}
          </AppText>
        ) : null}
      </View>
      <HeaderActionSlot action={right} />
    </View>
  );
}
