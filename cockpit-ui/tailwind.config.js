/** Tailwind v3 de propósito: o v4 exige Safari 16.4+ e quebra no iPadOS 15. */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  safelist: ['sky', 'emerald', 'amber', 'red', 'violet', 'rose'].map((c) => `text-${c}-300`),
  theme: {
    extend: {
      colors: {
        cockpit: { bg: '#050508', panel: '#0b0d14', line: '#1a2233', mute: '#6b7488' },
        id7: { blue: '#0066FF', cyan: '#00D4FF', red: '#FF1E1E', orange: '#FF8800' },
      },
      fontFamily: {
        display: ['Rajdhani', '-apple-system', 'system-ui', 'sans-serif'],
        sans: ['-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
    },
  },
  plugins: [],
}
