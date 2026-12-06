export const INVITE_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const INVITE_CODE_LENGTH = 6;

export interface DefaultCategorySeed {
  readonly name: string;
  readonly kind: 'expense' | 'income';
  readonly icon: string;
  readonly colorToken: string;
  readonly sortOrder: number;
}

/**
 * Deterministic 11-item prototype category seed list created during household
 * creation (`createHousehold`).
 */
export const DEFAULT_CATEGORIES: readonly DefaultCategorySeed[] = [
  { name: 'Groceries', kind: 'expense', icon: '🛒', colorToken: '#34A853', sortOrder: 0 },
  { name: 'Dining', kind: 'expense', icon: '🍽️', colorToken: '#F26D5B', sortOrder: 1 },
  { name: 'Utilities', kind: 'expense', icon: '💡', colorToken: '#F5A623', sortOrder: 2 },
  { name: 'Transport', kind: 'expense', icon: '🚗', colorToken: '#3B82F6', sortOrder: 3 },
  { name: 'Kids', kind: 'expense', icon: '🧸', colorToken: '#EC4899', sortOrder: 4 },
  { name: 'Home', kind: 'expense', icon: '🏠', colorToken: '#6366F1', sortOrder: 5 },
  { name: 'Subscriptions', kind: 'expense', icon: '📺', colorToken: '#8B5CF6', sortOrder: 6 },
  { name: 'Salary', kind: 'income', icon: '💼', colorToken: '#10B981', sortOrder: 0 },
  { name: 'Freelance', kind: 'income', icon: '💻', colorToken: '#0EA5E9', sortOrder: 1 },
  { name: 'Bonus', kind: 'income', icon: '🎁', colorToken: '#8B5CF6', sortOrder: 2 },
  { name: 'Refund', kind: 'income', icon: '↩️', colorToken: '#64748B', sortOrder: 3 },
];
