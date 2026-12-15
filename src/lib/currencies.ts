export const CURATED_CURRENCIES = [
  'USD',
  'EUR',
  'GBP',
  'CAD',
  'AUD',
  'ZAR',
  'MAD',
  'JPY',
  'INR',
] as const;

export type CuratedCurrency = (typeof CURATED_CURRENCIES)[number];
