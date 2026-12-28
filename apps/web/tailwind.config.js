/** @type {import('tailwindcss').Config} */
const colors = require('tailwindcss/colors');

module.exports = {
  content: [
    './components/**/*.{js,ts,jsx,tsx,mdx}',
    './app/**/*.{js,ts,jsx,tsx,mdx}',
    './lib/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        brand: colors.indigo,
        accent: colors.amber,
      },
      fontFamily: {
        sans: [
          'Inter',
          'ui-sans-serif',
          'system-ui',
          '-apple-system',
          'BlinkMacSystemFont',
          '"Segoe UI"',
          'Roboto',
          '"Helvetica Neue"',
          'Arial',
          '"Noto Sans"',
          'sans-serif',
        ],
        display: [
          '"Plus Jakarta Sans"',
          'Inter',
          'ui-sans-serif',
          'system-ui',
          '-apple-system',
          'BlinkMacSystemFont',
          '"Segoe UI"',
          'Roboto',
          'sans-serif',
        ],
      },
      boxShadow: {
        card: '0 1px 2px rgba(15, 23, 42, 0.04), 0 12px 32px -14px rgba(15, 23, 42, 0.16)',
        'card-hover': '0 2px 4px rgba(15, 23, 42, 0.05), 0 22px 44px -18px rgba(79, 70, 229, 0.28)',
        brand: '0 10px 24px -10px rgba(79, 70, 229, 0.65)',
        glow: '0 24px 60px -20px rgba(79, 70, 229, 0.55)',
        nav: '0 10px 30px -18px rgba(2, 6, 23, 0.8)',
      },
      backgroundImage: {
        'brand-gradient': 'linear-gradient(135deg, #312e81 0%, #4f46e5 48%, #7c3aed 100%)',
        'brand-gradient-soft': 'linear-gradient(135deg, #eef2ff 0%, #f5f3ff 50%, #fdf4ff 100%)',
        'accent-gradient': 'linear-gradient(135deg, #f59e0b 0%, #f97316 100%)',
        'mesh-dark':
          'radial-gradient(900px 420px at 12% -10%, rgba(99,102,241,0.38), transparent 60%), radial-gradient(700px 380px at 95% 0%, rgba(168,85,247,0.30), transparent 55%), radial-gradient(600px 340px at 50% 110%, rgba(14,165,233,0.18), transparent 60%)',
      },
      keyframes: {
        'fade-up': {
          '0%': { opacity: '0', transform: 'translateY(10px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        'float-slow': {
          '0%, 100%': { transform: 'translateY(0px)' },
          '50%': { transform: 'translateY(-8px)' },
        },
      },
      animation: {
        'fade-up': 'fade-up 0.45s ease-out both',
        'float-slow': 'float-slow 7s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};
