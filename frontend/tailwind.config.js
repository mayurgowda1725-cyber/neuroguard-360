/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        navy: {
          950: '#040711',
          900: '#070c1b',
          800: '#0c142a',
          700: '#131f3f',
        },
        cyanGlow: '#22d3ee',
        purpleGlow: '#a855f7',
        softBlue: '#60a5fa',
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      boxShadow: {
        glowCyan: '0 0 24px rgba(34, 211, 238, 0.18)',
        glowPurple: '0 0 24px rgba(168, 85, 247, 0.2)',
      },
    },
  },
  plugins: [],
};
