/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        obsidian: '#090C10',
        surface: '#11161F',
        glass: 'rgba(22, 29, 41, 0.88)',
        ink: '#F0F6FC',
        muted: '#8B949E',
        emeraldSignal: '#00D68F',
        crimsonSignal: '#FF4D6A',
        cyanSignal: '#22D3EE',
        violetSignal: '#A855F7',
        amberSignal: '#F59E0B',
        slateSignal: '#64748B',
      },
      fontFamily: {
        sans: ['Inter', '"Noto Sans SC"', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      transitionTimingFunction: {
        craft: 'cubic-bezier(0.22, 1, 0.36, 1)',
      },
    },
  },
  plugins: [],
};
