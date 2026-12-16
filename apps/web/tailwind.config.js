/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        gold: {
          DEFAULT: '#a98236',
          light: '#c9a052',
          dark: '#8a6b2e',
        },
        cream: {
          DEFAULT: '#fdfaf5',
          dark: '#f5f0e8',
        },
        black: {
          DEFAULT: '#1a1a1a',
          soft: '#2a2a2a',
        },
      },
      fontFamily: {
        cinzel: ['Cinzel', 'serif'],
        manrope: ['Manrope', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
