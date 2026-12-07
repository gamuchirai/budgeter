import { Platform } from 'react-native';
import {
  AlertCircle,
  Camera,
  Check,
  ChevronDown,
  DatabaseZap,
  Home,
  Landmark,
  Mail,
  MailCheck,
  PieChart,
  Plus,
  ReceiptText,
  ScrollText,
  Users,
  WifiOff,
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
  | 'receipt'
  | 'mail'
  | 'mailCheck'
  | 'users'
  | 'wifiOff'
  | 'alertCircle'
  | 'check'
  | 'chevronDown'
  | 'databaseZap';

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
  mail: Mail,
  mailCheck: MailCheck,
  users: Users,
  wifiOff: WifiOff,
  alertCircle: AlertCircle,
  check: Check,
  chevronDown: ChevronDown,
  databaseZap: DatabaseZap,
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
  const a11yProps =
    Platform.OS === 'web'
      ? {
          'aria-hidden': !hasLabel,
          ...(accessibilityLabel ? { 'aria-label': accessibilityLabel } : {}),
        }
      : {
          accessible: hasLabel,
          accessibilityLabel,
          accessibilityElementsHidden: !hasLabel,
          importantForAccessibility: (hasLabel ? 'yes' : 'no') as 'yes' | 'no',
        };

  return (
    <VectorIcon
      size={size}
      color={color}
      strokeWidth={strokeWidth}
      {...a11yProps}
    />
  );
}
