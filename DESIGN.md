# DESIGN.md — Kara China FX (Minimalist Material Design 3)

## Aesthetic Direction
Clean, serene **Material Design 3** currency calculator built around tonal surface elevation, rounded full-pill controls, generous whitespace, and purposeful physics-based motion. Zero marketing clutter, zero glowing neon/purple slop, zero extraneous panels.

## Color Tokens
- **Light (Default)**: Canvas `#F5F7F8`, Elevated Card `#FFFFFF`, Tonal Container `#EEF1F4`, Primary Ink `#181C20`, Accent Teal `#0F766E`, Wise Forest `#166534`, PayPal Blue `#005EA6`, Surcharge Amber `#B45309`.
- **Dark (Toggle)**: Canvas `#101316`, Elevated Card `#181C20`, Tonal Container `#22272D`, Primary Ink `#ECEFF2`, Accent Teal `#2DD4BF`, Wise Green `#22C55E`, PayPal Azure `#3894E8`, Surcharge Amber `#FBBF24`.

## Typography & Shape
- UI: `Plus Jakarta Sans` (`500`–`800`)
- Numerals: `JetBrains Mono` (`tabular-nums lining-nums`)
- Shape scale: `20px` cards, `14px` tonal wells, `9999px` full-pill sliders and buttons.

## Layout Scope
- Minimal Top App Bar (Brand mark, compact Live FX chip, Copy Quote, Variations, Theme toggle).
- Two-column single-viewport workspace:
  - Left: **CNY Order Input** (Single/Batch, quick chips, `+3%` surcharge banner when `> ¥200`, Live PHP & USD tiles).
  - Right: **Wise Card** and **PayPal Card** — each showing the official brand logo, a gliding pill tier slider (`+₱300 | +₱500 | +₱1,000`), rolling odometer USD quote, PHP subtext, and a collapsible inline original-value + rounding steps drawer.
