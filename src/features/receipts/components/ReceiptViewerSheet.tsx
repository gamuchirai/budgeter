import { useEffect, useState } from 'react';
import { Image, Modal, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText, Card, Icon } from '@/components/ui';
import type { ReceiptRow } from '@/db/schema';
import { formatCurrencyCents } from '@/lib/currency';
import { formatShortCalendarDate, toLocalCalendarDate } from '@/lib/period';
import { colors, radii, spacing } from '@/theme/tokens';
import type { ReceiptLineItemDto } from '@/types/receipt';
import { receiptFileExists, resolveReceiptFileUri } from '../files';

export interface ReceiptViewerSheetProps {
  readonly receipt: ReceiptRow;
}

function parseLineItems(lineItemsJson: string): ReceiptLineItemDto[] {
  try {
    const parsed: unknown = JSON.parse(lineItemsJson);
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed as ReceiptLineItemDto[];
  } catch {
    return [];
  }
}

/**
 * Receipt paper card displaying synced merchant, purchase date, totals in the
 * receipt currency, line items, and local photo thumbnail when on the scanning
 * device.
 */
export function ReceiptViewerSheet({ receipt }: ReceiptViewerSheetProps) {
  const insets = useSafeAreaInsets();
  const [photoExists, setPhotoExists] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);

  const resolvedUri = resolveReceiptFileUri(receipt.localImageUri);
  const lineItems = parseLineItems(receipt.lineItemsJson);

  useEffect(() => {
    let active = true;
    if (!receipt.localImageUri) {
      return;
    }
    void receiptFileExists(receipt.localImageUri).then((exists) => {
      if (active) {
        setPhotoExists(exists);
      }
    });
    return () => {
      active = false;
    };
  }, [receipt.localImageUri]);

  const effectivePhotoExists = Boolean(receipt.localImageUri) && photoExists;

  const purchaseDateLabel =
    receipt.purchasedAtMs !== null
      ? formatShortCalendarDate(
          toLocalCalendarDate(new Date(receipt.purchasedAtMs)),
          true,
        )
      : null;

  return (
    <View style={{ gap: spacing.sm }}>
      <Card
        padding="default"
        style={{
          backgroundColor: colors.receiptPaper,
          borderColor: colors.borderSubtle,
          borderWidth: 1,
          gap: spacing.sm,
        }}
      >
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <AppText
            variant="caption"
            weight="bold"
            style={{ color: colors.receiptInk }}
          >
            {receipt.merchant}
          </AppText>
          {purchaseDateLabel ? (
            <AppText
              variant="mono"
              tabular
              style={{ color: colors.receiptInk }}
            >
              {purchaseDateLabel}
            </AppText>
          ) : null}
        </View>

        <View
          style={{
            borderTopWidth: 1,
            borderBottomWidth: 1,
            borderColor: colors.borderSubtle,
            borderStyle: 'dashed',
            paddingVertical: spacing.xs,
            gap: spacing.xs,
          }}
        >
          {lineItems.length === 0 ? (
            <AppText variant="mono" style={{ color: colors.textSecondary }}>
              No line items recorded
            </AppText>
          ) : (
            lineItems.map((item, idx) => (
              <View
                key={`viewer-item-${idx}`}
                style={{
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  gap: spacing.sm,
                }}
              >
                <AppText
                  variant="mono"
                  style={{ flex: 1, color: colors.receiptInk }}
                  numberOfLines={2}
                >
                  {item.quantity !== 1 ? `${item.quantity}x ` : ''}
                  {item.description}
                </AppText>
                <AppText
                  variant="mono"
                  tabular
                  style={{ color: colors.receiptInk }}
                >
                  {formatCurrencyCents(item.totalCents, receipt.currencyCode)}
                </AppText>
              </View>
            ))
          )}
        </View>

        {receipt.taxCents !== null ? (
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <AppText variant="mono" style={{ color: colors.receiptInk }}>
              TAX
            </AppText>
            <AppText variant="mono" tabular style={{ color: colors.receiptInk }}>
              {formatCurrencyCents(receipt.taxCents, receipt.currencyCode)}
            </AppText>
          </View>
        ) : null}

        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <AppText variant="mono" weight="bold" style={{ color: colors.receiptInk }}>
            TOTAL ({receipt.currencyCode})
          </AppText>
          <AppText variant="mono" weight="bold" tabular style={{ color: colors.receiptInk }}>
            {formatCurrencyCents(receipt.totalCents, receipt.currencyCode)}
          </AppText>
        </View>
      </Card>

      {effectivePhotoExists && resolvedUri ? (
        <Pressable
          onPress={() => setPreviewOpen(true)}
          accessibilityRole="button"
          accessibilityLabel="Open full screen receipt photo"
          style={{
            minHeight: spacing.minTouch,
            borderRadius: radii.select,
            borderWidth: 1,
            borderColor: colors.borderSubtle,
            backgroundColor: colors.bgCanvas,
            padding: spacing.sm,
            flexDirection: 'row',
            alignItems: 'center',
            gap: spacing.sm,
          }}
        >
          <Image
            source={{ uri: resolvedUri }}
            style={{
              width: 48,
              height: 48,
              borderRadius: radii.select,
              backgroundColor: colors.surfaceMuted,
            }}
          />
          <View style={{ flex: 1 }}>
            <AppText variant="caption" weight="semibold">
              Receipt photo
            </AppText>
            <AppText variant="meta" tone="secondary">
              Tap to view full screen on this device
            </AppText>
          </View>
          <Icon name="chevronRight" size={18} color={colors.textSecondary} />
        </Pressable>
      ) : (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: spacing.xs,
            paddingHorizontal: spacing.xs,
          }}
        >
          <Icon name="receipt" size={16} color={colors.textSecondary} />
          <AppText variant="meta" tone="secondary">
            Photo stored on scanning device only
          </AppText>
        </View>
      )}

      <Modal
        visible={previewOpen}
        animationType="fade"
        transparent={false}
        onRequestClose={() => setPreviewOpen(false)}
      >
        <View
          style={{
            flex: 1,
            backgroundColor: colors.cameraBackdrop,
            paddingTop: insets.top + spacing.md,
            paddingBottom: insets.bottom + spacing.md,
            paddingHorizontal: spacing.lg,
          }}
        >
          <View style={{ alignItems: 'flex-end' }}>
            <Pressable
              onPress={() => setPreviewOpen(false)}
              accessibilityRole="button"
              accessibilityLabel="Close full screen receipt photo"
              style={{
                minWidth: spacing.minTouch,
                minHeight: spacing.minTouch,
                borderRadius: radii.full,
                backgroundColor: colors.surfaceDarkTranslucent,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Icon name="close" size={22} color={colors.textInverse} />
            </Pressable>
          </View>
          {resolvedUri ? (
            <Image
              source={{ uri: resolvedUri }}
              resizeMode="contain"
              style={{ flex: 1, width: '100%' }}
            />
          ) : null}
        </View>
      </Modal>
    </View>
  );
}
