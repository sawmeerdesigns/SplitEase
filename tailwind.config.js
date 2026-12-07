/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{ts,tsx}'],
  presets: [require('nativewind/preset')],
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
