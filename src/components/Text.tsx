import { Text as RNText, type TextProps } from 'react-native';

/** App-wide Text with tabular figures, so amounts, dates and counts never jitter as digits change. */
export function Text({ style, ...props }: TextProps) {
  return <RNText {...props} style={[{ fontVariant: ['tabular-nums'] }, style]} />;
}
