import { Modal, Pressable, View } from 'react-native';

import { AppText, Card, Icon, IconBadge, IconButton } from '@/components/ui';
import { colors, radii, shadows, spacing } from '@/theme/tokens';
import { type HomeAlert } from '../queries';

export interface HomeAlertsSheetProps {
  readonly visible: boolean;
  readonly alerts: readonly HomeAlert[];
  readonly onClose: () => void;
  readonly onSelectLoanAlert: (loanId: string) => void;
  readonly onSelectEnvelopeAlert: () => void;
}

export function HomeAlertsSheet({
  visible,
  alerts,
  onClose,
  onSelectLoanAlert,
  onSelectEnvelopeAlert,
}: HomeAlertsSheetProps) {
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View
        style={{
          flex: 1,
          backgroundColor: colors.scrim,
          justifyContent: 'center',
          padding: spacing.lg,
        }}
      >
        <Pressable
          accessibilityLabel="Close alerts"
          onPress={onClose}
          style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }}
        />

        <Card
          testID="home-alerts-sheet"
          style={{
            backgroundColor: colors.bgCard,
            borderRadius: radii.card,
            padding: spacing.lg,
            gap: spacing.md,
            boxShadow: shadows.sheet,
          }}
        >
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: spacing.md,
            }}
          >
            <AppText variant="sectionHeading">Alerts</AppText>
            <IconButton
              icon="close"
              variant="ghost"
              accessibilityLabel="Close alerts"
              onPress={onClose}
              testID="home-alerts-close"
            />
          </View>

          {alerts.length === 0 ? (
            <View
              testID="home-alerts-empty"
              style={{ alignItems: 'center', paddingVertical: spacing.lg, gap: spacing.xs }}
            >
              <Icon name="bell" size={28} color={colors.textSecondary} />
              <AppText variant="body" weight="semibold">
                All caught up
              </AppText>
              <AppText variant="meta" tone="secondary" style={{ textAlign: 'center' }}>
                No upcoming loan reminders or envelope warnings right now.
              </AppText>
            </View>
          ) : (
            <View style={{ gap: spacing.sm }}>
              {alerts.map((alert) => {
                const isLoan = alert.kind === 'loan_due';
                const badgeBg = isLoan
                  ? colors.brandTint
                  : alert.tier === 'over'
                    ? colors.badgeDangerBg
                    : colors.badgeWarnBg;

                return (
                  <Pressable
                    key={alert.id}
                    accessibilityRole="button"
                    accessibilityLabel={`${alert.title}, ${alert.subtitle}`}
                    testID={`home-alert-${alert.id}`}
                    onPress={() => {
                      onClose();
                      if (isLoan) {
                        onSelectLoanAlert(alert.loanId);
                      } else {
                        onSelectEnvelopeAlert();
                      }
                    }}
                    style={{
                      minHeight: spacing.minTouch,
                      padding: spacing.md,
                      borderRadius: radii.pillCard,
                      borderWidth: 1,
                      borderColor: colors.borderSubtle,
                      backgroundColor: colors.bgCanvas,
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: spacing.md,
                    }}
                  >
                    <IconBadge backgroundColor={badgeBg}>
                      <AppText variant="body">{alert.icon}</AppText>
                    </IconBadge>
                    <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                      <AppText variant="body" weight="semibold" numberOfLines={1}>
                        {alert.title}
                      </AppText>
                      <AppText variant="caption" tone="secondary" numberOfLines={1}>
                        {alert.subtitle}
                      </AppText>
                    </View>
                    <Icon name="chevronRight" size={18} color={colors.textSecondary} />
                  </Pressable>
                );
              })}
            </View>
          )}
        </Card>
      </View>
    </Modal>
  );
}
