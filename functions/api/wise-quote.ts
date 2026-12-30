import type { PagesFunction } from '@cloudflare/workers-types';

interface WisePaymentOption {
  disabled?: boolean;
  payIn?: string;
  formattedEstimatedDelivery?: string;
  sourceAmount?: number;
  targetAmount?: number;
  feePercentage?: number;
  fee?: {
    total?: number;
  };
}

interface WiseApiResponse {
  rate?: number;
  paymentOptions?: WisePaymentOption[];
}

const JSON_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Access-Control-Allow-Origin': '*',
  'Cache-Control': 'public, max-age=60, s-maxage=120, stale-while-revalidate=300',
};

const PAYIN_LABELS: Record<string, string> = {
  BANK_TRANSFER: 'Bank transfer',
  DIRECT_DEBIT: 'ACH bank debit',
  DEBIT: 'Debit card',
  BALANCE: 'Wise balance',
  WIRE: 'Wire transfer',
  CARD: 'Card',
};

export const onRequestGet: PagesFunction = async (context) => {
  const url = new URL(context.request.url);
  const targetPhpRaw = Number(url.searchParams.get('targetPhp'));

  if (!Number.isFinite(targetPhpRaw) || targetPhpRaw <= 0) {
    return new Response(
      JSON.stringify({ available: false, error: 'Invalid targetPhp parameter' }),
      { status: 400, headers: JSON_HEADERS }
    );
  }

  const targetPhp = Math.round(targetPhpRaw * 100) / 100;

  try {
    const wiseRes = await fetch('https://api.wise.com/v3/quotes', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        sourceCurrency: 'USD',
        targetCurrency: 'PHP',
        sourceAmount: null,
        targetAmount: targetPhp,
      }),
    });

    if (!wiseRes.ok) {
      return new Response(
        JSON.stringify({
          available: false,
          isLiveApi: false,
          status: wiseRes.status,
        }),
        { status: 200, headers: JSON_HEADERS }
      );
    }

    const data = (await wiseRes.json()) as WiseApiResponse;
    const enabledOptions = (data.paymentOptions ?? []).filter(
      (opt) => !opt.disabled && typeof opt.sourceAmount === 'number' && opt.sourceAmount > 0
    );

    // Prefer lowest-cost standard bank / ACH / balance option
    const preferredOrder = ['DIRECT_DEBIT', 'BANK_TRANSFER', 'BALANCE', 'DEBIT'];
    enabledOptions.sort((a, b) => {
      const idxA = preferredOrder.indexOf(a.payIn ?? '');
      const idxB = preferredOrder.indexOf(b.payIn ?? '');
      if (idxA !== -1 && idxB !== -1) return idxA - idxB;
      if (idxA !== -1) return -1;
      if (idxB !== -1) return 1;
      return (a.sourceAmount ?? Infinity) - (b.sourceAmount ?? Infinity);
    });

    const best = enabledOptions[0];
    if (!best || !data.rate) {
      return new Response(
        JSON.stringify({ available: false, isLiveApi: false }),
        { status: 200, headers: JSON_HEADERS }
      );
    }

    return new Response(
      JSON.stringify({
        available: true,
        isLiveApi: true,
        rateUsdToPhp: data.rate,
        sourceAmountUsd: best.sourceAmount ?? 0,
        targetAmountPhp: best.targetAmount ?? targetPhp,
        feeUsd: best.fee?.total ?? 0,
        feePercentage: Number(((best.feePercentage ?? 0) * 100).toFixed(2)),
        payInMethod: PAYIN_LABELS[best.payIn ?? ''] ?? best.payIn ?? 'Bank transfer',
        estimatedDelivery: best.formattedEstimatedDelivery ?? 'Within minutes',
        source: 'Wise Official API (Live)',
      }),
      { status: 200, headers: JSON_HEADERS }
    );
  } catch {
    return new Response(
      JSON.stringify({ available: false, isLiveApi: false }),
      { status: 200, headers: JSON_HEADERS }
    );
  }
};
