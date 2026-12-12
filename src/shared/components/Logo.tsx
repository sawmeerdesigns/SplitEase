import Svg, { Circle, ClipPath, Defs, Polygon, Rect } from 'react-native-svg';

/**
 * The fracX mark: a coin cut by a fraction slash, one half off-white, the other brand blue, on the dark tile.
 * Same drawing as the app icon (assets/brand/*.svg). The tile stays dark in light mode, like the icon.
 */
export function Logo({ size = 32 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100" accessibilityLabel="fracX">
      <Defs>
        <ClipPath id="fracx-a"><Polygon points="104.3,-57.0 -8.3,154.9 -114.3,98.6 -1.6,-113.3" /></ClipPath>
        <ClipPath id="fracx-b"><Polygon points="108.3,-54.9 -4.3,157.0 101.6,213.3 214.3,1.4" /></ClipPath>
      </Defs>
      <Rect width="100" height="100" rx="24" fill="#191919" />
      <Circle cx="50" cy="50" r="30" fill="#d4d4d4" clipPath="url(#fracx-a)" />
      <Circle cx="50" cy="50" r="30" fill="#447acb" clipPath="url(#fracx-b)" />
    </Svg>
  );
}
