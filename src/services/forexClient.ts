import type { ForexRates, WiseOfficialQuote } from '../core/calculator';

const CACHE_KEY = 'kara_china_fx_rates_v1';

// Sensible offline seed rates in case browser has zero network access on first load
export const FALLBACK_RATES: ForexRates = {
  cnyToPhp: 8.08,
  phpToUsd: 1 / 58.2,
  cnyToUsd: 8.08 / 58.2,
  source: 'Cached Reference Rate',
  updatedAt: new Date().toISOString(),
  isManual: false,
};

export function loadCachedRates(): ForexRates | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ForexRates;
    if (
      typeof parsed.cnyToPhp === 'number' &&
      parsed.cnyToPhp > 0 &&
      typeof parsed.phpToUsd === 'number' &&
      parsed.phpToUsd > 0
    ) {
      return parsed;
    }
  } catch {
    // Ignore storage read failure
  }
  return null;
}

export function saveCachedRates(rates: ForexRates): void {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(rates));
  } catch {
    // Ignore storage write failure
  }
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 6000): Promise<T | null> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

/**
 * Fetches live CNY->PHP and PHP->USD exchange rates.
 * Priority:
 *  1. Cloudflare Pages Function (/api/rates) — edge cached, zero CORS issues
 *  2. Direct open.er-api.com (CORS enabled) — local Vite dev fallback
 *  3. Direct api.frankfurter.dev/v2 (CORS enabled) — secondary fallback
 *  4. jsDelivr currency-api CDN — tertiary fallback
 */
export async function fetchLiveForexRates(): Promise<ForexRates> {
  // 1. Edge Pages Function (active in Cloudflare Pages production & wrangler pages dev)
  if (import.meta.env.PROD) {
    const edge = await fetchJsonWithTimeout<{
      cnyToPhp?: number;
      phpToUsd?: number;
      cnyToUsd?: number;
      source?: string;
      updatedAt?: string;
    }>('/api/rates', 4500);

    if (edge?.cnyToPhp && edge?.phpToUsd) {
      const rates: ForexRates = {
        cnyToPhp: edge.cnyToPhp,
        phpToUsd: edge.phpToUsd,
        cnyToUsd: edge.cnyToUsd ?? edge.cnyToPhp * edge.phpToUsd,
        source: edge.source ?? 'Cloudflare Edge FX',
        updatedAt: edge.updatedAt ?? new Date().toISOString(),
        isManual: false,
      };
      saveCachedRates(rates);
      return rates;
    }
  }

  // 2. Direct Open ER-API
  const openEr = await fetchJsonWithTimeout<{
    result?: string;
    time_last_update_utc?: string;
    rates?: Record<string, number>;
  }>('https://open.er-api.com/v6/latest/CNY', 6000);

  if (openEr?.result === 'success' && openEr.rates?.PHP && openEr.rates?.USD) {
    const cnyToPhp = openEr.rates.PHP;
    const cnyToUsd = openEr.rates.USD;
    const rates: ForexRates = {
      cnyToPhp,
      phpToUsd: cnyToUsd / cnyToPhp,
      cnyToUsd,
      source: 'ExchangeRate-API (Live)',
      updatedAt: openEr.time_last_update_utc
        ? new Date(openEr.time_last_update_utc).toISOString()
        : new Date().toISOString(),
      isManual: false,
    };
    saveCachedRates(rates);
    return rates;
  }

  // 3. Direct Frankfurter v2
  const frankCny = await fetchJsonWithTimeout<Array<{ quote: string; rate: number }>>(
    'https://api.frankfurter.dev/v2/rates?base=CNY&quotes=PHP,USD',
    6000
  );
  if (Array.isArray(frankCny)) {
    const cnyToPhp = frankCny.find((r) => r.quote === 'PHP')?.rate;
    const cnyToUsd = frankCny.find((r) => r.quote === 'USD')?.rate;
    if (cnyToPhp && cnyToUsd) {
      const rates: ForexRates = {
        cnyToPhp,
        phpToUsd: cnyToUsd / cnyToPhp,
        cnyToUsd,
        source: 'Frankfurter FX (Live)',
        updatedAt: new Date().toISOString(),
        isManual: false,
      };
      saveCachedRates(rates);
      return rates;
    }
  }

  // 4. jsDelivr Currency API CDN
  const cdn = await fetchJsonWithTimeout<{
    date?: string;
    cny?: Record<string, number>;
  }>('https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/cny.json', 6000);

  if (cdn?.cny?.php && cdn?.cny?.usd) {
    const cnyToPhp = cdn.cny.php;
    const cnyToUsd = cdn.cny.usd;
    const rates: ForexRates = {
      cnyToPhp,
      phpToUsd: cnyToUsd / cnyToPhp,
      cnyToUsd,
      source: 'Open Currency CDN',
      updatedAt: cdn.date ? new Date(cdn.date).toISOString() : new Date().toISOString(),
      isManual: false,
    };
    saveCachedRates(rates);
    return rates;
  }

  return loadCachedRates() ?? FALLBACK_RATES;
}

/**
 * Queries the Cloudflare Pages Function /api/wise-quote for a live official Wise USD->PHP quote.
 * Active in production Cloudflare Pages & Wrangler; gracefully returns null in plain Vite dev.
 */
export async function fetchOfficialWiseQuote(
  targetPhp: number
): Promise<WiseOfficialQuote | null> {
  if (!import.meta.env.PROD) return null;
  if (!Number.isFinite(targetPhp) || targetPhp < 50) return null;
  const roundedPhp = Math.round(targetPhp * 100) / 100;
  const data = await fetchJsonWithTimeout<WiseOfficialQuote>(
    `/api/wise-quote?targetPhp=${encodeURIComponent(String(roundedPhp))}`,
    4500
  );
  if (data && data.available && data.sourceAmountUsd > 0) {
    return data;
  }
  return null;
}
