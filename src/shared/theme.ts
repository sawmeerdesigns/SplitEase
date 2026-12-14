import { useColorScheme } from 'react-native';
import { vars } from 'nativewind';
import { useStore } from '@/store';

export type Scheme = 'light' | 'dark';
export type ThemePref = 'system' | Scheme;

/**
 * The two palettes: Sameer's design system (warm neutrals, Manrope), with fracX blue as the one accent. Tailwind classes read them as CSS variables
 * (tailwind.config.js), code that needs a raw colour (icons, animated styles) reads them through useColors().
 * Blue = links and selection; green/red = money only; `soft` = a tinted background for that colour.
 */
export const PALETTE = {
  dark: {
    brand: '#447acb', 'brand-soft': '#1b2433',
    owed: '#68b889', 'owed-soft': '#10281c',
    owe: '#e47a73', 'owe-soft': '#381512',
    ink: '#faf9f7', muted: '#aaa195', line: '#514b44',
    canvas: '#121110', surface: '#1e1b19', 'surface-2': '#35312d',
  },
  light: {
    brand: '#2383e2', 'brand-soft': '#e7f1fb',
    owed: '#327b53', 'owed-soft': '#eff8f2',
    owe: '#ae3b35', 'owe-soft': '#fff1ef',
    ink: '#1e1b19', muted: '#756e66', line: '#ded9d0',
    canvas: '#ffffff', surface: '#f5f3ef', 'surface-2': '#ece9e3',
  },
} as const;
export type Colors = { [K in keyof typeof PALETTE.dark]: string };

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(' ');

/** `--ink: "212 212 212"` and so on, the form `rgb(var(--ink) / <alpha>)` expects. */
export const cssVars = (s: Scheme) =>
  Object.fromEntries(Object.entries(PALETTE[s]).map(([k, v]) => [`--${k}`, channels(v)])) as Record<string, string>;

/** NativeWind style that sets the palette for everything under it. */
export const themeStyle = { dark: vars(cssVars('dark')), light: vars(cssVars('light')) };

/** The scheme in use: the saved choice, or the device's when it is "system". Web pages are pre-rendered dark. */
export function useScheme(): Scheme {
  const pref = useStore((s) => s.theme);
  const system = typeof window === 'undefined' ? 'dark' : useColorScheme(); // eslint-disable-line react-hooks/rules-of-hooks -- fixed per environment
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
