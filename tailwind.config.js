/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: { 950: '#0a0510', 900: '#10081a', 800: '#180d26', 700: '#221335', 600: '#2f1b47', 500: '#45295f' },
        turq: '#ff2d95',
        volt: '#9d3bff',
      },
      fontFamily: { sans: ['Inter', 'system-ui', 'Segoe UI', 'Roboto', 'sans-serif'] },
      boxShadow: { glow: '0 0 24px rgba(255,45,149,.35)', glowv: '0 0 24px rgba(157,59,255,.35)' },
    },
  },
  plugins: [],
};
