import { createContext, useContext, type ReactNode } from 'react';

export interface ThemeFontContextValue {
  readonly fontFallback: boolean;
}

const ThemeFontContext = createContext<ThemeFontContextValue>({
  fontFallback: false,
});

export interface ThemeFontProviderProps {
  readonly fontFallback: boolean;
  readonly children: ReactNode;
}

/** Provides whether custom fonts failed or timed out and system fallback fonts should be used. */
export function ThemeFontProvider({
  fontFallback,
  children,
}: ThemeFontProviderProps) {
  return (
    <ThemeFontContext.Provider value={{ fontFallback }}>
      {children}
    </ThemeFontContext.Provider>
  );
}

/** Reads the current font loading fallback flag from `ThemeFontProvider`. */
export function useThemeFont(): ThemeFontContextValue {
  return useContext(ThemeFontContext);
}
