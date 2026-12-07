const tokens = require('./src/theme/tokens.json');

/** @param {Record<string, number>} scale */
function toPxScale(scale) {
  return Object.fromEntries(
    Object.entries(scale).map(([key, value]) => [key, `${value}px`])
  );
}

/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  content: ['./src/**/*.{js,jsx,ts,tsx}'],
  presets: [require('nativewind/preset')],
  theme: {
    extend: {
      colors: tokens.colors,
      spacing: toPxScale(tokens.spacing),
      borderRadius: toPxScale(tokens.radii),
    },
  },
  plugins: [],
};
