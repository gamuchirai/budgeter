/// <reference types="jest" />
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Platform, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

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
  useOverlayInsets,
  type IconName,
} from '../../../src/components/ui';
import { ThemeFontProvider } from '../../../src/theme/font-context';
import { colors, motion, radii, shadows, spacing } from '../../../src/theme/tokens';

function flattenStyle(style: unknown) {
  return StyleSheet.flatten(style as never) as Record<string, unknown>;
}

function OverlayInsetProbe() {
  const { topInset, bottomPadding } = useOverlayInsets();
  return (
    <View
      testID="overlay-inset-probe"
      style={{ paddingTop: topInset, paddingBottom: bottomPadding }}
    />
  );
}

describe('Hearth UI Primitives', () => {
  const originalPlatformOs = Platform.OS;
  const defaultInsets = { top: 44, bottom: 34, left: 0, right: 0 };

  afterEach(() => {
    jest.useRealTimers();
    Object.defineProperty(Platform, 'OS', {
      value: originalPlatformOs,
      configurable: true,
    });
    jest.mocked(useSafeAreaInsets).mockReturnValue(defaultInsets);
  });

  describe('AppText', () => {
    // covers: AC-3, AC-4
    it('omits fontWeight for loaded static font faces, applies tabular-nums, and caps display scaling', async () => {
      await render(
        <ThemeFontProvider fontFallback={false}>
          <AppText variant="hero" tabular>
            $1,550.00
          </AppText>
          <AppText variant="body">Groceries</AppText>
        </ThemeFontProvider>
      );

      const hero = screen.getByText('$1,550.00');
      const heroStyle = flattenStyle(hero.props.style);
      expect(heroStyle.fontFamily).toBe('Manrope_800ExtraBold');
      expect(heroStyle.fontWeight).toBeUndefined();
      expect(heroStyle.fontVariant).toEqual(['tabular-nums']);
      expect(hero.props.maxFontSizeMultiplier).toBe(1.35);

      const body = screen.getByText('Groceries');
      const bodyStyle = flattenStyle(body.props.style);
      expect(bodyStyle.fontFamily).toBe('Inter_400Regular');
      expect(bodyStyle.fontWeight).toBeUndefined();
      expect(body.props.maxFontSizeMultiplier).toBeUndefined();
    });

    // covers: AC-3
    it('switches to system font family with explicit fontWeight when fontFallback is true', async () => {
      await render(
        <ThemeFontProvider fontFallback={true}>
          <AppText variant="title" weight="bold">
            Hearth
          </AppText>
        </ThemeFontProvider>
      );

      const title = screen.getByText('Hearth');
      const style = flattenStyle(title.props.style);
      expect(['System', 'Roboto']).toContain(style.fontFamily);
      expect(style.fontWeight).toBe('700');
      expect(title.props.maxFontSizeMultiplier).toBe(1.35);
    });
  });

  describe('Buttons and IconButtons', () => {
    // covers: AC-5, AC-8
    it('enforces >= 44pt touch targets, loading indicator stability, and primary shadow', async () => {
      const onPress = jest.fn();

      await render(
        <>
          <Button variant="primary" label="Save Expense" onPress={onPress} />
          <Button variant="pill" label="Pay" loading onPress={onPress} />
          <Button variant="secondary" label="Cancel" disabled onPress={onPress} />
          <IconButton variant="ghost" icon="close" accessibilityLabel="Dismiss" onPress={onPress} />
          <IconButton variant="fab" icon="plus" accessibilityLabel="Quick add" onPress={onPress} />
        </>
      );

      const saveBtn = screen.getByRole('button', { name: 'Save Expense' });
      expect(typeof saveBtn.props.style).not.toBe('function');
      const saveStyle = flattenStyle(saveBtn.props.style);
      expect(saveStyle.minHeight).toBeGreaterThanOrEqual(spacing.minTouch);
      expect(saveStyle.backgroundColor).toBe(colors.brand);
      expect(saveStyle.boxShadow).toBe(shadows.primaryCta);

      await fireEvent.press(saveBtn);
      expect(onPress).toHaveBeenCalledTimes(1);

      const loadingBtn = screen.getByRole('button', { name: 'Pay' });
      expect(loadingBtn.props.accessibilityState).toEqual({
        disabled: true,
        busy: true,
      });
      await fireEvent.press(loadingBtn);
      expect(onPress).toHaveBeenCalledTimes(1);

      const fabBtn = screen.getByRole('button', { name: 'Quick add' });
      expect(typeof fabBtn.props.style).not.toBe('function');
      const fabStyle = flattenStyle(fabBtn.props.style);
      expect(fabStyle.width).toBe(60);
      expect(fabStyle.height).toBe(60);
      expect(fabStyle.backgroundColor).toBe(colors.brand);
      expect(fabStyle.boxShadow).toBe(shadows.fab);
    });

    it('uses plain style objects or arrays on all pressable primitives for native css-interop compatibility', async () => {
      const onAvatarPress = jest.fn();

      await render(
        <>
          <Chip label="Groceries" selected onPress={() => {}} />
          <SegmentedControl
            options={[
              { key: 'create', label: 'Create' },
              { key: 'join', label: 'Join' },
            ]}
            value="create"
            onChange={() => {}}
          />
          <ToggleSwitch label="Alerts" value onValueChange={() => {}} />
          <AvatarStack
            items={[{ initial: 'A', color: colors.brand }]}
            onPress={onAvatarPress}
            accessibilityLabel="Alex avatar"
          />
        </>
      );

      const chip = screen.getByRole('button', { name: 'Groceries' });
      expect(typeof chip.props.style).not.toBe('function');
      expect(flattenStyle(chip.props.style).backgroundColor).toBe(colors.brand);

      const createTab = screen.getByRole('tab', { name: 'Create' });
      expect(typeof createTab.props.style).not.toBe('function');
      expect(flattenStyle(createTab.props.style).backgroundColor).toBe(colors.bgCard);

      const toggle = screen.getByRole('switch', { name: 'Alerts' });
      expect(typeof toggle.props.style).not.toBe('function');

      const avatarBtn = screen.getByRole('button', { name: 'Alex avatar' });
      expect(typeof avatarBtn.props.style).not.toBe('function');
      await fireEvent.press(avatarBtn);
      expect(onAvatarPress).toHaveBeenCalledTimes(1);
    });

    it('keeps transform as a valid array across pressIn and pressOut so Fabric diff never passes null to processTransform', async () => {
      const { diff } = require('react-native/Libraries/ReactNative/ReactFabricPublicInstance/ReactNativeAttributePayload');
      const processTransform = require('react-native/Libraries/StyleSheet/processTransform').default;
      const validAttributes = { style: { transform: { process: processTransform } } };

      await render(
        <>
          <Button variant="primary" label="Continue with Google" onPress={() => {}} />
          <Chip label="Groceries" onPress={() => {}} />
          <IconButton variant="ghost" icon="close" accessibilityLabel="Close" onPress={() => {}} />
        </>
      );

      for (const name of ['Continue with Google', 'Groceries', 'Close']) {
        const el = screen.getByRole('button', { name });
        const initialStyle = flattenStyle(el.props.style);

        await fireEvent(el, 'pressIn');
        const pressedStyle = flattenStyle(screen.getByRole('button', { name }).props.style);
        expect(() => diff({ style: initialStyle }, { style: pressedStyle }, validAttributes)).not.toThrow();

        await fireEvent(screen.getByRole('button', { name }), 'pressOut');
        const releasedStyle = flattenStyle(screen.getByRole('button', { name }).props.style);
        expect(() => diff({ style: pressedStyle }, { style: releasedStyle }, validAttributes)).not.toThrow();
        expect(Array.isArray(releasedStyle.transform)).toBe(true);
      }
    });
  });

  describe('Selection, Badges, Inputs, and Avatars', () => {
    // covers: AC-5, AC-6
    it('renders chips, badges, inputs, toggle switch, segmented control, and avatar stack cleanly', async () => {
      const onChip = jest.fn();
      const onToggle = jest.fn();
      const onSegment = jest.fn();
      const onStack = jest.fn();

      await render(
        <>
          <ChipGroup>
            <Chip
              label="Very Long Family Category Name That Truncates"
              emoji="🛒"
              badge="Auto-filled"
              selected
              onPress={onChip}
            />
          </ChipGroup>
          <Badge label="Due soon" tone="warning" />
          <TextInputField
            variant="search"
            value=""
            onChangeText={() => {}}
            placeholder="Search..."
            accessibilityLabel="Search transactions"
          />
          <ToggleSwitch label="80% budget alerts" value={false} onValueChange={onToggle} />
          <SegmentedControl
            options={[
              { key: 'exp', label: 'Expense' },
              { key: 'inc', label: 'Income' },
            ]}
            value="exp"
            onChange={onSegment}
          />
          <Avatar initial="D" color={colors.brand} size="lg" />
          <AvatarStack
            items={[
              { id: '1', initial: 'D', color: colors.brand },
              { id: '2', initial: 'M', color: colors.coral },
              { id: '3', initial: 'T', color: colors.emerald },
              { id: '4', initial: 'S', color: colors.amber },
            ]}
            max={3}
            onPress={onStack}
          />
        </>
      );

      const chip = screen.getByRole('button', {
        name: 'Very Long Family Category Name That Truncates',
      });
      expect(chip.props.accessibilityState).toEqual({
        selected: true,
        disabled: false,
      });
      expect(
        screen.getByText('Very Long Family Category Name That Truncates').props
          .numberOfLines
      ).toBe(1);

      const toggle = screen.getByRole('switch', { name: '80% budget alerts' });
      expect(toggle.props.accessibilityState).toEqual({
        checked: false,
        disabled: false,
      });
      await fireEvent.press(toggle);
      expect(onToggle).toHaveBeenCalledWith(true);

      const incTab = screen.getByRole('tab', { name: 'Income' });
      expect(incTab.parent?.props.accessibilityRole).toBe('tablist');
      expect(incTab.props.accessibilityState).toEqual({ selected: false });
      await fireEvent.press(incTab);
      expect(onSegment).toHaveBeenCalledWith('inc');

      expect(screen.getByText('+1')).toBeOnTheScreen();
      const stackBtn = screen.getByRole('button', { name: 'Open Family Hub' });
      const stackStyle = flattenStyle(
        typeof stackBtn.props.style === 'function'
          ? stackBtn.props.style({ pressed: false })
          : stackBtn.props.style
      );
      expect(stackStyle.minWidth).toBeGreaterThanOrEqual(spacing.minTouch);
      expect(stackStyle.minHeight).toBeGreaterThanOrEqual(spacing.minTouch);
      await fireEvent.press(stackBtn);
      expect(onStack).toHaveBeenCalledTimes(1);

      const searchInput = screen.getByLabelText('Search transactions');
      const inputStyle = flattenStyle(searchInput.props.style);
      expect(inputStyle.borderRadius).toBe(radii.pillCard);
      expect(inputStyle.minHeight).toBe(48);
    });
  });

  describe('ProgressBar, HeroGradientCard, GlassBar, Toast, and Icon', () => {
    // covers: AC-6, AC-8
    it('selects threshold colors and clamps percentages on ProgressBar', async () => {
      await render(
        <>
          <ProgressBar progress={0.5} accessibilityLabel="Healthy" />
          <ProgressBar progress={0.85} accessibilityLabel="Warning" />
          <ProgressBar progress={1.25} accessibilityLabel="Over" />
          <ProgressBar progress={0.4} variant="hero" accessibilityLabel="Hero" />
        </>
      );

      const healthy = screen.getByRole('progressbar', { name: 'Healthy' });
      expect(flattenStyle(healthy.props.children.props.style)).toMatchObject({
        backgroundColor: colors.emerald,
        width: '50%',
      });

      const warning = screen.getByRole('progressbar', { name: 'Warning' });
      expect(flattenStyle(warning.props.children.props.style)).toMatchObject({
        backgroundColor: colors.amber,
        width: '85%',
      });

      const over = screen.getByRole('progressbar', { name: 'Over' });
      expect(flattenStyle(over.props.children.props.style)).toMatchObject({
        backgroundColor: colors.coral,
        width: '100%',
      });

      const hero = screen.getByRole('progressbar', { name: 'Hero' });
      expect(flattenStyle(hero.props.style).backgroundColor).toBe(colors.heroTrack);
      expect(flattenStyle(hero.props.children.props.style).backgroundColor).toBe(
        colors.textInverse
      );
    });

    // covers: AC-8
    it('wraps LinearGradient inside an unclipped outer shadow View in HeroGradientCard', async () => {
      await render(
        <HeroGradientCard>
          <AppText variant="hero" tone="inverse" tabular>
            $1,550.00
          </AppText>
        </HeroGradientCard>
      );

      const gradient = screen.getByTestId('expo-linear-gradient');
      expect(flattenStyle(gradient.props.style).overflow).toBe('hidden');
      const outerWrapper = gradient.parent;
      expect(flattenStyle(outerWrapper?.props.style).boxShadow).toBe(shadows.hero);
    });

    // covers: AC-7
    it('renders BlurView on iOS and translucent elevated View on Android in GlassBar', async () => {
      Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
      const { unmount } = await render(
        <GlassBar>
          <Icon name="home" />
        </GlassBar>
      );

      const blurView = screen.getByTestId('expo-blur-view');
      expect(blurView.props.tint).toBe('light');
      expect(blurView.props.intensity).toBe(80);
      expect(flattenStyle(blurView.props.style)).toMatchObject({
        height: 70 + 34,
        backgroundColor: colors.glassIosTint,
        borderTopColor: colors.borderSubtle,
      });
      expect(
        screen.getByTestId('lucide-Home', { includeHiddenElements: true })
      ).toBeOnTheScreen();

      await unmount();

      Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
      await render(
        <GlassBar>
          <Icon name="budgets" />
        </GlassBar>
      );

      expect(screen.queryByTestId('expo-blur-view')).toBeNull();
      const budgetsIcon = screen.getByTestId('lucide-PieChart', {
        includeHiddenElements: true,
      });
      const barStyle = flattenStyle(budgetsIcon.parent?.props.style);
      expect(barStyle).toMatchObject({
        height: 70 + 34,
        backgroundColor: colors.glassSurface,
        elevation: 8,
        borderTopColor: colors.borderSubtle,
      });
    });

    it('floors GlassBar bottom padding at 16pt when the device reports zero', async () => {
      jest.mocked(useSafeAreaInsets).mockReturnValue({
        ...defaultInsets,
        bottom: 0,
      });

      Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
      await render(
        <GlassBar>
          <Icon name="home" />
        </GlassBar>
      );

      expect(flattenStyle(screen.getByTestId('expo-blur-view').props.style)).toMatchObject({
        height: spacing.navBase + spacing.navMinBottom,
        paddingBottom: spacing.navMinBottom,
      });
      expect(spacing.navMinBottom).toBe(16);
    });

    it('normalizes shared overlay insets and enables screen keyboard avoidance', async () => {
      jest.mocked(useSafeAreaInsets).mockReturnValue({
        ...defaultInsets,
        bottom: 0,
      });
      Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });

      await render(
        <>
          <OverlayInsetProbe />
          <Screen scroll keyboardAvoiding>
            <AppText>Keyboard safe form</AppText>
          </Screen>
        </>
      );

      expect(flattenStyle(screen.getByTestId('overlay-inset-probe').props.style)).toEqual({
        paddingTop: defaultInsets.top,
        paddingBottom: spacing.lg,
      });
      expect(screen.getByTestId('screen-keyboard-avoiding-view')).toBeOnTheScreen();
    });

    // covers: AC-6
    it('auto-dismisses Toast after 1800ms and resets timer when message updates', async () => {
      jest.useFakeTimers();
      const onDismiss = jest.fn();

      const { rerender } = await render(
        <Toast message="First message" onDismiss={onDismiss} />
      );

      expect(screen.getByRole('alert')).toBeOnTheScreen();
      expect(screen.getByText('First message')).toBeOnTheScreen();

      await act(async () => {
        jest.advanceTimersByTime(1000);
      });
      expect(onDismiss).not.toHaveBeenCalled();

      await rerender(<Toast message="Second message" onDismiss={onDismiss} />);

      await act(async () => {
        jest.advanceTimersByTime(1000);
      });
      expect(onDismiss).not.toHaveBeenCalled();

      await act(async () => {
        jest.advanceTimersByTime(motion.toastDurationMs - 1000);
      });
      expect(onDismiss).toHaveBeenCalledTimes(1);
    });

    // covers: AC-6
    it('renders Screen and Card with expected token surface colors and radii', async () => {
      await render(
        <Screen>
          <Card padding="compact">
            <AppText>Item</AppText>
          </Card>
        </Screen>
      );

      const item = screen.getByText('Item');
      const cardStyle = flattenStyle(item.parent?.props.style);
      expect(cardStyle).toMatchObject({
        backgroundColor: colors.bgCard,
        borderRadius: radii.card,
        borderColor: colors.borderSubtle,
        paddingVertical: spacing.cardCompactY,
        paddingHorizontal: spacing.cardCompactX,
      });
    });
  });

  describe('Icon', () => {
    // covers: AC-6
    it('maps all icon names with default styling and supports size, color, and strokeWidth overrides', async () => {
      await render(
        <>
          <Icon name="home" />
          <Icon name="budgets" />
          <Icon name="loans" />
          <Icon name="activity" />
          <Icon name="plus" />
          <Icon name="camera" />
          <Icon name="close" />
          <Icon name="image" />
          <Icon name="receipt" size={18} color={colors.brand} strokeWidth={1.5} />
        </>
      );

      const expectedMappings = [
        'lucide-Home',
        'lucide-PieChart',
        'lucide-Landmark',
        'lucide-ReceiptText',
        'lucide-Plus',
        'lucide-Camera',
        'lucide-X',
        'lucide-Image',
      ];
      for (const testId of expectedMappings) {
        const icon = screen.getByTestId(testId, { includeHiddenElements: true });
        expect(icon.props.size).toBe(22);
        expect(icon.props.color).toBe(colors.textPrimary);
        expect(icon.props.strokeWidth).toBe(2);
      }

      const customIcon = screen.getByTestId('lucide-ScrollText', {
        includeHiddenElements: true,
      });
      expect(customIcon.props.size).toBe(18);
      expect(customIcon.props.color).toBe(colors.brand);
      expect(customIcon.props.strokeWidth).toBe(1.5);
    });

    // covers: AC-5
    it('sets native accessibility props on iOS and Android depending on accessibilityLabel', async () => {
      Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
      await render(
        <>
          <Icon name="home" />
          <Icon name="camera" accessibilityLabel="Scan receipt" />
        </>
      );

      const decorative = screen.getByTestId('lucide-Home', {
        includeHiddenElements: true,
      });
      expect(decorative.props.accessible).toBe(false);
      expect(decorative.props.accessibilityElementsHidden).toBe(true);
      expect(decorative.props.importantForAccessibility).toBe('no');
      expect(decorative.props.accessibilityLabel).toBeUndefined();

      const labeled = screen.getByLabelText('Scan receipt');
      expect(labeled.props.accessible).toBe(true);
      expect(labeled.props.accessibilityElementsHidden).toBe(false);
      expect(labeled.props.importantForAccessibility).toBe('yes');
    });

    // covers: AC-5
    it('uses ARIA attributes without native-only accessibility props on web', async () => {
      Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
      await render(
        <>
          <Icon name="home" />
          <Icon name="close" accessibilityLabel="Close sheet" />
        </>
      );

      const decorative = screen.getByTestId('lucide-Home', {
        includeHiddenElements: true,
      });
      expect(decorative.props['aria-hidden']).toBe(true);
      expect(decorative.props['aria-label']).toBeUndefined();
      expect(decorative.props.accessible).toBeUndefined();
      expect(decorative.props.accessibilityElementsHidden).toBeUndefined();
      expect(decorative.props.importantForAccessibility).toBeUndefined();

      const labeled = screen.getByTestId('lucide-X', {
        includeHiddenElements: true,
      });
      expect(labeled.props['aria-hidden']).toBe(false);
      expect(labeled.props['aria-label']).toBe('Close sheet');
      expect(labeled.props.accessible).toBeUndefined();
      expect(labeled.props.accessibilityElementsHidden).toBeUndefined();
      expect(labeled.props.importantForAccessibility).toBeUndefined();
    });
  });
});
