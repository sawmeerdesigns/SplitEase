// NativeWind builds one style table per platform. Keep web-only desktop classes out of the iOS/Android ones.
const native = !!process.env.NATIVEWIND_OS && process.env.NATIVEWIND_OS !== 'web';

const v = (name) => `rgb(var(--${name}) / <alpha-value>)`;

/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{ts,tsx}', ...(native ? ['!./src/desktop/**', '!./src/**/*.web.{ts,tsx}'] : [])],
  presets: [require('nativewind/preset')],
  // 'class', not the default 'media': with 'media' NativeWind's web runtime throws on load in dev ("Cannot manually set color scheme"). The theme is switched with CSS variables instead (src/shared/theme.ts).
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        // Theme colours are CSS variables (rgb channels), set from src/shared/theme.ts: Notion dark or light.
        // `soft` = tinted background for that colour (selected chips, owed/owe badges). Blue = links and
        // selection; green/red = money only.
        brand: { DEFAULT: v('brand'), soft: v('brand-soft') },
        owed: { DEFAULT: v('owed'), soft: v('owed-soft') },
        owe: { DEFAULT: v('owe'), soft: v('owe-soft') },
        ink: v('ink'),
        muted: v('muted'),
        line: v('line'),
        canvas: v('canvas'),
        surface: { DEFAULT: v('surface'), 2: v('surface-2') },
      },
    },
  },
  plugins: [],
};
