import {
  Camera,
  Home,
  Landmark,
  PieChart,
  Plus,
  ReceiptText,
  ScrollText,
  X,
  Image as LucideImage,
  type LucideIcon,
} from 'lucide-react-native';

import { colors } from '@/theme/tokens';

export type IconName =
  | 'home'
  | 'budgets'
  | 'loans'
  | 'activity'
  | 'plus'
  | 'camera'
  | 'close'
  | 'image'
  | 'receipt';

export interface IconProps {
  readonly name: IconName;
  readonly size?: number;
  readonly color?: string;
  readonly strokeWidth?: number;
  readonly accessibilityLabel?: string;
}

const ICON_MAP: Record<IconName, LucideIcon> = {
  home: Home,
  budgets: PieChart,
  loans: Landmark,
  activity: ReceiptText,
  plus: Plus,
  camera: Camera,
  close: X,
  image: LucideImage,
  receipt: ScrollText,
};

/** Mapped Lucide vector icon with Hearth default 2px stroke and 22px size. */
export function Icon({
  name,
  size = 22,
  color = colors.textPrimary,
  strokeWidth = 2,
  accessibilityLabel,
}: IconProps) {
  const VectorIcon = ICON_MAP[name];
  const hasLabel = Boolean(accessibilityLabel);

  return (
    <VectorIcon
      size={size}
      color={color}
      strokeWidth={strokeWidth}
      accessible={hasLabel}
      accessibilityLabel={accessibilityLabel}
      accessibilityElementsHidden={!hasLabel}
      importantForAccessibility={hasLabel ? 'yes' : 'no'}
    />
  );
}
