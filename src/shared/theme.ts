import { useColorScheme } from 'react-native';
import { vars } from 'nativewind';
import { useStore } from '@/store';

export type Scheme = 'light' | 'dark';
export type ThemePref = 'system' | Scheme;

/**
 * The two palettes (Notion's dark and light). Tailwind classes read them as CSS variables
 * (tailwind.config.js), code that needs a raw colour (icons, animated styles) reads them through useColors().
 * Blue = links and selection; green/red = money only; `soft` = a tinted background for that colour.
 */
export const PALETTE = {
  dark: {
    brand: '#447acb', 'brand-soft': '#1f282d',
    owed: '#4f9768', 'owed-soft': '#242b26',
    owe: '#be524b', 'owe-soft': '#332523',
    ink: '#d4d4d4', muted: '#9b9b9b', line: '#373737',
    canvas: '#191919', surface: '#252525', 'surface-2': '#2f2f2f',
  },
  light: {
    brand: '#2383e2', 'brand-soft': '#e7f3f8',
    owed: '#448361', 'owed-soft': '#edf3ec',
    owe: '#d44c47', 'owe-soft': '#fdebec',
    ink: '#37352f', muted: '#787774', line: '#e3e2e0',
    canvas: '#ffffff', surface: '#f7f7f5', 'surface-2': '#efefed',
  },
} as const;
export type Colors = { [K in keyof typeof PALETTE.dark]: string };

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(' ');

/** `--ink: "212 212 212"` and so on, the form `rgb(var(--ink) / <alpha>)` expects. */
export const cssVars = (s: Scheme) =>
  Object.fromEntries(Object.entries(PALETTE[s]).map(([k, v]) => [`--${k}`, channels(v)])) as Record<string, string>;

/** NativeWind style that sets the palette for everything under it. */
export const themeStyle = { dark: vars(cssVars('dark')), light: vars(cssVars('light')) };

/** The scheme in use: the saved choice, or the device's when it is "system". */
export function useScheme(): Scheme {
  const pref = useStore((s) => s.theme);
  const system = useColorScheme();
  return pref === 'system' ? (system === 'light' ? 'light' : 'dark') : pref;
}

export const useColors = (): Colors => PALETTE[useScheme()];

/**
 * Code across the app passes dark-palette hex values (icon colours and the like). This maps one to the same
 * role in the palette in use, so a colour picked for dark mode follows the theme. Other colours pass through.
 */
const ROLE = Object.fromEntries(Object.entries(PALETTE.dark).map(([k, v]) => [v, k])) as Record<string, keyof Colors>;
export const useThemed = () => {
  const c = useColors();
  return (hex?: string) => (hex && ROLE[hex.toLowerCase()] ? c[ROLE[hex.toLowerCase()]] : hex);
};
