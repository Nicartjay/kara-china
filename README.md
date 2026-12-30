# Kara China FX — Currency & Quotation Desk

Automated CNY → PHP → USD quotation calculator built for Cloudflare Pages with live forex fetching, 3-tier cascading floor-safe rounding, Wise (+₱200 / +₱500 & custom tiers), PayPal (`PHP ÷ 60` + all 7 official fee tiers), and live official Wise & PayPal comparisons.

## Cloudflare Pages Deployment

1. Connect this GitHub repository (`Nicartjay/kara-china`) in **Cloudflare Dashboard → Workers & Pages → Create → Pages**.
2. Set the build configuration:
   - **Framework preset**: `Vite`
   - **Build command**: `npm run build`
   - **Build output directory**: `dist`
3. Deploy — Cloudflare Pages automatically deploys the edge-cached API functions in `functions/api/rates.ts` and `functions/api/wise-quote.ts` with zero API keys required.

## Local Development

```bash
npm install
npm run dev       # Vite dev server
npm test          # Vitest unit tests for rounding & fee calculations
npm run build     # TypeScript check + production bundle in dist/
npm run cf:dev    # Preview with local Cloudflare Pages Functions via Wrangler
```
