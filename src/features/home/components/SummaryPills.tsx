import { View } from 'react-native';

import { AppText, Card } from '@/components/ui';
import { formatCurrencyCents } from '@/lib/currency';
import { spacing } from '@/theme/tokens';

export interface SummaryPillsProps {
  readonly currencyCode: string;
  readonly periodIncomeCents: number;
  readonly totalOutflowCents: number;
}

export function SummaryPills({
  currencyCode,
  periodIncomeCents,
  totalOutflowCents,
}: SummaryPillsProps) {
  const incomeLabel =
    periodIncomeCents === 0
      ? formatCurrencyCents(0, currencyCode)
      : `+${formatCurrencyCents(periodIncomeCents, currencyCode)}`;

  const expensesLabel =
    totalOutflowCents === 0
      ? formatCurrencyCents(0, currencyCode)
      : `-${formatCurrencyCents(totalOutflowCents, currencyCode)}`;

  return (
    <View style={{ flexDirection: 'row', gap: spacing.md }}>
      <Card style={{ flex: 1, minWidth: 0, gap: spacing.xs }}>
        <AppText variant="caption" tone="secondary" numberOfLines={1}>
          Income
        </AppText>
        <AppText
          variant="pillStat"
          tone={periodIncomeCents === 0 ? 'primary' : 'income'}
          tabular
          numberOfLines={1}
          adjustsFontSizeToFit
          testID="home-income-pill-value"
        >
          {incomeLabel}
        </AppText>
      </Card>

      <Card style={{ flex: 1, minWidth: 0, gap: spacing.xs }}>
        <AppText variant="caption" tone="secondary" numberOfLines={1}>
          Expenses
        </AppText>
        <AppText
          variant="pillStat"
          tone={totalOutflowCents === 0 ? 'primary' : 'expense'}
          tabular
          numberOfLines={1}
          adjustsFontSizeToFit
          testID="home-expenses-pill-value"
        >
          {expensesLabel}
        </AppText>
      </Card>
    </View>
  );
}
