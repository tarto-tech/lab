/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: {
    extend: {
      fontSize: { '2xs': '10px', xs: '11px', sm: '12px', base: '13px' },
      colors: {
        border: '#cbd5e1',
        'border-light': '#e2e8f0',
        canvas: '#f8fafc',
        surface: '#ffffff',
        primary: '#1d4ed8',
        'primary-hover': '#1e40af',
      },
    },
  },
  plugins: [],
};
