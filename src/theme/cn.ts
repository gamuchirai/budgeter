import { twMerge, type ClassNameValue } from 'tailwind-merge';

/** Merges conditional NativeWind class strings without dropping conflicting utilities. */
export function cn(...inputs: readonly ClassNameValue[]): string {
  return twMerge(...inputs);
}
