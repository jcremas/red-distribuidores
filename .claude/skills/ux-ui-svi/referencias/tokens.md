# Tokens del Sistema Vitivinícola Integral 3.0

Valores tomados de `src/styles.css` del prototipo de Lovable. Están escritos como
canales oklch (sin `oklch(...)`) para que Tailwind 3 pueda aplicar opacidad
(`bg-primary/10`).

## `app/globals.css`

```css
:root {
  --radius: 0.75rem;
  --background: 0.963 0.012 79.8;
  --foreground: 0.211 0.033 352.1;
  --card: 0.994 0.006 84.6;
  --primary: 0.44 0.131 15.4;
  --primary-foreground: 0.985 0.008 80;
  --secondary: 0.931 0.019 80.1;
  --muted: 0.931 0.019 80.1;
  --muted-foreground: 0.5 0.021 34.3;
  --accent: 0.934 0.015 33.1;
  --accent-foreground: 0.36 0.11 15.4;
  --destructive: 0.555 0.184 28.5;
  --success: 0.54 0.12 155.6;
  --warning: 0.7 0.145 67.4;
  --warning-foreground: 0.42 0.1 60;
  --info: 0.592 0.124 249.3;
  --gold: 0.795 0.104 87.1;
  --wine-tinto: 0.44 0.131 15.4;
  --wine-blanco: 0.897 0.089 100.2;
  --wine-rosado: 0.772 0.093 2.1;
  --border: 0.898 0.025 81.1;
  --input: 0.878 0.027 81.1;
  --ring: 0.44 0.131 15.4;
  --chart-1: 0.44 0.131 15.4;
  --chart-2: 0.795 0.104 87.1;
  --chart-3: 0.62 0.09 20;
  --chart-4: 0.538 0.021 34.3;
  --chart-5: 0.34 0.06 352;
  --sidebar: 0.211 0.033 352.1;
  --sidebar-foreground: 0.947 0.016 73.7;
  --sidebar-muted: 0.741 0.022 24.9;
  --sidebar-primary: 0.795 0.104 87.1;
  --sidebar-accent: 0.306 0.054 0.1;
  --sidebar-border: 0.306 0.045 353;
}

.dark {
  color-scheme: dark;
  --background: 0.211 0.033 352.1;
  --foreground: 0.947 0.016 73.7;
  --card: 0.249 0.036 352.8;
  --primary: 0.597 0.141 11.2;
  --primary-foreground: 0.985 0.008 80;
  --secondary: 0.295 0.04 352.2;
  --muted: 0.281 0.039 352.2;
  --muted-foreground: 0.741 0.022 24.9;
  --accent: 0.32 0.056 0.1;
  --accent-foreground: 0.947 0.016 73.7;
  --destructive: 0.686 0.166 27.9;
  --success: 0.732 0.121 157.4;
  --warning: 0.799 0.138 75.8;
  --warning-foreground: 0.86 0.12 78;
  --info: 0.713 0.097 247.1;
  --gold: 0.795 0.104 87.1;
  --wine-tinto: 0.56 0.15 14;
  --wine-blanco: 0.897 0.089 100.2;
  --wine-rosado: 0.772 0.093 2.1;
  --border: 0.342 0.043 353.5;
  --input: 0.38 0.045 353.5;
  --ring: 0.795 0.104 87.1;
  --chart-1: 0.597 0.141 11.2;
  --chart-2: 0.795 0.104 87.1;
  --chart-3: 0.72 0.08 20;
  --chart-4: 0.741 0.022 24.9;
  --chart-5: 0.45 0.07 352;
  --sidebar: 0.182 0.026 352.8;
  --sidebar-foreground: 0.947 0.016 73.7;
  --sidebar-muted: 0.741 0.022 24.9;
  --sidebar-primary: 0.795 0.104 87.1;
  --sidebar-accent: 0.281 0.039 352.2;
  --sidebar-border: 0.281 0.039 352.2;
}

@layer base {
  body { @apply bg-background text-foreground font-sans antialiased; font-feature-settings: "tnum" 1; }
}
@layer components {
  .card-soft { @apply rounded-xl border border-border bg-card shadow-soft; }
}
```

## `tailwind.config.ts`

```ts
const c = (v: string) => `oklch(var(--${v}) / <alpha-value>)`;
// darkMode: 'class',
// theme.extend:
colors: {
  background: c('background'), foreground: c('foreground'), card: c('card'),
  primary: { DEFAULT: c('primary'), foreground: c('primary-foreground') },
  secondary: c('secondary'),
  muted: { DEFAULT: c('muted'), foreground: c('muted-foreground') },
  accent: { DEFAULT: c('accent'), foreground: c('accent-foreground') },
  destructive: c('destructive'), success: c('success'), info: c('info'), gold: c('gold'),
  warning: { DEFAULT: c('warning'), foreground: c('warning-foreground') },
  wine: { tinto: c('wine-tinto'), blanco: c('wine-blanco'), rosado: c('wine-rosado') },
  border: c('border'), input: c('input'), ring: c('ring'),
  chart: { 1: c('chart-1'), 2: c('chart-2'), 3: c('chart-3'), 4: c('chart-4'), 5: c('chart-5') },
  sidebar: { DEFAULT: c('sidebar'), foreground: c('sidebar-foreground'), muted: c('sidebar-muted'),
    primary: c('sidebar-primary'), accent: c('sidebar-accent'), border: c('sidebar-border') },
},
borderRadius: { xl: 'var(--radius)', lg: 'calc(var(--radius) - 2px)', md: 'calc(var(--radius) - 4px)' },
fontFamily: { sans: ['var(--font-sans)', 'system-ui'], display: ['var(--font-display)', 'Georgia', 'serif'] },
boxShadow: {
  soft: '0 1px 2px rgb(36 18 26 / 0.05), 0 4px 14px -6px rgb(36 18 26 / 0.09)',
  lift: '0 2px 4px rgb(36 18 26 / 0.06), 0 14px 30px -12px rgb(36 18 26 / 0.18)',
},
```

`font-display` además lleva `font-weight: 600; letter-spacing: -0.01em`.

## Tonos de insignia

| Tono | Clases |
|---|---|
| ok | `bg-success/10 text-success border-success/25` |
| alerta | `bg-warning/15 text-warning-foreground border-warning/35` |
| peligro | `bg-destructive/10 text-destructive border-destructive/25` |
| neutro | `bg-muted text-muted-foreground border-border` |
| info | `bg-info/10 text-info border-info/25` |
| vino | `bg-primary/10 text-primary border-primary/20` |
| oro | `bg-gold/20 text-foreground border-gold/50` |

## Formato

```ts
export function fmtNum(n: number, decimales = 0): string {
  const neg = n < 0;
  const [entero = '0', dec] = Math.abs(n).toFixed(decimales).split('.');
  return `${neg ? '-' : ''}${entero.replace(/\B(?=(\d{3})+(?!\d))/g, '.')}${dec ? `,${dec}` : ''}`;
}
export const fmtL = (n: number) => `${fmtNum(n)} L`;
export const fmtKg = (n: number) => `${fmtNum(n)} kg`;
export const fmtMoney = (n: number, d = 0) => `${n < 0 ? '-' : ''}$ ${fmtNum(Math.abs(n), d)}`;
export const fmtPct = (n: number, d = 0) => `${fmtNum(n, d)} %`;
export function fmtMoneyCorto(n: number): string {
  const a = Math.abs(n), s = n < 0 ? '-' : '';
  if (a >= 1_000_000) return `${s}$ ${fmtNum(a / 1_000_000, 1)} M`;
  if (a >= 1_000) return `${s}$ ${fmtNum(a / 1_000)} mil`;
  return `${s}$ ${fmtNum(a)}`;
}
export const fmtFecha = (iso: string) => { const [a, m, d] = iso.slice(0, 10).split('-'); return `${d}/${m}/${a}`; };
export const fmtFechaCorta = (iso: string) => { const [, m, d] = iso.slice(0, 10).split('-'); return `${d}/${m}`; };
```
