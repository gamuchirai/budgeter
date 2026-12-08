/// <reference types="jest" />
import { fireEvent, render, screen, userEvent, waitFor } from '@testing-library/react-native';
import { Share } from 'react-native';

const mockReplace = jest.fn();
const mockPush = jest.fn();
let mockSearchParams: Record<string, string | string[] | undefined> = {};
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

  it('OnboardingScreen allows selecting reset day 31 and submits Create Household with day 31', async () => {
    mockStoreState.status = 'needs_onboarding';
    mockStoreState.createHousehold.mockClear();
    await render(<OnboardingScreen />);

    await fireEvent.changeText(screen.getByLabelText('Household name'), 'Month End Home');
    const increaseButton = screen.getByLabelText('Increase reset day');
    for (let i = 1; i < 31; i += 1) {
      await fireEvent.press(increaseButton);
    }

    expect(screen.getByText('31')).toBeOnTheScreen();
    expect(increaseButton).toBeDisabled();

    await fireEvent.press(screen.getByRole('button', { name: 'Create Household' }));

    expect(mockStoreState.createHousehold).toHaveBeenCalledWith({
      name: 'Month End Home',
      baseCurrency: 'USD',
      budgetResetDay: 31,
      displayName: 'Alex',
      avatarColor: '#3B28CC',
    });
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

  it('OnboardingScreen renders loading card while status is initializing', async () => {
    mockStoreState.status = 'initializing';
    await render(<OnboardingScreen />);

    expect(screen.getByText('Setting up your household')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Create Household' })).toBeNull();
  });

  it('OnboardingScreen validates empty household name and submits Join Household flow', async () => {
    const user = userEvent.setup();
    mockStoreState.status = 'needs_onboarding';
    mockStoreState.createHousehold.mockClear();
    mockStoreState.joinHousehold.mockClear();

    await render(<OnboardingScreen />);

    await user.press(screen.getByRole('button', { name: 'Create Household' }));
    expect(screen.getByText('Please enter a household name.')).toBeOnTheScreen();
    expect(mockStoreState.createHousehold).not.toHaveBeenCalled();

    await user.press(screen.getByRole('tab', { name: 'Join Household' }));
    await user.type(screen.getByLabelText('6-character invite code'), '12');
    await user.press(screen.getByRole('button', { name: 'Join Household' }));
    expect(screen.getByText('Enter a valid 6-character invite code.')).toBeOnTheScreen();
    expect(mockStoreState.joinHousehold).not.toHaveBeenCalled();

    await user.clear(screen.getByLabelText('6-character invite code'));
    await user.type(screen.getByLabelText('6-character invite code'), 'abcd23');
    await user.press(screen.getByRole('button', { name: 'Join Household' }));
    expect(mockStoreState.joinHousehold).toHaveBeenCalledWith({
      inviteCode: 'ABCD23',
      displayName: 'Alex',
      avatarColor: '#3B28CC',
    });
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

  it('MagicLinkScreen navigates to onboarding or home once verification succeeds', async () => {
    // covers: AC-2
    mockLinkingUrl = 'https://hearth.example.com/auth/link?oobCode=abc';
    mockStoreState.completeMagicLink.mockImplementationOnce(async () => {
      mockStoreState.status = 'needs_onboarding';
      return { ok: true, value: undefined };
    });

    const { rerender } = await render(<MagicLinkScreen />);
    await waitFor(() => {
      expect(mockStoreState.completeMagicLink).toHaveBeenCalledWith(mockLinkingUrl);
    });
    await rerender(<MagicLinkScreen />);
    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith('/(onboarding)');
    });
  });

  it('MagicLinkScreen navigates to home when verification succeeds for an existing ready user', async () => {
    // covers: AC-2
    mockLinkingUrl = 'https://hearth.example.com/auth/link?oobCode=ready123';
    mockStoreState.completeMagicLink.mockImplementationOnce(async () => {
      mockStoreState.status = 'ready';
      return { ok: true, value: undefined };
    });

    const { rerender } = await render(<MagicLinkScreen />);
    await waitFor(() => {
      expect(mockStoreState.completeMagicLink).toHaveBeenCalledWith(mockLinkingUrl);
    });
    await rerender(<MagicLinkScreen />);
    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith('/(tabs)');
    });
  });

  it('MagicLinkScreen navigates to onboarding after cross-device email confirmation succeeds', async () => {
    // covers: AC-2
    const user = userEvent.setup();
    mockLinkingUrl = 'https://hearth.example.com/auth/link?oobCode=cross123';
    mockStoreState.completeMagicLink
      .mockResolvedValueOnce({
        ok: false,
        error: { code: 'missing_email', message: 'Enter email' },
      } as never)
      .mockImplementationOnce(async () => {
        mockStoreState.status = 'needs_onboarding';
        return { ok: true, value: undefined };
      });

    const { rerender } = await render(<MagicLinkScreen />);
    const emailInput = await screen.findByLabelText('Email address');
    await user.type(emailInput, 'alex@example.com');
    await user.press(screen.getByText('Complete Sign In'));

    await rerender(<MagicLinkScreen />);
    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith('/(onboarding)');
    });
  });

  it('MagicLinkScreen shows error and navigates back to sign-in when link is invalid', async () => {
    // covers: AC-2
    const user = userEvent.setup();
    mockLinkingUrl = 'https://hearth.example.com/auth/link?oobCode=expired';
    mockStoreState.completeMagicLink.mockResolvedValueOnce({
      ok: false,
      error: { code: 'expired_link', message: 'This sign-in link has expired.' },
    } as never);

    await render(<MagicLinkScreen />);
    const errorText = await screen.findByText('This sign-in link has expired.');
    expect(errorText.props.accessibilityLiveRegion).toBe('assertive');

    await user.press(screen.getByText('Back to Sign In'));
    expect(mockReplace).toHaveBeenCalledWith('/(auth)/sign-in');
  });

  it('MagicLinkScreen waits for auth initialization before verifying the incoming link', async () => {
    // covers: AC-2
    mockStoreState.status = 'initializing';
    mockLinkingUrl = 'https://hearth.example.com/auth/link?oobCode=wait123';
    mockStoreState.completeMagicLink.mockClear();

    const { rerender } = await render(<MagicLinkScreen />);
    expect(mockStoreState.completeMagicLink).not.toHaveBeenCalled();

    mockStoreState.status = 'signed_out';
    await rerender(<MagicLinkScreen />);
    await waitFor(() => {
      expect(mockStoreState.completeMagicLink).toHaveBeenCalledWith(mockLinkingUrl);
    });
  });

  it('MagicLinkScreen completes sign-in from route search params when Linking URL is null on warm start', async () => {
    mockLinkingUrl = null;
    mockSearchParams = {
      apiKey: 'test-api-key',
      mode: 'signIn',
      oobCode: 'warm-oob-123',
      lang: 'en',
    };
    mockStoreState.completeMagicLink.mockClear();
    mockStoreState.completeMagicLink.mockImplementationOnce(async () => {
      mockStoreState.status = 'needs_onboarding';
      return { ok: true, value: undefined };
    });

    const { rerender } = await render(<MagicLinkScreen />);
    await waitFor(() => {
      expect(mockStoreState.completeMagicLink).toHaveBeenCalledWith(
        'https://hearth.example.com/auth/link?apiKey=test-api-key&mode=signIn&oobCode=warm-oob-123&lang=en',
      );
    });

    await rerender(<MagicLinkScreen />);
    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith('/(onboarding)');
    });
  });

  it('MagicLinkScreen shows error and Back to Sign In when opened without a link or oobCode', async () => {
    const user = userEvent.setup();
    mockLinkingUrl = null;
    mockSearchParams = {};
    mockStoreState.completeMagicLink.mockClear();

    await render(<MagicLinkScreen />);
    const errorText = await screen.findByText(
      "We couldn't find your sign-in link details. Please open the link from your email again.",
    );
    expect(errorText).toBeOnTheScreen();
    expect(mockStoreState.completeMagicLink).not.toHaveBeenCalled();

    await user.press(screen.getByText('Back to Sign In'));
    expect(mockReplace).toHaveBeenCalledWith('/(auth)/sign-in');
  });

  it('MagicLinkScreen recovers with an error message if completeMagicLink rejects unexpectedly', async () => {
    mockLinkingUrl = 'https://hearth.example.com/auth/link?oobCode=boom';
    mockStoreState.completeMagicLink.mockRejectedValueOnce(new Error('Unexpected failure'));

    await render(<MagicLinkScreen />);
    const errorText = await screen.findByText('Unexpected failure');
    expect(errorText).toBeOnTheScreen();
    expect(screen.getByText('Back to Sign In')).toBeOnTheScreen();
  });

  it('MagicLinkScreen ignores a dev-client launch URL and uses route params instead', async () => {
    mockLinkingUrl =
      'exp+hearth://expo-development-client/?url=http%3A%2F%2F192.168.1.5%3A8081';
    mockSearchParams = {
      mode: 'signIn',
      oobCode: 'dev-client-oob-456',
    };
    mockStoreState.completeMagicLink.mockClear();
    mockStoreState.completeMagicLink.mockImplementationOnce(async () => {
      mockStoreState.status = 'ready';
      return { ok: true, value: undefined };
    });

    const { rerender } = await render(<MagicLinkScreen />);
    await waitFor(() => {
      expect(mockStoreState.completeMagicLink).toHaveBeenCalledWith(
        'https://hearth.example.com/auth/link?mode=signIn&oobCode=dev-client-oob-456',
      );
    });

    await rerender(<MagicLinkScreen />);
    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith('/(tabs)');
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
    expect(mockReplace).toHaveBeenCalledWith('/(tabs)');
  });

  it('OnboardingScreen redirects home and hides create/join forms when status is ready', async () => {
    mockStoreState.status = 'ready';
    await render(<OnboardingScreen />);

    expect(screen.queryByText('Create Household')).toBeNull();
    expect(screen.queryByText('Join Household')).toBeNull();
    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith('/(tabs)');
    });
  });
});
