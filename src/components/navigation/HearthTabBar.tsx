import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText, GlassBar, Icon, type IconName } from '@/components/ui';
import { markInteractionStart } from '@/lib/interaction-perf';
import { colors, motion, radii, shadows, spacing } from '@/theme/tokens';

export interface BottomTabBarProps {
  readonly state: {
    readonly index: number;
    readonly routes: readonly {
      readonly key: string;
      readonly name: string;
      readonly params?: object;
    }[];
  };
  readonly descriptors: Record<
    string,
    { readonly options?: { readonly title?: string } } | undefined
  >;
  readonly emitter?: {
    emit: (options: {
      type: 'tabPress' | 'tabLongPress';
      target: string;
      canPreventDefault?: boolean;
    }) => { readonly defaultPrevented?: boolean } | object;
  };
  readonly navigateToTab?: (routeKey: string) => void;
  readonly navigation?: {
    emit: (event: {
      type: 'tabPress' | 'tabLongPress';
      target: string;
      canPreventDefault?: boolean;
    }) => { defaultPrevented?: boolean };
    navigate: (name: string, params?: object) => void;
  };
}

export interface HearthTabBarProps extends BottomTabBarProps {
  readonly onPressQuickAdd: () => void;
}

const TAB_META: Record<string, { readonly label: string; readonly icon: IconName }> = {
  index: { label: 'Home', icon: 'home' },
  budgets: { label: 'Envelopes', icon: 'budgets' },
  loans: { label: 'Loans', icon: 'loans' },
  activity: { label: 'Activity', icon: 'activity' },
};

const FAB_SIZE = 60;
const FAB_BORDER_WIDTH = 4;

interface TabBarButtonProps {
  readonly routeName: string;
  readonly label: string;
  readonly icon: IconName;
  readonly isFocused: boolean;
  readonly onPress: () => void;
  readonly onLongPress: () => void;
}

function TabBarButton({
  routeName,
  label,
  icon,
  isFocused,
  onPress,
  onLongPress,
}: TabBarButtonProps) {
  const [pressed, setPressed] = useState(false);
  const tintColor = isFocused ? colors.brand : colors.textSecondary;

  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected: isFocused }}
      accessibilityLabel={label}
      testID={`tab-${routeName}`}
      onPress={onPress}
      onLongPress={onLongPress}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      style={{
        flex: 1,
        minWidth: spacing.minTouch,
        minHeight: spacing.minTouch,
        alignItems: 'center',
        justifyContent: 'center',
        gap: 2,
        opacity: pressed ? 0.7 : 1,
      }}
    >
      <Icon name={icon} size={22} color={tintColor} />
      <AppText
        variant="micro"
        weight="semibold"
        numberOfLines={1}
        style={{ color: tintColor }}
      >
        {label}
      </AppText>
    </Pressable>
  );
}

interface QuickAddFabProps {
  readonly onPress: () => void;
}

function QuickAddFab({ onPress }: QuickAddFabProps) {
  const [pressed, setPressed] = useState(false);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Quick add transaction"
      testID="fab-quick-add"
      hitSlop={spacing.md}
      onPress={onPress}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      style={{
        width: FAB_SIZE,
        height: FAB_SIZE,
        borderRadius: FAB_SIZE / 2,
        backgroundColor: colors.brand,
        borderWidth: FAB_BORDER_WIDTH,
        borderColor: colors.bgCanvas,
        alignItems: 'center',
        justifyContent: 'center',
        boxShadow: shadows.fab,
        elevation: 10,
        transform: [{ scale: pressed ? motion.fabPressScale : 1 }],
      }}
    >
      <Icon name="plus" size={28} color={colors.textInverse} />
    </Pressable>
  );
}

export function getTabBarClearance(bottomInset: number): number {
  return (
    spacing.navBase +
    Math.max(bottomInset, spacing.navMinBottom) +
    spacing.navFabProtrusion +
    spacing.md
  );
}

/** Dynamic scroll clearance for content beneath the floating tab bar and FAB. */
export function useTabBarClearance(): number {
  const insets = useSafeAreaInsets();
  return getTabBarClearance(insets.bottom);
}

/**
 * Four-tab `GlassBar` navigation bar with a floating centered `+` action
 * button inside a `pointerEvents="box-none"` wrapper so touches and shadows
 * above the bar are never clipped.
 */
export function HearthTabBar({
  state,
  descriptors,
  emitter,
  navigateToTab,
  navigation,
  onPressQuickAdd,
}: HearthTabBarProps) {
  const insets = useSafeAreaInsets();
  const bottomPadding = Math.max(insets.bottom, spacing.navMinBottom);
  const barHeight = spacing.navBase + bottomPadding;

  const leftRoutes = state.routes.slice(0, 2);
  const rightRoutes = state.routes.slice(2, 4);

  const renderTabButton = (route: (typeof state.routes)[number], routeIndex: number) => {
    const isFocused = state.index === routeIndex;
    const descriptor = descriptors[route.key];
    const meta = TAB_META[route.name] ?? {
      label: descriptor?.options?.title ?? route.name,
      icon: 'home' as IconName,
    };

    const onPress = () => {
      const event = emitter
        ? emitter.emit({
            type: 'tabPress',
            target: route.key,
            canPreventDefault: true,
          })
        : navigation?.emit({
            type: 'tabPress',
            target: route.key,
            canPreventDefault: true,
          });

      const isPrevented =
        event !== undefined &&
        'defaultPrevented' in event &&
        Boolean((event as { defaultPrevented?: boolean }).defaultPrevented);

      if (!isFocused && !isPrevented) {
        markInteractionStart(`tab:${route.name}`, {
          from: state.routes[state.index]?.name ?? null,
        });
        if (navigateToTab) {
          navigateToTab(route.key);
        } else {
          navigation?.navigate(route.name, route.params);
        }
      }
    };

    const onLongPress = () => {
      if (emitter) {
        emitter.emit({
          type: 'tabLongPress',
          target: route.key,
        });
      } else {
        navigation?.emit({
          type: 'tabLongPress',
          target: route.key,
        });
      }
    };

    return (
      <TabBarButton
        key={route.key}
        routeName={route.name}
        label={meta.label}
        icon={meta.icon}
        isFocused={isFocused}
        onPress={onPress}
        onLongPress={onLongPress}
      />
    );
  };

  return (
    <View
      testID="hearth-tab-bar"
      pointerEvents="auto"
      style={{
        height: barHeight + spacing.navFabProtrusion,
        justifyContent: 'flex-end',
        zIndex: 1,
      }}
    >
      <GlassBar
        style={{
          borderTopLeftRadius: radii.card,
          borderTopRightRadius: radii.card,
          overflow: 'hidden',
        }}
      >
        <View
          style={{
            flex: 1,
            flexDirection: 'row',
            alignItems: 'center',
          }}
        >
          {leftRoutes.map((route, idx) => renderTabButton(route, idx))}
          <View style={{ flex: 1, minWidth: FAB_SIZE }} pointerEvents="none" />
          {rightRoutes.map((route, idx) => renderTabButton(route, idx + 2))}
        </View>
      </GlassBar>

      <View
        testID="fab-quick-add-container"
        style={{
          position: 'absolute',
          top: 0,
          alignSelf: 'center',
          width: FAB_SIZE,
          height: FAB_SIZE,
          zIndex: 2,
          elevation: 10,
        }}
      >
        <QuickAddFab onPress={onPressQuickAdd} />
      </View>
    </View>
  );
}
