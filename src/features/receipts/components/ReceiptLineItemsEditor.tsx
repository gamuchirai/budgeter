import { Pressable, TextInput, View } from 'react-native';

import { AppText, Icon } from '@/components/ui';
import { formatCurrencyCents } from '@/lib/currency';
import { colors, radii, spacing } from '@/theme/tokens';
import type { ReceiptLineItemDto } from '@/types/receipt';
import { MAX_LINE_ITEM_DESCRIPTION_LENGTH } from '../line-items';

export interface ReceiptLineItemsEditorProps {
  readonly items: readonly ReceiptLineItemDto[];
  readonly currencyCode: string;
  readonly truncated?: boolean;
  readonly onChangeItems: (nextItems: ReceiptLineItemDto[]) => void;
}

/**
 * Compact line-item editor that lets users update descriptions/totals or
 * remove rows without altering transaction or receipt totals.
 */
export function ReceiptLineItemsEditor({
  items,
  currencyCode,
  truncated = false,
  onChangeItems,
}: ReceiptLineItemsEditorProps) {
  const handleUpdateDescription = (index: number, description: string) => {
    const next = items.map((item, i) =>
      i === index
        ? { ...item, description: description.slice(0, MAX_LINE_ITEM_DESCRIPTION_LENGTH) }
        : item,
    );
    onChangeItems(next);
  };

  const handleUpdateTotal = (index: number, raw: string) => {
    const digits = raw.replace(/[^0-9]/g, '');
    const cents = digits ? Number.parseInt(digits, 10) : 0;
    const next = items.map((item, i) =>
      i === index
        ? {
            ...item,
            totalCents: Number.isFinite(cents) ? cents : 0,
            unitPriceCents:
              item.quantity === 1
                ? Number.isFinite(cents)
                  ? cents
                  : 0
                : item.unitPriceCents,
          }
        : item,
    );
    onChangeItems(next);
  };

  const handleDeleteRow = (index: number) => {
    onChangeItems(items.filter((_, i) => i !== index));
  };

  return (
    <View style={{ gap: spacing.sm }}>
      {truncated ? (
        <View
          style={{
            backgroundColor: colors.badgeWarnBg,
            borderRadius: radii.select,
            paddingHorizontal: spacing.sm,
            paddingVertical: spacing.xs,
          }}
        >
          <AppText variant="caption" style={{ color: colors.badgeWarnText }}>
            Some trailing line items were trimmed to stay within storage limits.
          </AppText>
        </View>
      ) : null}

      {items.length === 0 ? (
        <AppText variant="meta" tone="secondary">
          No line items extracted.
        </AppText>
      ) : (
        items.map((item, index) => (
          <View
            key={`line-item-${index}`}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: spacing.xs,
              backgroundColor: colors.bgCanvas,
              borderRadius: radii.select,
              borderWidth: 1,
              borderColor: colors.borderSubtle,
              paddingHorizontal: spacing.sm,
              paddingVertical: spacing.xs,
            }}
          >
            <TextInput
              value={item.description}
              onChangeText={(text) => handleUpdateDescription(index, text)}
              maxLength={MAX_LINE_ITEM_DESCRIPTION_LENGTH}
              placeholder="Item description"
              placeholderTextColor={colors.textSecondary}
              accessibilityLabel={`Line item ${index + 1} description`}
              style={{
                flex: 1,
                minHeight: spacing.minTouch,
                color: colors.textPrimary,
                fontSize: 13,
              }}
            />
            <TextInput
              value={String(item.totalCents)}
              onChangeText={(text) => handleUpdateTotal(index, text)}
              keyboardType="number-pad"
              placeholder="0"
              placeholderTextColor={colors.textSecondary}
              accessibilityLabel={`Line item ${index + 1} minor units (${formatCurrencyCents(item.totalCents, currencyCode)})`}
              style={{
                width: 68,
                minHeight: spacing.minTouch,
                textAlign: 'right',
                color: colors.textPrimary,
                fontVariant: ['tabular-nums'],
                fontSize: 13,
              }}
            />
            <Pressable
              onPress={() => handleDeleteRow(index)}
              accessibilityRole="button"
              accessibilityLabel={`Remove line item ${index + 1}`}
              style={{
                minWidth: spacing.minTouch,
                minHeight: spacing.minTouch,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Icon name="trash" size={18} color={colors.expenseText} />
            </Pressable>
          </View>
        ))
      )}
    </View>
  );
}
