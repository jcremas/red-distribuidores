import type { Config } from 'tailwindcss';
export default {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        tinta: { DEFAULT: '#16161a', soft: '#2a2a31' },
        vino: { DEFAULT: '#6b1f2a', claro: '#f6ecee' },
      },
    },
  },
  plugins: [],
} satisfies Config;
