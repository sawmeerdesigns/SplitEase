// NativeWind builds one style table per platform. Keep web-only desktop classes out of the iOS/Android ones.
const native = !!process.env.NATIVEWIND_OS && process.env.NATIVEWIND_OS !== 'web';

/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{ts,tsx}', ...(native ? ['!./src/desktop/**', '!./src/**/*.web.{ts,tsx}'] : [])],
  presets: [require('nativewind/preset')],
  // 'class', not the default 'media': with 'media' NativeWind's web runtime throws on load in dev ("Cannot manually set color scheme"). The app is dark-only.
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        // Notion dark palette: soft-black canvas, grey surfaces, off-white ink. `soft` = tinted background for that colour
        // (selected chips, owed/owe badges). Blue = links and selection; green/red = money only.
        brand: { DEFAULT: '#447acb', soft: '#1f282d' },
        owed: { DEFAULT: '#4f9768', soft: '#242b26' },
        owe: { DEFAULT: '#be524b', soft: '#332523' },
        ink: '#d4d4d4',
        muted: '#9b9b9b',
        line: '#373737',
        canvas: '#191919',
        surface: { DEFAULT: '#252525', 2: '#2f2f2f' },
      },
    },
  },
  plugins: [],
};
