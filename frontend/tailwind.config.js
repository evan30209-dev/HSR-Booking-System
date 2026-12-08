/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        'hsr-orange': '#ea580c',
        'hsr-orange-dark': '#c2410c',
        'hsr-orange-light': '#fff7ed',
        'hsr-slate': '#1e293b',
        'hsr-business': '#92400e',
        'hsr-business-bg': '#fef3c7',
      },
      boxShadow: {
        xs: '0 1px 2px 0 rgb(0 0 0 / 0.05)',
      },
      backdropBlur: {
        xs: '2px',
      },
    },
  },
  plugins: [],
};
