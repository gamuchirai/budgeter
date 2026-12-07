/// <reference types="jest" />
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Share } from 'react-native';

const mockReplace = jest.fn();
const mockPush = jest.fn();
let mockSearchParams: { code?: string } = {};
let mockLinkingUrl: string | null = null;

jest.mock('expo-router', () => ({
  useRouter: () => ({ replace: mockReplace, push: mockPush }),
  useLocalSearchParams: () => mockSearchParams,
}));

jest.mock('expo-linking', () => ({
  useURL: () => mockLinkingUrl,
  getInitialURL: jest.fn(async () => mockLinkingUrl),
}));

const mockStoreState = {
  status: 'signed_out' as string,
  uid: null as string | null,
  email: 'alex@example.com' as string | null,
  displayName: 'Alex' as string | null,
  householdId: null as string | null,
  memberId: null as string | null,
  createdInviteCode: null as string | null,
  pendingInviteCode: null as string | null,
  error: null as { code: string; message: string } | null,
  isBusy: false,
  signInWithGoogle: jest.fn(async () => ({ ok: true as const, value: undefined })),
  sendMagicLink: jest.fn(async (email: string) => ({
    ok: true as const,
    value: { email, sentAtMs: 1000 },
  })),
  completeMagicLink: jest.fn(async () => ({ ok: true as const, value: undefined })),
  createHousehold: jest.fn(async () => ({ ok: true as const, value: undefined })),
  joinHousehold: jest.fn(async () => ({ ok: true as const, value: undefined })),
  continueAfterInvite: jest.fn(async () => undefined),
  retryBootstrap: jest.fn(async () => undefined),
  setPendingInvite: jest.fn(),
  clearError: jest.fn(),
  wipeAndSignOut: jest.fn(async () => undefined),
};

jest.mock('../../src/features/auth/store', () => ({
  INVITE_CODE_REGEX: /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/,
  useAuthStore: (selector: (s: typeof mockStoreState) => unknown) =>
    selector(mockStoreState),
}));

jest.mock('../../src/features/auth/auth-service', () => ({
  MAGIC_LINK_RESEND_COOLDOWN_MS: 60_000,
  getAuthLinkOrigin: () => 'https://hearth.example.com',
}));

import SignInScreen from '../../src/app/(auth)/sign-in';
import OnboardingScreen from '../../src/app/(onboarding)/index';
import MagicLinkScreen from '../../src/app/auth/link';
import JoinByCodeDeepLinkScreen from '../../src/app/join/[code]';

describe('Auth & Onboarding UI screens', () => {
  beforeEach(() => {
    jest.useRealTimers();
    mockReplace.mockClear();
    mockPush.mockClear();
    mockSearchParams = {};
    mockLinkingUrl = null;
    mockStoreState.status = 'signed_out';
    mockStoreState.pendingInviteCode = null;
    mockStoreState.createdInviteCode = null;
    mockStoreState.error = null;
    mockStoreState.isBusy = false;
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('SignInScreen renders Google Sign-In, sends magic link, and enters waiting state', async () => {
    jest.useFakeTimers();
    mockStoreState.pendingInviteCode = 'ABCD23';
    await render(<SignInScreen />);

    expect(screen.getByText('Invite ABCD23 ready')).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('Continue with Google'));
    expect(mockStoreState.signInWithGoogle).toHaveBeenCalledTimes(1);

    await fireEvent.changeText(screen.getByLabelText('Email address'), 'sam@example.com');
    await fireEvent.press(screen.getByText('Send Magic Link'));

    expect(mockStoreState.sendMagicLink).toHaveBeenCalledWith('sam@example.com');
    expect(screen.getByText('Check your inbox')).toBeOnTheScreen();
    expect(screen.getByText('Resend in 60s')).toBeOnTheScreen();

    await fireEvent.press(screen.getByText('Use a different email'));
    expect(screen.getByText('Send Magic Link')).toBeOnTheScreen();
  });

  it('OnboardingScreen submits Create Household with MAD currency and shares invite code', async () => {
    mockStoreState.status = 'needs_onboarding';
    const { rerender } = await render(<OnboardingScreen />);

    await fireEvent.changeText(screen.getByLabelText('Household name'), 'Dar Hearth');
    await fireEvent.press(screen.getByText('MAD'));
    await fireEvent.press(screen.getByLabelText('Increase reset day'));
    await fireEvent.press(screen.getByRole('button', { name: 'Create Household' }));

    expect(mockStoreState.createHousehold).toHaveBeenCalledWith({
      name: 'Dar Hearth',
      baseCurrency: 'MAD',
      budgetResetDay: 2,
      displayName: 'Alex',
      avatarColor: '#3B28CC',
    });

    const shareSpy = jest
      .spyOn(Share, 'share')
      .mockResolvedValue({ action: 'sharedAction', activityType: undefined });
    mockStoreState.status = 'invite_created';
    mockStoreState.createdInviteCode = 'XYZ789';
    await rerender(<OnboardingScreen />);

    expect(screen.getByText('XYZ789')).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('Share Invite Link'));
    expect(shareSpy).toHaveBeenCalledWith({
      message: expect.stringContaining('https://hearth.example.com/join/XYZ789'),
    });
    await fireEvent.press(screen.getByText('Continue to Hearth'));
    expect(mockStoreState.continueAfterInvite).toHaveBeenCalledTimes(1);
    shareSpy.mockRestore();
  });

  it('OnboardingScreen renders bootstrap_error recovery screen', async () => {
    mockStoreState.status = 'bootstrap_error';
    mockStoreState.error = { code: 'network_error', message: 'Connection lost' };
    await render(<OnboardingScreen />);

    expect(screen.getByText('Sync paused')).toBeOnTheScreen();
    expect(screen.getByText('Connection lost')).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('Retry Sync'));
    expect(mockStoreState.retryBootstrap).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByText('Sign Out'));
    expect(mockStoreState.wipeAndSignOut).toHaveBeenCalledTimes(1);
  });

  it('MagicLinkScreen prompts for email on cross-device missing_email error', async () => {
    mockLinkingUrl = 'https://hearth.example.com/auth/link?oobCode=abc';
    mockStoreState.completeMagicLink
      .mockResolvedValueOnce({
        ok: false,
        error: { code: 'missing_email', message: 'Enter email' },
      } as never)
      .mockResolvedValueOnce({ ok: true, value: undefined });

    await render(<MagicLinkScreen />);

    await waitFor(() => {
      expect(screen.getByText('Confirm your email')).toBeOnTheScreen();
    });

    await fireEvent.changeText(screen.getByLabelText('Email address'), 'alex@example.com');
    await fireEvent.press(screen.getByText('Complete Sign In'));

    await waitFor(() => {
      expect(mockStoreState.completeMagicLink).toHaveBeenLastCalledWith(
        mockLinkingUrl,
        'alex@example.com',
      );
    });
  });

  it('JoinByCodeDeepLinkScreen saves pending invite when signed out and handles ready conflict', async () => {
    mockSearchParams = { code: 'abcd23' };
    mockStoreState.status = 'signed_out';
    const { rerender } = await render(<JoinByCodeDeepLinkScreen />);

    await waitFor(() => {
      expect(mockStoreState.setPendingInvite).toHaveBeenCalledWith('ABCD23');
      expect(mockReplace).toHaveBeenCalledWith('/(auth)/sign-in');
    });

    mockStoreState.status = 'ready';
    await rerender(<JoinByCodeDeepLinkScreen />);
    expect(screen.getByText('Already in a household')).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('Go Home'));
    expect(mockReplace).toHaveBeenCalledWith('/');
  });
});
