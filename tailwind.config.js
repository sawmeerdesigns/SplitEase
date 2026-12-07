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
        // Dark, Framer-style: near-black canvas, charcoal surfaces, white ink, one blue for links/selection.
        brand: '#0099ff',
        owed: '#22c55e',
        owe: '#ff5577',
        ink: '#ffffff',
        muted: '#999999',
        line: '#262626',
        canvas: '#090909',
        surface: { DEFAULT: '#141414', 2: '#1c1c1c' },
      },
    },
  },
  plugins: [],
};
