/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: {
        mono: ['JetBrains Mono', 'Fira Code', 'monospace'],
      },
      colors: {
        // Near-black surfaces
        ink: {
          950: '#050505',
          900: '#0a0a0a',
          800: '#111111',
          700: '#1a1a1a',
          600: '#242424',
          500: '#2e2e2e',
          400: '#404040',
        },
        // CNS orange accent
        cns: {
          DEFAULT: '#f97316',
          hover:   '#ea580c',
          dim:     'rgba(249,115,22,0.12)',
          border:  'rgba(249,115,22,0.35)',
        },
      },
    },
  },
  plugins: [],
}
