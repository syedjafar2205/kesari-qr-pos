# Design: Zavlo Technologies

The locked system. Every Hallmark run reads this first and pages share it. Change it on purpose; the file is the rule.

## System
- Genre: modern-minimal (landing page) and app scope (operational screens)
- Shape of the first page: Stage landing page with 3D scroll stack; operational screens use shared sidebar/top-bar shells
- Theme: brand (Obsidian & Electric Emerald, dynamic per-restaurant `--brand` override via `applyBrandColor`)
- Axes: dark/grotesk-sans/chromatic-emerald · posture: committed

## Tokens
`public/css/tokens.css` is the source of truth. The roles:
```css
:root {
  --bg: #091310;  --surface: #0D1E19;  --surface-warm: #122922;  --surface-muted: #17332A;
  --ink: #F4F2EC;  --ink-muted: #A8B8B0;  --ink-soft: #94A89F;
  --border: rgba(244, 242, 236, 0.14);  --border-strong: rgba(244, 242, 236, 0.28);
  --brand: #10B981;  --brand-dark: #059669;  --ink-on-accent: #052016;  --focus-ring: #6EE7B7;
  --font-display: 'Bricolage Grotesque', system-ui, sans-serif;
  --font-body: 'Plus Jakarta Sans', 'Noto Sans Telugu', system-ui, sans-serif;
  --font-mono: ui-monospace, 'SFMono-Regular', Menlo, monospace;
  --radius-sm: 12px;  --radius-md: 16px;  --radius-lg: 24px;  --radius-pill: 999px;
}
```
The 4px spacing scale (`--space-1` to `--space-20`), durations, and exponential ease-out curves live in `public/css/tokens.css`.

## Controls
- Primary: `var(--brand)` fill with `var(--ink-on-accent)` text, pill radius, 40 to 44px height.
- Secondary: `var(--surface)` fill with `1px solid var(--border-strong)` hairline, same radius and height.
- Every interactive control carries instant `:focus-visible`, `:active`, and three-channel `:disabled`.

## Motion
- Character: brisk (`transform` and `opacity` only, exponential ease-out `cubic-bezier(0.22, 1, 0.36, 1)`).
- Reduced motion collapses all transitions and animations immediately.

## Exports
`public/css/tokens.css` and `public/css/base.css` in this project.
