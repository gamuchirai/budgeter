import { Platform } from 'react-native';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Bell,
  Calendar,
  Camera,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  DatabaseZap,
  Delete,
  Eye,
  EyeOff,
  Home,
  Landmark,
  Mail,
  MailCheck,
  Menu,
  MoreVertical,
  Pencil,
  PieChart,
  Plus,
  ReceiptText,
  ScrollText,
  Search,
  SlidersHorizontal,
  Trash2,
  Users,
  Wallet,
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
  | 'calendar'
  | 'check'
  | 'chevronDown'
  | 'chevronLeft'
  | 'chevronRight'
  | 'databaseZap'
  | 'backspace'
  | 'pencil'
  | 'search'
  | 'trash'
  | 'menu'
  | 'bell'
  | 'slidersHorizontal'
  | 'moreVertical'
  | 'wallet'
  | 'eye'
  | 'eyeOff'
  | 'arrowUp'
  | 'arrowDown';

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
  calendar: Calendar,
  check: Check,
  chevronDown: ChevronDown,
  chevronLeft: ChevronLeft,
  chevronRight: ChevronRight,
  databaseZap: DatabaseZap,
  backspace: Delete,
  pencil: Pencil,
  search: Search,
  trash: Trash2,
  menu: Menu,
  bell: Bell,
  slidersHorizontal: SlidersHorizontal,
  moreVertical: MoreVertical,
  wallet: Wallet,
  eye: Eye,
  eyeOff: EyeOff,
  arrowUp: ArrowUp,
  arrowDown: ArrowDown,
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
