import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { spacing } from '@/theme/tokens';

export interface OverlayInsets {
  readonly topInset: number;
  readonly bottomPadding: number;
}

/** Live inset values shared by bottom sheets and native modal surfaces. */
export function useOverlayInsets(): OverlayInsets {
  const insets = useSafeAreaInsets();
  return {
    topInset: insets.top,
    bottomPadding: Math.max(insets.bottom, spacing.lg),
  };
}
