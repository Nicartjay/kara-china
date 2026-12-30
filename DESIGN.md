# DESIGN.md — Kara China FX Visual & Motion Specification

## Aesthetic Direction
**Editorial Currency Desk (Light Default)** paired with **Precision FX Terminal (Dark Toggle)**.
Inspired by physical foreign-exchange dealing slips, Swiss bank ledgers, and Braun/Dieter Rams desk instruments. Every hairline, numeral, and motion cue earns its place—let the layout and mathematics do the explaining.

## Anti-AI-Slop Rules (Strictly Enforced)
1. **No purple/violet accents** on dark or light surfaces.
2. **No glowing borders**, drop-shadow neon halos, or CSS gradient text fills.
3. **No pulsing pill badges** ("✦ Live Rates") above headlines.
4. **No fake marketing hero**, invented stat banners, or unnecessary filler subtitles.
5. **No default Inter/Roboto typography**—named font pairing only.
6. **No over-nested rounded cards**—use hairline ledger rules (`1px solid var(--border-rule)`) and recessed tonal zones.
7. **Tactile material depth**: subtle archival paper grain (`2.4%` SVG fractal noise) on light canvas; crisp matte instrument surface on dark.

## Exact Color Palette
### Editorial Currency Desk (Light — Default)
- `--bg-canvas`: `#F6F3EC` (Unbleached archival paper)
- `--bg-surface`: `#FFFDF9` (Cotton dealing slip)
- `--bg-inset`: `#EFEAE0` (Recessed ledger well)
- `--ink-primary`: `#181614` (Warm carbon espresso)
- `--ink-secondary`: `#47413B` (Deep charcoal ink)
- `--ink-muted`: `#6B635A` (Graphite pencil)
- `--border-rule`: `#DDD6C9` (1px ledger rule)
- `--border-strong`: `#B8AFA0` (Rule accent on focus/active)
- `--accent-carry`: `#C83E2B` (Vermilion stamp — active carry, `+3%` alert, caliper reticle)
- `--accent-wise`: `#1B5E43` (Banknote forest — Wise track & FX verified)
- `--accent-paypal`: `#1F4E8C` (Ledger cobalt — PayPal `/60` track)

### Precision FX Terminal (Dark — Toggle)
- `--bg-canvas`: `#111315` (Matte obsidian slate)
- `--bg-surface`: `#171A1E` (Elevated gunmetal)
- `--bg-inset`: `#1F2329` (Recessed instrument readout)
- `--ink-primary`: `#F2EFE9` (Warm archival ivory)
- `--ink-secondary`: `#C6C0B7` (Soft parchment)
- `--ink-muted`: `#8E887E` (Muted pewter)
- `--border-rule`: `#292E36` (1px hairline rule)
- `--border-strong`: `#474F5B` (Active focus rule)
- `--accent-carry`: `#E09F3E` (Instrument brass — active carry & caliper reticle)
- `--accent-wise`: `#34A878` (Terminal emerald)
- `--accent-paypal`: `#5A93D8` (Steel azure)

## Typography
- **Display / Brand**: `Instrument Serif` (regular, `-0.015em` tracking)
- **UI & Ledger Labels**: `Plus Jakarta Sans` (`500`–`600`, micro uppercase labels `0.6875rem` with `0.09em` tracking)
- **Figures, Rates, Formulas & Odometer Drums**: `JetBrains Mono` with `font-variant-numeric: tabular-nums lining-nums`

## Motion Choreography
- **Digit Rollers**: GPU-composited `transform: translate3d(0, calc(var(--digit) * -10%), 0)` with `cubic-bezier(0.22, 1, 0.36, 1)` (`340ms` cinematic / `170ms` snappy / `0ms` instant).
- **Rounding Caliper**: Slides horizontally right-to-left (`0.0X → 0.X0 → 0X.00` or `×100`), locking precisely onto each inspected digit index with tactile vermilion/brass pulse when a carry fires (`≥ 5`) and cool slate hold when floor-safe (`< 5`).
- **Accessibility**: Full `@media (prefers-reduced-motion: reduce)` respect and manual speed selector.
