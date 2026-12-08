import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText, GlassBar, Icon, type IconName } from '@/components/ui';
import { colors, radii, shadows, spacing } from '@/theme/tokens';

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
  budgets: { label: 'Budgets', icon: 'budgets' },
  loans: { label: 'Loans', icon: 'loans' },
  activity: { label: 'Activity', icon: 'activity' },
};

const FAB_SIZE = 60;
const FAB_BORDER_WIDTH = 4;
const FAB_CENTER_SPACER = 72;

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

    const tintColor = isFocused ? colors.brand : colors.textSecondary;

    return (
      <Pressable
        key={route.key}
        accessibilityRole="tab"
        accessibilityState={{ selected: isFocused }}
        accessibilityLabel={meta.label}
        testID={`tab-${route.name}`}
        onPress={onPress}
        onLongPress={onLongPress}
        style={({ pressed }) => ({
          flex: 1,
          minWidth: spacing.minTouch,
          minHeight: spacing.minTouch,
          alignItems: 'center',
          justifyContent: 'center',
          gap: spacing.xs,
          opacity: pressed ? 0.7 : 1,
        })}
      >
        <Icon name={meta.icon} size={22} color={tintColor} />
        <AppText
          variant="micro"
          weight="semibold"
          numberOfLines={1}
          style={{ color: tintColor }}
        >
          {meta.label}
        </AppText>
      </Pressable>
    );
  };

  return (
    <View
      testID="hearth-tab-bar"
      pointerEvents="box-none"
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 0,
        height: barHeight + spacing.navFabProtrusion,
        justifyContent: 'flex-end',
        zIndex: 1,
      }}
    >
      <GlassBar>
        <View
          style={{
            flex: 1,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          {leftRoutes.map((route, idx) => renderTabButton(route, idx))}
          <View style={{ width: FAB_CENTER_SPACER }} pointerEvents="none" />
          {rightRoutes.map((route, idx) => renderTabButton(route, idx + 2))}
        </View>
      </GlassBar>

      <View
        testID="fab-quick-add-container"
        pointerEvents="box-none"
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          alignItems: 'center',
          zIndex: 2,
        }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Quick add transaction"
          testID="fab-quick-add"
          onPress={onPressQuickAdd}
          style={({ pressed }) => ({
            width: FAB_SIZE,
            height: FAB_SIZE,
            borderRadius: radii.full,
            backgroundColor: colors.brand,
            borderWidth: FAB_BORDER_WIDTH,
            borderColor: colors.bgCanvas,
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: shadows.fab,
            elevation: 10,
            transform: [{ scale: pressed ? 0.92 : 1 }],
          })}
        >
          <Icon name="plus" size={26} color={colors.textInverse} />
        </Pressable>
      </View>
    </View>
  );
}
