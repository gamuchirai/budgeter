import { Pressable, View } from 'react-native';

import { AppText, Icon, type IconName } from '@/components/ui';
import { colors, radii, shadows, spacing } from '@/theme/tokens';

export interface HomeQuickActionsProps {
  readonly onPressExpense: () => void;
  readonly onPressIncome: () => void;
  readonly onPressScanReceipt: () => void;
  readonly onPressEnvelopes: () => void;
}

interface QuickActionItem {
  readonly key: string;
  readonly label: string;
  readonly icon: IconName;
  readonly iconColor: string;
  readonly onPress: () => void;
}

export function HomeQuickActions({
  onPressExpense,
  onPressIncome,
  onPressScanReceipt,
  onPressEnvelopes,
}: HomeQuickActionsProps) {
  const actions: readonly QuickActionItem[] = [
    {
      key: 'expense',
      label: 'Expense',
      icon: 'arrowDown',
      iconColor: colors.expenseText,
      onPress: onPressExpense,
    },
    {
      key: 'income',
      label: 'Income',
      icon: 'arrowUp',
      iconColor: colors.incomeText,
      onPress: onPressIncome,
    },
    {
      key: 'scan-receipt',
      label: 'Scan Receipt',
      icon: 'camera',
      iconColor: colors.brand,
      onPress: onPressScanReceipt,
    },
    {
      key: 'envelopes',
      label: 'Envelopes',
      icon: 'budgets',
      iconColor: colors.brand,
      onPress: onPressEnvelopes,
    },
  ];

  return (
    <View
      testID="home-quick-actions"
      style={{
        flexDirection: 'row',
        gap: spacing.sm,
      }}
    >
      {actions.map((action) => (
        <Pressable
          key={action.key}
          accessibilityRole="button"
          accessibilityLabel={action.label}
          testID={`quick-action-${action.key}`}
          onPress={action.onPress}
          style={({ pressed }) => ({
            flex: 1,
            minHeight: spacing.minTouch,
            alignItems: 'center',
            gap: spacing.xs,
            opacity: pressed ? 0.75 : 1,
          })}
        >
          <View
            style={{
              width: 56,
              height: 56,
              borderRadius: radii.pillCard,
              backgroundColor: colors.bgCard,
              borderWidth: 1,
              borderColor: colors.borderSubtle,
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: shadows.card,
            }}
          >
            <Icon name={action.icon} size={22} color={action.iconColor} />
          </View>
          <AppText
            variant="micro"
            numberOfLines={1}
            adjustsFontSizeToFit
            style={{ textAlign: 'center' }}
          >
            {action.label}
          </AppText>
        </Pressable>
      ))}
    </View>
  );
}
