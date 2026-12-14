import { useFonts } from 'expo-font';
import {
  Manrope_400Regular, Manrope_500Medium, Manrope_600SemiBold, Manrope_700Bold, Manrope_800ExtraBold,
} from '@expo-google-fonts/manrope';

/**
 * Manrope, the design system's typeface. A custom font on iOS and Android has one family name per weight,
 * so text picks its face from its weight (shared/components/Text.tsx) instead of setting fontWeight.
 */
export const FACE: Record<string, string> = {
  '100': 'Manrope_400Regular', '200': 'Manrope_400Regular', '300': 'Manrope_400Regular',
  '400': 'Manrope_400Regular', normal: 'Manrope_400Regular',
  '500': 'Manrope_500Medium',
  '600': 'Manrope_600SemiBold',
  '700': 'Manrope_700Bold', bold: 'Manrope_700Bold',
  '800': 'Manrope_800ExtraBold', '900': 'Manrope_800ExtraBold',
};

/**
 * Manrope with tabular digits as the default figures, for amount inputs: iOS text inputs clip glyphs when fontVariant
 * is set, so the figures are baked into these faces (scripts/freeze-tnum.py). Other weights use the regular faces.
 */
export const TNUM_FACE: Record<string, string> = { '400': 'ManropeTnum_400Regular', '600': 'ManropeTnum_600SemiBold' };

/** True once the faces are ready; the root layout holds its first paint until then, so text never reflows. */
export function useAppFonts(): boolean {
  const [loaded, error] = useFonts({
    Manrope_400Regular, Manrope_500Medium, Manrope_600SemiBold, Manrope_700Bold, Manrope_800ExtraBold,
    ManropeTnum_400Regular: require('../../../assets/fonts/ManropeTnum_400Regular.ttf'),
    ManropeTnum_600SemiBold: require('../../../assets/fonts/ManropeTnum_600SemiBold.ttf'),
  });
  return loaded || !!error; // a font that fails to load falls back to the system face rather than a blank app
}
