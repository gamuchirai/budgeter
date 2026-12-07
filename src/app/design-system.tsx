import { Redirect } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import {
  AppText,
  Avatar,
  AvatarStack,
  Badge,
  Button,
  Card,
  Chip,
  ChipGroup,
  GlassBar,
  HeroGradientCard,
  Icon,
  IconButton,
  ProgressBar,
  Screen,
  SegmentedControl,
  TextInputField,
  Toast,
  ToggleSwitch,
  type IconName,
} from '@/components/ui';
import { colors, radii, spacing, typography, type TypographyVariant } from '@/theme/tokens';

type SegmentKey = 'exp' | 'inc' | 'loan';

const COLOR_ENTRIES = Object.entries(colors) as readonly [keyof typeof colors, string][];
const TYPOGRAPHY_VARIANTS = Object.keys(typography) as readonly TypographyVariant[];
const ICON_NAMES: readonly IconName[] = [
  'home',
  'budgets',
  'loans',
  'activity',
  'plus',
  'camera',
  'close',
  'image',
  'receipt',
];
const SEGMENT_OPTIONS: readonly { readonly key: SegmentKey; readonly label: string }[] = [
  { key: 'exp', label: 'Expense' },
  { key: 'inc', label: 'Income' },
  { key: 'loan', label: 'Loan Payment' },
];
const FAMILY_MEMBERS = [
  { id: '1', initial: 'D', color: colors.brand },
  { id: '2', initial: 'M', color: colors.coral },
  { id: '3', initial: 'T', color: colors.emerald },
  { id: '4', initial: 'S', color: colors.amber },
] as const;

export default function DesignSystemShowcaseScreen() {
  const [segment, setSegment] = useState<SegmentKey>('exp');
  const [selectedChip, setSelectedChip] = useState('Groceries');
  const [alertsEnabled, setAlertsEnabled] = useState(true);
  const [searchValue, setSearchValue] = useState('');
  const [noteValue, setNoteValue] = useState('');
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  if (!__DEV__) {
    return <Redirect href="/" />;
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.bgCanvas }}>
      <Toast message={toastMessage} onDismiss={() => setToastMessage(null)} />
      <Screen scroll edges={['top']}>
        <View style={{ gap: spacing.lg, paddingTop: spacing.md }}>
          <View style={{ gap: spacing.xs }}>
            <AppText variant="title">Hearth Design System</AppText>
            <AppText variant="meta" tone="secondary">
              Light UI tokens, bundled typography, and 18 base primitives
            </AppText>
          </View>

          <HeroGradientCard style={{ gap: spacing.sm }}>
            <AppText variant="meta" tone="inverse" style={{ opacity: 0.9 }}>
              Safe to Spend
            </AppText>
            <AppText variant="hero" tone="inverse" tabular>
              $1,550.00
            </AppText>
            <ProgressBar
              progress={0.69}
              variant="hero"
              accessibilityLabel="Monthly safe to spend progress"
              style={{ marginTop: spacing.sm }}
            />
            <AppText variant="meta" tone="inverse" tabular style={{ marginTop: spacing.xs }}>
              $3,450 spent of $5,000 budget
            </AppText>
          </HeroGradientCard>

          <Card style={{ gap: spacing.md }}>
            <AppText variant="sectionHeading">Buttons & Icon Buttons</AppText>
            <View style={{ gap: spacing.sm }}>
              <Button
                variant="primary"
                label="Save Expense"
                onPress={() => setToastMessage('Saved to Activity')}
              />
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
                <Button variant="pill" label="Pay" onPress={() => setToastMessage('Payment opened')} />
                <Button variant="secondary" label="Secondary" onPress={() => {}} />
                <Button variant="soft" label="+$25" onPress={() => {}} />
                <Button variant="text" label="See all" onPress={() => {}} />
                <Button variant="pill" label="Loading" loading onPress={() => {}} />
                <Button variant="secondary" label="Disabled" disabled onPress={() => {}} />
              </View>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
              <IconButton variant="ghost" icon="close" accessibilityLabel="Dismiss" onPress={() => {}} />
              <IconButton variant="surface" icon="camera" accessibilityLabel="Open camera" onPress={() => {}} />
              <IconButton variant="fab" icon="plus" accessibilityLabel="Quick add transaction" onPress={() => setToastMessage('Quick Add tapped')} />
              <View style={{ backgroundColor: colors.textPrimary, padding: spacing.xs, borderRadius: radii.full }}>
                <IconButton variant="dark" icon="image" accessibilityLabel="Upload from gallery" onPress={() => {}} />
              </View>
            </View>
          </Card>

          <Card style={{ gap: spacing.md }}>
            <AppText variant="sectionHeading">Selection, Chips, Badges & Avatars</AppText>
            <SegmentedControl
              options={SEGMENT_OPTIONS}
              value={segment}
              onChange={setSegment}
            />
            <ChipGroup>
              <Chip
                emoji="🛒"
                label="Groceries"
                badge="Auto-filled"
                selected={selectedChip === 'Groceries'}
                onPress={() => setSelectedChip('Groceries')}
              />
              <Chip
                emoji="🍽️"
                label="Dining Out"
                selected={selectedChip === 'Dining Out'}
                onPress={() => setSelectedChip('Dining Out')}
              />
              <Chip
                avatar={{ initial: 'D', color: colors.brand }}
                label="Gamu"
                selected={selectedChip === 'Gamu'}
                onPress={() => setSelectedChip('Gamu')}
              />
            </ChipGroup>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
              <Badge label="Due soon" tone="warning" />
              <Badge label="Admin" tone="brand" />
              <Badge label="Auto-filled" tone="income" />
              <Badge label="Synced" tone="neutral" />
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                <Avatar initial="D" color={colors.brand} size="sm" />
                <Avatar initial="M" color={colors.coral} size="md" />
                <Avatar initial="T" color={colors.emerald} size="lg" />
              </View>
              <AvatarStack
                items={FAMILY_MEMBERS}
                max={3}
                onPress={() => setToastMessage('Family Hub tapped')}
              />
            </View>
          </Card>

          <Card style={{ gap: spacing.md }}>
            <AppText variant="sectionHeading">Inputs, Toggles & Progress</AppText>
            <TextInputField
              variant="search"
              value={searchValue}
              onChangeText={setSearchValue}
              placeholder="Search merchant, note, category..."
              accessibilityLabel="Search transactions"
            />
            <TextInputField
              label="Merchant or note"
              value={noteValue}
              onChangeText={setNoteValue}
              placeholder="FreshMart Groceries"
              accessibilityLabel="Merchant or note"
            />
            <ToggleSwitch
              label="80% budget alerts"
              value={alertsEnabled}
              onValueChange={setAlertsEnabled}
            />
            <View style={{ gap: spacing.sm }}>
              <AppText variant="caption" tone="secondary" tabular>
                Healthy (50%)
              </AppText>
              <ProgressBar progress={0.5} accessibilityLabel="Healthy budget" />
              <AppText variant="caption" tone="secondary" tabular>
                Warning (85%)
              </AppText>
              <ProgressBar progress={0.85} accessibilityLabel="Warning budget" />
              <AppText variant="caption" tone="secondary" tabular>
                Over budget (110%)
              </AppText>
              <ProgressBar progress={1.1} accessibilityLabel="Over budget" />
            </View>
          </Card>

          <Card style={{ gap: spacing.md }}>
            <AppText variant="sectionHeading">Color Palette</AppText>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
              {COLOR_ENTRIES.map(([name, value]) => (
                <View
                  key={name}
                  style={{
                    width: '48%',
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: spacing.sm,
                  }}
                >
                  <View
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: radii.select,
                      backgroundColor: value,
                      borderWidth: 1,
                      borderColor: colors.borderSubtle,
                    }}
                  />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <AppText variant="caption" numberOfLines={1}>
                      {name}
                    </AppText>
                    <AppText variant="micro" tone="secondary" tabular numberOfLines={1}>
                      {value}
                    </AppText>
                  </View>
                </View>
              ))}
            </View>
          </Card>

          <Card style={{ gap: spacing.md }}>
            <AppText variant="sectionHeading">Typography Scale & Tabular Figures</AppText>
            <View style={{ gap: spacing.sm }}>
              {TYPOGRAPHY_VARIANTS.map((variant) => (
                <View
                  key={variant}
                  style={{
                    borderBottomWidth: 1,
                    borderBottomColor: colors.borderSubtle,
                    paddingBottom: spacing.sm,
                  }}
                >
                  <AppText variant="micro" tone="secondary">
                    {variant}
                  </AppText>
                  <AppText
                    variant={variant}
                    tabular={variant === 'amountInput' || variant === 'hero' || variant === 'stat'}
                  >
                    {variant === 'amountInput' || variant === 'hero' || variant === 'stat'
                      ? '$1,550.00'
                      : 'Hearth Family Budget'}
                  </AppText>
                </View>
              ))}
            </View>
          </Card>

          <Card style={{ gap: spacing.md }}>
            <AppText variant="sectionHeading">Icons</AppText>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md }}>
              {ICON_NAMES.map((name) => (
                <View key={name} style={{ alignItems: 'center', gap: spacing.xs, minWidth: 56 }}>
                  <Icon name={name} color={colors.brand} />
                  <AppText variant="micro" tone="secondary">
                    {name}
                  </AppText>
                </View>
              ))}
            </View>
          </Card>
        </View>
      </Screen>

      <GlassBar>
        <View
          style={{
            flex: 1,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-around',
          }}
        >
          <Icon name="home" color={colors.brand} />
          <Icon name="budgets" color={colors.textSecondary} />
          <IconButton
            variant="fab"
            icon="plus"
            accessibilityLabel="Quick add from glass bar"
            onPress={() => setToastMessage('Quick Add from GlassBar')}
            style={{ marginTop: -28 }}
          />
          <Icon name="loans" color={colors.textSecondary} />
          <Icon name="activity" color={colors.textSecondary} />
        </View>
      </GlassBar>
    </View>
  );
}
