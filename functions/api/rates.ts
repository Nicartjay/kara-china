import type { PagesFunction } from '@cloudflare/workers-types';

interface RatesPayload {
  cnyToPhp: number;
  phpToUsd: number;
  cnyToUsd: number;
  source: string;
  updatedAt: string;
}

const JSON_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Access-Control-Allow-Origin': '*',
  'Cache-Control': 'public, max-age=180, s-maxage=300, stale-while-revalidate=600',
};

async function fetchFromFrankfurter(): Promise<RatesPayload | null> {
  const [cnyRes, phpRes] = await Promise.all([
    fetch('https://api.frankfurter.dev/v2/rates?base=CNY&quotes=PHP,USD', {
      headers: { Accept: 'application/json' },
    }),
    fetch('https://api.frankfurter.dev/v2/rates?base=PHP&quotes=USD', {
      headers: { Accept: 'application/json' },
    }),
  ]);

  if (!cnyRes.ok || !phpRes.ok) return null;

  const cnyData = (await cnyRes.json()) as Array<{ quote: string; rate: number; date?: string }>;
  const phpData = (await phpRes.json()) as Array<{ quote: string; rate: number; date?: string }>;

  if (!Array.isArray(cnyData) || !Array.isArray(phpData)) return null;

  const cnyToPhp = cnyData.find((r) => r.quote === 'PHP')?.rate;
  const cnyToUsd = cnyData.find((r) => r.quote === 'USD')?.rate;
  const phpToUsd = phpData.find((r) => r.quote === 'USD')?.rate;

  if (!cnyToPhp || !phpToUsd || !cnyToUsd) return null;

  return {
    cnyToPhp,
    phpToUsd,
    cnyToUsd,
    source: 'Frankfurter Central Bank FX',
    updatedAt: new Date().toISOString(),
  };
}

async function fetchFromOpenErApi(): Promise<RatesPayload | null> {
  const res = await fetch('https://open.er-api.com/v6/latest/CNY', {
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) return null;

  const data = (await res.json()) as {
    result?: string;
    time_last_update_utc?: string;
    rates?: Record<string, number>;
  };

  const cnyToPhp = data.rates?.PHP;
  const cnyToUsd = data.rates?.USD;
  if (data.result !== 'success' || !cnyToPhp || !cnyToUsd) return null;

  return {
    cnyToPhp,
    phpToUsd: cnyToUsd / cnyToPhp,
    cnyToUsd,
    source: 'ExchangeRate-API (Open)',
    updatedAt: data.time_last_update_utc
      ? new Date(data.time_last_update_utc).toISOString()
      : new Date().toISOString(),
  };
}

async function fetchFromCurrencyCdn(): Promise<RatesPayload | null> {
  const res = await fetch(
    'https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/cny.json',
    { headers: { Accept: 'application/json' } }
  );
  if (!res.ok) return null;

  const data = (await res.json()) as {
    date?: string;
    cny?: Record<string, number>;
  };

  const cnyToPhp = data.cny?.php;
  const cnyToUsd = data.cny?.usd;
  if (!cnyToPhp || !cnyToUsd) return null;

  return {
    cnyToPhp,
    phpToUsd: cnyToUsd / cnyToPhp,
    cnyToUsd,
    source: 'Open Currency CDN',
    updatedAt: data.date ? new Date(data.date).toISOString() : new Date().toISOString(),
  };
}

export const onRequestGet: PagesFunction = async () => {
  const providers = [fetchFromOpenErApi, fetchFromFrankfurter, fetchFromCurrencyCdn];

  for (const provider of providers) {
    try {
      const payload = await provider();
      if (payload && payload.cnyToPhp > 0 && payload.phpToUsd > 0) {
        return new Response(JSON.stringify(payload), {
          status: 200,
          headers: JSON_HEADERS,
        });
      }
    } catch {
      // Fall through to next provider
    }
  }

  return new Response(
    JSON.stringify({
      error: 'All upstream forex providers failed temporarily',
    }),
    {
      status: 503,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Access-Control-Allow-Origin': '*',
      },
    }
  );
};
