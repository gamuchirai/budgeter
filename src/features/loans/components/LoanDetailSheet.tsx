import { useState } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';

import {
  AppText,
  Badge,
  Button,
  Card,
  IconButton,
  useOverlayInsets,
} from '@/components/ui';
import { formatCurrencyCents } from '@/lib/currency';
import type { LocalCalendarDate } from '@/lib/period';
import { colors, radii, shadows, spacing } from '@/theme/tokens';
import { formatLoanDueDate } from '../calculations';
import { formatAprLabel } from '../form-parsers';
import type { LoanDetailSnapshot } from '../queries';

export interface LoanDetailSheetProps {
  readonly visible: boolean;
  readonly detail: LoanDetailSnapshot | null;
  readonly currentDate: LocalCalendarDate;
  readonly isSubmitting: boolean;
  readonly onLogPayment: (loanId: string) => void;
  readonly onEdit: (loanId: string) => void;
  readonly onDelete: (loanId: string) => void;
  readonly onClose: () => void;
}

/** React Native modal displaying full loan terms, recent payments, and Edit / Delete / Pay actions. */
export function LoanDetailSheet(props: LoanDetailSheetProps) {
  return (
    <Modal visible={props.visible} transparent animationType="slide" onRequestClose={props.onClose}>
      {props.visible && props.detail ? (
        <LoanDetailContent {...props} detail={props.detail} />
      ) : null}
    </Modal>
  );
}

function DetailRow({
  label,
  value,
  tabular = false,
}: {
  readonly label: string;
  readonly value: string;
  readonly tabular?: boolean;
}) {
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: spacing.sm,
      }}
    >
      <AppText variant="meta" tone="secondary">
        {label}
      </AppText>
      <AppText variant="body" weight="semibold" tabular={tabular}>
        {value}
      </AppText>
    </View>
  );
}

function LoanDetailContent({
  detail,
  currentDate,
  isSubmitting,
  onLogPayment,
  onEdit,
  onDelete,
  onClose,
}: Omit<LoanDetailSheetProps, 'detail'> & { readonly detail: LoanDetailSnapshot }) {
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const { topInset, bottomPadding } = useOverlayInsets();

  const { household, item, recentPayments } = detail;
  const {
    loan,
    paidPrincipalCents,
    remainingPrincipalCents,
    cycleDueDate,
    nextCycleDueDate,
    dueStatus,
  } = item;
  const currencyCode = household.baseCurrency;

  const badge =
    dueStatus === 'overdue'
      ? { label: 'Overdue', tone: 'danger' as const }
      : dueStatus === 'due_soon'
        ? { label: 'Due soon', tone: 'warning' as const }
        : dueStatus === 'paid_off'
          ? { label: 'Paid Off', tone: 'income' as const }
          : null;

  const nextDueLabel =
    dueStatus === 'paid_off'
      ? 'Paid off'
      : dueStatus === 'paid_this_cycle'
        ? formatLoanDueDate(nextCycleDueDate, currentDate)
        : formatLoanDueDate(cycleDueDate, currentDate);

  return (
    <View
      style={{
        flex: 1,
        justifyContent: 'flex-end',
        backgroundColor: colors.scrim,
        paddingTop: topInset,
      }}
    >
      <Pressable
        style={{ flex: 1 }}
        accessibilityRole="button"
        accessibilityLabel="Dismiss loan details"
        onPress={onClose}
      />
      <View
        style={{
          backgroundColor: colors.bgCard,
          borderTopLeftRadius: radii.sheet,
          borderTopRightRadius: radii.sheet,
          paddingTop: spacing.md,
          paddingBottom: bottomPadding,
          paddingHorizontal: spacing.lg,
          maxHeight: '90%',
          gap: spacing.md,
          boxShadow: shadows.sheet,
        }}
      >
        <View style={{ alignItems: 'center' }}>
          <View
            style={{
              width: 40,
              height: 4,
              borderRadius: radii.track,
              backgroundColor: colors.grabber,
            }}
          />
        </View>

        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: spacing.sm,
          }}
        >
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: spacing.sm,
              flex: 1,
              minWidth: 0,
            }}
          >
            <View
              style={{
                width: 40,
                height: 40,
                borderRadius: radii.select,
                backgroundColor: colors.surfaceMuted,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <AppText variant="cta">{loan.icon}</AppText>
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <AppText variant="title" numberOfLines={1}>
                {loan.name}
              </AppText>
              {loan.lender ? (
                <AppText variant="meta" tone="secondary" numberOfLines={1}>
                  {loan.lender}
                </AppText>
              ) : null}
            </View>
          </View>

          {badge ? <Badge label={badge.label} tone={badge.tone} /> : null}
          <IconButton
            icon="close"
            accessibilityLabel="Close loan details"
            onPress={onClose}
          />
        </View>

        <ScrollView
          contentContainerStyle={{ gap: spacing.md, paddingBottom: spacing.md }}
        >
          <Card padding="default" style={{ gap: spacing.sm }}>
            <DetailRow
              label="Original principal"
              value={formatCurrencyCents(loan.originalPrincipalCents, currencyCode)}
              tabular
            />
            <DetailRow
              label="Remaining principal"
              value={formatCurrencyCents(remainingPrincipalCents, currencyCode)}
              tabular
            />
            <DetailRow
              label="Paid to date"
              value={formatCurrencyCents(paidPrincipalCents, currencyCode)}
              tabular
            />
            <DetailRow label="Lender" value={loan.lender ?? 'Not set'} />
            <DetailRow label="APR" value={formatAprLabel(loan.interestRateBps)} tabular />
            <DetailRow label="Due day" value={`Day ${loan.dueDayOfMonth}`} tabular />
            <DetailRow label="Next due date" value={nextDueLabel} tabular />
          </Card>

          <View style={{ gap: spacing.sm }}>
            <AppText variant="sectionHeading">Recent Payments</AppText>
            {recentPayments.length === 0 ? (
              <Card padding="default">
                <AppText variant="body" tone="secondary">
                  No payments logged yet
                </AppText>
              </Card>
            ) : (
              <Card padding="default" style={{ gap: spacing.sm }}>
                {recentPayments.map((payment, idx) => (
                  <View
                    key={payment.id}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: spacing.sm,
                      paddingTop: idx > 0 ? spacing.sm : 0,
                      borderTopWidth: idx > 0 ? 1 : 0,
                      borderTopColor: colors.borderSubtle,
                    }}
                  >
                    <View
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: spacing.sm,
                        flex: 1,
                        minWidth: 0,
                      }}
                    >
                      <View
                        style={{
                          width: 32,
                          height: 32,
                          borderRadius: radii.full,
                          backgroundColor: payment.memberColor,
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <AppText variant="caption" weight="bold" tone="inverse">
                          {payment.memberInitial}
                        </AppText>
                      </View>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <AppText variant="body" weight="semibold" numberOfLines={1}>
                          {payment.title}
                        </AppText>
                        <AppText variant="caption" tone="secondary" numberOfLines={1}>
                          {payment.dateLabel} · {payment.memberName}
                        </AppText>
                      </View>
                    </View>
                    <AppText variant="body" weight="bold" tabular>
                      {formatCurrencyCents(payment.amountCents, currencyCode)}
                    </AppText>
                  </View>
                ))}
              </Card>
            )}
          </View>
        </ScrollView>

        <View style={{ gap: spacing.sm }}>
          {remainingPrincipalCents > 0 ? (
            <Button
              variant="primary"
              label="Log Payment"
              onPress={() => onLogPayment(loan.id)}
            />
          ) : null}

          <Button
            variant="secondary"
            label="Edit Loan"
            onPress={() => onEdit(loan.id)}
          />

          {!confirmingDelete ? (
            <Button
              variant="soft"
              label="Delete Loan"
              onPress={() => setConfirmingDelete(true)}
            />
          ) : (
            <View style={{ flexDirection: 'row', gap: spacing.sm }}>
              <View style={{ flex: 1 }}>
                <Button
                  variant="secondary"
                  label="Cancel"
                  onPress={() => setConfirmingDelete(false)}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Button
                  variant="primary"
                  label="Confirm Delete"
                  loading={isSubmitting}
                  disabled={isSubmitting}
                  onPress={() => onDelete(loan.id)}
                />
              </View>
            </View>
          )}
        </View>
      </View>
    </View>
  );
}
