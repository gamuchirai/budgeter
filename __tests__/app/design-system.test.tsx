/// <reference types="jest" />
import { render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';

const mockRedirect = jest.fn((_props: { href: string }) => null);

jest.mock('expo-router', () => ({
  Redirect: (props: { href: string }) => mockRedirect(props),
  Link: ({ children }: { children?: ReactNode }) => <>{children}</>,
}));

jest.mock('expo-status-bar', () => ({
  StatusBar: () => null,
}));

import DesignSystemShowcaseScreen from '../../src/app/design-system';
import BootScreen from '../../src/app/index';

describe('Design system showcase route gating', () => {
  const globalRecord = globalThis as unknown as { __DEV__: boolean };
  const originalDev = globalRecord.__DEV__;

  afterEach(() => {
    Object.defineProperty(globalThis, '__DEV__', {
      value: originalDev,
      writable: true,
      configurable: true,
    });
  });

  // covers: AC-9
  it('renders swatches, typography, tabular figures, and primitives when __DEV__ is true', async () => {
    Object.defineProperty(globalThis, '__DEV__', {
      value: true,
      writable: true,
      configurable: true,
    });

    await render(<DesignSystemShowcaseScreen />);

    expect(screen.getByText('Hearth Design System')).toBeOnTheScreen();
    expect(screen.getByText('Color Palette')).toBeOnTheScreen();
    expect(screen.getByText('Typography Scale & Tabular Figures')).toBeOnTheScreen();
    expect(screen.getByText('Safe to Spend')).toBeOnTheScreen();
    expect(screen.getByText('Save Expense')).toBeOnTheScreen();
    expect(mockRedirect).not.toHaveBeenCalled();

    await render(<BootScreen />);
    expect(screen.getByLabelText('Open UI Showcase')).toBeOnTheScreen();
  });

  // covers: AC-9
  it('redirects to root and hides showcase trigger when __DEV__ is false', async () => {
    Object.defineProperty(globalThis, '__DEV__', {
      value: false,
      writable: true,
      configurable: true,
    });

    await render(<DesignSystemShowcaseScreen />);

    expect(mockRedirect).toHaveBeenCalledWith({ href: '/' });
    expect(screen.queryByText('Hearth Design System')).toBeNull();

    await render(<BootScreen />);
    expect(screen.queryByLabelText('Open UI Showcase')).toBeNull();
  });
});
