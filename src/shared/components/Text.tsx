import { StyleSheet, Text as RNText, type TextProps, type TextStyle } from 'react-native';
import { cssInterop } from 'nativewind';
import { FACE } from '@/infrastructure/fonts';

/**
 * App-wide Text: tabular figures, so amounts, dates and counts never jitter as digits change, and the Manrope
 * face for its weight (font-semibold → Manrope_600SemiBold). Each face is registered as a normal-weight family
 * (also on the web), so the weight itself is reset: keeping it would make the system fake a bold on top.
 */
export function Text({ style, ...props }: TextProps) {
  const flat: TextStyle = StyleSheet.flatten(style) ?? {};
  const face = flat.fontFamily ? undefined : { fontFamily: FACE[String(flat.fontWeight ?? '400')] ?? FACE['400'], fontWeight: 'normal' as const };
  return <RNText {...props} style={[{ fontVariant: ['tabular-nums'] }, style, face]} />;
}
// className is resolved to `style` before it reaches Text, so the weight a class sets can choose the face
cssInterop(Text, { className: 'style' });
