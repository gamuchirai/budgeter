/// <reference types="jest" />
import { render, screen } from '@testing-library/react-native';

import BootScreen from '../../src/app/index';

const mockStatusBar = jest.fn((_props: Record<string, unknown>) => null);

jest.mock('expo-status-bar', () => ({
  StatusBar: (props: Record<string, unknown>) => mockStatusBar(props),
}));

describe('BootScreen', () => {
  // covers: REQ-1
  it('renders the Hearth title and foundation ready message', async () => {
    await render(<BootScreen />);

    expect(screen.getByText('Hearth')).toBeOnTheScreen();
    expect(
      screen.getByText('Family finance and fast capture foundation ready.')
    ).toBeOnTheScreen();
  });

  it('configures a dark status bar for the light boot surface', async () => {
    await render(<BootScreen />);

    expect(mockStatusBar).toHaveBeenCalledWith(
      expect.objectContaining({ style: 'dark' })
    );
  });
});
