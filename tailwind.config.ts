import type { Config } from 'tailwindcss';

// Tokens del estilo 3.0 (ver .claude/skills/ux-ui-svi): canales oklch en app/globals.css.
const c = (v: string) => `oklch(var(--${v}) / <alpha-value>)`;
export default {
  darkMode: 'class',
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        background: c('background'),
        foreground: c('foreground'),
        card: c('card'),
        primary: { DEFAULT: c('primary'), foreground: c('primary-foreground') },
        secondary: c('secondary'),
        muted: { DEFAULT: c('muted'), foreground: c('muted-foreground') },
        accent: { DEFAULT: c('accent'), foreground: c('accent-foreground') },
        destructive: c('destructive'),
        success: c('success'),
        warning: { DEFAULT: c('warning'), foreground: c('warning-foreground') },
        info: c('info'),
        gold: c('gold'),
        sidebar: { DEFAULT: c('sidebar'), foreground: c('sidebar-foreground'), muted: c('sidebar-muted'), tenue: c('sidebar-tenue') },
        wine: { tinto: c('wine-tinto'), blanco: c('wine-blanco'), rosado: c('wine-rosado'), naranjo: c('wine-naranjo') },
        border: c('border'),
        ring: c('ring'),
      },
      // text-primary es más claro de noche que bg-primary: un solo valor no se lee bien como texto y como fondo.
      textColor: { primary: { DEFAULT: c('primary-texto'), foreground: c('primary-foreground') } },
      fontFamily: {
        svi: ['var(--font-svi)', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        display: ['var(--font-display)', 'Georgia', 'serif'],
      },
      boxShadow: {
        soft: '0 1px 2px rgb(36 18 26 / 0.05), 0 4px 14px -6px rgb(36 18 26 / 0.09)',
        lift: '0 2px 4px rgb(36 18 26 / 0.06), 0 14px 30px -12px rgb(36 18 26 / 0.18)',
      },
    },
  },
  plugins: [],
} satisfies Config;
