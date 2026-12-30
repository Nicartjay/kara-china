import { cascadeRound, type RoundingResult } from './rounding';

export interface PayPalFeePreset {
  id: string;
  label: string;
  shortLabel: string;
  percent: number; // e.g. 4.39 means 4.39%
  fixedUsd: number; // e.g. 0.49 means $0.49
}

/**
 * Official PayPal international/merchant fee schedule from user's reference screenshot.
 */
export const PAYPAL_FEE_PRESETS: readonly PayPalFeePreset[] = [
  {
    id: 'goods-services',
    label: 'Goods and Services, Donations',
    shortLabel: '4.39% + 49¢',
    percent: 4.39,
    fixedUsd: 0.49,
  },
  {
    id: 'invoicing-checkout',
    label: 'Invoicing, PayPal Checkout, Venmo',
    shortLabel: '4.99% + 49¢',
    percent: 4.99,
    fixedUsd: 0.49,
  },
  {
    id: 'cards',
    label: 'Credit and Debit Cards',
    shortLabel: '4.49% + 49¢',
    percent: 4.49,
    fixedUsd: 0.49,
  },
  {
    id: 'charity',
    label: 'Charity',
    shortLabel: '3.49% + 49¢',
    percent: 3.49,
    fixedUsd: 0.49,
  },
  {
    id: 'micropayments',
    label: 'Micropayments',
    shortLabel: '6.49% + 9¢',
    percent: 6.49,
    fixedUsd: 0.09,
  },
  {
    id: 'paypal-here',
    label: 'PayPal Here',
    shortLabel: '4.2%',
    percent: 4.2,
    fixedUsd: 0,
  },
  {
    id: 'paypal-here-keyed',
    label: 'PayPal Here - Keyed',
    shortLabel: '5% + 15¢',
    percent: 5.0,
    fixedUsd: 0.15,
  },
] as const;

export type PayPalFeeMode = 'gross_up' | 'direct_addon';

export interface ForexRates {
  cnyToPhp: number;
  phpToUsd: number;
  cnyToUsd: number;
  source: string;
  updatedAt: string;
  isManual: boolean;
}

export interface WiseOfficialQuote {
  available: boolean;
  isLiveApi: boolean;
  rateUsdToPhp: number;
  sourceAmountUsd: number;
  targetAmountPhp: number;
  feeUsd: number;
  feePercentage: number;
  payInMethod: string;
  estimatedDelivery: string;
  source: string;
}

export interface MarkupTierConfig {
  id: string;
  label: string;
  markupPhp: number;
  isDefault?: boolean;
}

/** @deprecated Alias kept for clarity */
export type WiseTierConfig = MarkupTierConfig;

export interface BatchItem {
  id: string;
  name: string;
  amountCny: number;
  qty: number;
}

export interface CalculatorSettings {
  surchargeEnabled: boolean;
  surchargeThresholdCny: number;
  surchargePercent: number;
  wiseTiers: MarkupTierConfig[];
  paypalTiers: MarkupTierConfig[];
  paypalDivisor: number;
  paypalPresetId: string;
  paypalCustomPercent: number;
  paypalCustomFixedUsd: number;
  paypalUseCustom: boolean;
  paypalFeeMode: PayPalFeeMode;
  officialPaypalSpreadPercent: number;
}

export const DEFAULT_SETTINGS: CalculatorSettings = {
  surchargeEnabled: true,
  surchargeThresholdCny: 200,
  surchargePercent: 3,
  wiseTiers: [
    { id: 'wise-300', label: 'Standard', markupPhp: 300, isDefault: true },
    { id: 'wise-500', label: 'Plus', markupPhp: 500, isDefault: true },
    { id: 'wise-1000', label: 'Priority', markupPhp: 1000, isDefault: true },
  ],
  paypalTiers: [
    { id: 'paypal-300', label: 'Standard', markupPhp: 300, isDefault: true },
    { id: 'paypal-500', label: 'Plus', markupPhp: 500, isDefault: true },
    { id: 'paypal-1000', label: 'Priority', markupPhp: 1000, isDefault: true },
  ],
  paypalDivisor: 60,
  paypalPresetId: 'goods-services',
  paypalCustomPercent: 4.39,
  paypalCustomFixedUsd: 0.49,
  paypalUseCustom: false,
  paypalFeeMode: 'gross_up',
  officialPaypalSpreadPercent: 4.0,
};

export interface WiseTierOutput {
  id: string;
  label: string;
  markupPhp: number;
  totalPhp: number;
  rawUsd: number;
  rounding: RoundingResult;
  finalUsdInPhp: number;
  effectivePhpPerUsd: number;
}

export interface PayPalTierOutput {
  id: string;
  label: string;
  markupPhp: number;
  totalPhp: number;
  divisor: number;
  baseUsd: number;
  feePercent: number;
  feeFixedUsd: number;
  feeLabel: string;
  feeMode: PayPalFeeMode;
  feeAmountUsd: number;
  rawTotalUsd: number;
  rounding: RoundingResult;
  finalUsdInPhp: number;
  finalUsdInPhpAtDivisor: number;
  effectivePhpPerUsd: number;
}

export interface OfficialComparison {
  targetPhp: number;
  midMarketUsdToPhp: number;
  midMarketCostUsd: number;
  wise: {
    sourceLabel: string;
    isLiveApi: boolean;
    rateUsdToPhp: number;
    feeUsd: number;
    totalUsd: number;
    payInMethod: string;
    estimatedDelivery: string;
  };
  paypal: {
    spreadPercent: number;
    effectiveRateUsdToPhp: number;
    convertedBaseUsd: number;
    feeUsd: number;
    totalUsd: number;
  };
}

export interface CalculationOutput {
  inputCny: number;
  surchargeApplied: boolean;
  surchargeCny: number;
  adjustedCny: number;
  rawPhp: number;
  roundedPhp: RoundingResult;
  baseLiveUsd: number;
  baseLiveUsdInPhp: number;
  wiseOutputs: WiseTierOutput[];
  paypalOutputs: PayPalTierOutput[];
  paypalActiveFee: {
    divisor: number;
    percent: number;
    fixedUsd: number;
    label: string;
    mode: PayPalFeeMode;
  };
  comparison: OfficialComparison;
}

export function getActivePayPalFee(settings: CalculatorSettings): {
  percent: number;
  fixedUsd: number;
  label: string;
} {
  if (settings.paypalUseCustom) {
    return {
      percent: Math.max(0, settings.paypalCustomPercent),
      fixedUsd: Math.max(0, settings.paypalCustomFixedUsd),
      label: `Custom (${settings.paypalCustomPercent}% + $${settings.paypalCustomFixedUsd.toFixed(2)})`,
    };
  }
  const found =
    PAYPAL_FEE_PRESETS.find((p) => p.id === settings.paypalPresetId) ??
    PAYPAL_FEE_PRESETS[0]!;
  return {
    percent: found.percent,
    fixedUsd: found.fixedUsd,
    label: `${found.shortLabel} · ${found.label}`,
  };
}

export function applyPayPalFee(
  baseUsd: number,
  percent: number,
  fixedUsd: number,
  mode: PayPalFeeMode
): { totalUsd: number; feeUsd: number } {
  if (baseUsd <= 0) {
    return { totalUsd: 0, feeUsd: 0 };
  }
  const rate = Math.min(0.95, Math.max(0, percent / 100));
  const fixed = Math.max(0, fixedUsd);

  if (mode === 'gross_up') {
    const totalUsd = (baseUsd + fixed) / (1 - rate);
    return { totalUsd, feeUsd: totalUsd - baseUsd };
  }

  const feeUsd = baseUsd * rate + fixed;
  return { totalUsd: baseUsd + feeUsd, feeUsd };
}

/**
 * Fallback estimate for Wise USD->PHP transfer fee when live Wise API is unreachable:
 * Wise uses mid-market rate + transparent low variable (~0.56%) + small fixed (~$0.95) fee.
 */
export function estimateWiseFallbackQuote(
  targetPhp: number,
  midMarketUsdToPhp: number
): WiseOfficialQuote {
  if (targetPhp <= 0 || midMarketUsdToPhp <= 0) {
    return {
      available: false,
      isLiveApi: false,
      rateUsdToPhp: midMarketUsdToPhp,
      sourceAmountUsd: 0,
      targetAmountPhp: 0,
      feeUsd: 0,
      feePercentage: 0,
      payInMethod: 'Bank transfer (ACH)',
      estimatedDelivery: 'Within minutes',
      source: 'Wise Mid-Market Model',
    };
  }
  const principalUsd = targetPhp / midMarketUsdToPhp;
  const variableFee = principalUsd * 0.0056;
  const fixedFee = 0.95;
  const feeUsd = Number((variableFee + fixedFee).toFixed(2));
  const sourceAmountUsd = principalUsd + feeUsd;
  return {
    available: true,
    isLiveApi: false,
    rateUsdToPhp: midMarketUsdToPhp,
    sourceAmountUsd,
    targetAmountPhp: targetPhp,
    feeUsd,
    feePercentage: Number(((feeUsd / sourceAmountUsd) * 100).toFixed(2)),
    payInMethod: 'Bank transfer (est.)',
    estimatedDelivery: 'Seconds to minutes',
    source: 'Wise Mid-Market Est.',
  };
}

export function calculateQuotes(
  amountCny: number,
  rates: ForexRates,
  settings: CalculatorSettings,
  officialWiseQuote?: WiseOfficialQuote | null
): CalculationOutput {
  const inputCny = Number.isFinite(amountCny) && amountCny > 0 ? amountCny : 0;

  // 1. CNY +3% surcharge when strictly > threshold (default 200 CNY)
  const surchargeApplied =
    settings.surchargeEnabled && inputCny > settings.surchargeThresholdCny;
  const surchargeCny = surchargeApplied
    ? inputCny * (settings.surchargePercent / 100)
    : 0;
  const adjustedCny = inputCny + surchargeCny;

  // 2. Live Forex base conversions
  const rawPhp = adjustedCny * rates.cnyToPhp;
  const roundedPhp = cascadeRound(rawPhp);
  const baseLiveUsd = rawPhp * rates.phpToUsd;
  const midMarketUsdToPhp = rates.phpToUsd > 0 ? 1 / rates.phpToUsd : 58;
  const baseLiveUsdInPhp = baseLiveUsd * midMarketUsdToPhp;

  // 3. Wise outputs (+300 PHP, +500 PHP, and any custom tiers)
  const wiseOutputs: WiseTierOutput[] = settings.wiseTiers.map((tier) => {
    const totalPhp = inputCny > 0 ? rawPhp + tier.markupPhp : 0;
    const rawUsd = totalPhp * rates.phpToUsd;
    const rounding = cascadeRound(rawUsd);
    return {
      id: tier.id,
      label: tier.label,
      markupPhp: tier.markupPhp,
      totalPhp,
      rawUsd,
      rounding,
      finalUsdInPhp: rounding.final * midMarketUsdToPhp,
      effectivePhpPerUsd: rounding.final > 0 ? rawPhp / rounding.final : 0,
    };
  });

  // 4. PayPal outputs (+300 PHP, +500 PHP, and any custom tiers; always PHP / 60 + official PayPal fee + cascading round)
  const divisor = settings.paypalDivisor > 0 ? settings.paypalDivisor : 60;
  const activeFee = getActivePayPalFee(settings);
  const paypalTiers =
    settings.paypalTiers && settings.paypalTiers.length > 0
      ? settings.paypalTiers
      : DEFAULT_SETTINGS.paypalTiers;

  const paypalOutputs: PayPalTierOutput[] = paypalTiers.map((tier) => {
    const totalPhp = inputCny > 0 ? rawPhp + tier.markupPhp : 0;
    const baseUsd = totalPhp / divisor;
    const { totalUsd: rawTotalUsd, feeUsd: feeAmountUsd } = applyPayPalFee(
      baseUsd,
      activeFee.percent,
      activeFee.fixedUsd,
      settings.paypalFeeMode
    );
    const rounding = cascadeRound(rawTotalUsd);
    return {
      id: tier.id,
      label: tier.label,
      markupPhp: tier.markupPhp,
      totalPhp,
      divisor,
      baseUsd,
      feePercent: activeFee.percent,
      feeFixedUsd: activeFee.fixedUsd,
      feeLabel: activeFee.label,
      feeMode: settings.paypalFeeMode,
      feeAmountUsd,
      rawTotalUsd,
      rounding,
      finalUsdInPhp: rounding.final * midMarketUsdToPhp,
      finalUsdInPhpAtDivisor: rounding.final * divisor,
      effectivePhpPerUsd: rounding.final > 0 ? rawPhp / rounding.final : 0,
    };
  });

  // 5. Official Wise vs Official PayPal conversion comparison (for the same rawPhp order)
  const midMarketCostUsd = rawPhp / midMarketUsdToPhp;

  const wiseQuote =
    officialWiseQuote &&
    officialWiseQuote.available &&
    Math.abs(officialWiseQuote.targetAmountPhp - rawPhp) < Math.max(2, rawPhp * 0.01)
      ? officialWiseQuote
      : estimateWiseFallbackQuote(rawPhp, midMarketUsdToPhp);

  // PayPal official conversion applies a spread (default 4.0%) reducing USD->PHP received rate
  const spreadRatio = Math.max(0, Math.min(0.25, settings.officialPaypalSpreadPercent / 100));
  const officialPaypalRate = midMarketUsdToPhp * (1 - spreadRatio);
  const officialPaypalBaseUsd =
    rawPhp > 0 && officialPaypalRate > 0 ? rawPhp / officialPaypalRate : 0;
  const officialPaypalWithFee = applyPayPalFee(
    officialPaypalBaseUsd,
    activeFee.percent,
    activeFee.fixedUsd,
    settings.paypalFeeMode
  );

  const comparison: OfficialComparison = {
    targetPhp: rawPhp,
    midMarketUsdToPhp,
    midMarketCostUsd,
    wise: {
      sourceLabel: wiseQuote.source,
      isLiveApi: wiseQuote.isLiveApi,
      rateUsdToPhp: wiseQuote.rateUsdToPhp,
      feeUsd: wiseQuote.feeUsd,
      totalUsd: wiseQuote.sourceAmountUsd,
      payInMethod: wiseQuote.payInMethod,
      estimatedDelivery: wiseQuote.estimatedDelivery,
    },
    paypal: {
      spreadPercent: settings.officialPaypalSpreadPercent,
      effectiveRateUsdToPhp: officialPaypalRate,
      convertedBaseUsd: officialPaypalBaseUsd,
      feeUsd: officialPaypalWithFee.feeUsd,
      totalUsd: officialPaypalWithFee.totalUsd,
    },
  };

  return {
    inputCny,
    surchargeApplied,
    surchargeCny,
    adjustedCny,
    rawPhp,
    roundedPhp,
    baseLiveUsd,
    baseLiveUsdInPhp,
    wiseOutputs,
    paypalOutputs,
    paypalActiveFee: {
      divisor,
      percent: activeFee.percent,
      fixedUsd: activeFee.fixedUsd,
      label: activeFee.label,
      mode: settings.paypalFeeMode,
    },
    comparison,
  };
}

export function sumBatchCny(items: BatchItem[]): number {
  return items.reduce((acc, item) => {
    const cny = Number.isFinite(item.amountCny) && item.amountCny > 0 ? item.amountCny : 0;
    const qty = Number.isFinite(item.qty) && item.qty > 0 ? item.qty : 0;
    return acc + cny * qty;
  }, 0);
}

export function formatClientQuoteText(
  output: CalculationOutput,
  rates: ForexRates,
  batchItems?: BatchItem[]
): string {
  const fmtPhp = (v: number) =>
    v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const lines: string[] = [];
  lines.push('KARA CHINA — ORDER QUOTE');
  lines.push('────────────────────────');

  if (batchItems && batchItems.length > 0) {
    for (const item of batchItems) {
      if (item.amountCny > 0 && item.qty > 0) {
        const sub = item.amountCny * item.qty;
        lines.push(`• ${item.name || 'Item'} (${item.qty} × ¥${item.amountCny.toFixed(2)}) = ¥${sub.toFixed(2)}`);
      }
    }
    lines.push('');
  }

  lines.push(`Item Total: ¥${output.inputCny.toFixed(2)} CNY`);
  if (output.surchargeApplied) {
    lines.push(`+3% Surcharge (>¥200): ¥${output.adjustedCny.toFixed(2)} CNY`);
  }
  lines.push(`PHP Equivalent: ₱${fmtPhp(output.rawPhp)}`);
  lines.push('');
  lines.push('WISE PAYMENT OPTIONS (USD):');
  for (const w of output.wiseOutputs) {
    lines.push(`• Wise ${w.label} (+₱${w.markupPhp}): $${w.rounding.final.toFixed(2)} USD (≈ ₱${fmtPhp(w.finalUsdInPhp)})`);
  }

  lines.push('');
  lines.push(`PAYPAL PAYMENT OPTIONS (÷${output.paypalActiveFee.divisor} + fee):`);
  for (const p of output.paypalOutputs) {
    lines.push(`• PayPal ${p.label} (+₱${p.markupPhp}): $${p.rounding.final.toFixed(2)} USD (≈ ₱${fmtPhp(p.finalUsdInPhp)})`);
  }

  lines.push('');
  lines.push(`Live FX: 1 CNY = ₱${rates.cnyToPhp.toFixed(4)} · 1 USD = ₱${(1 / rates.phpToUsd).toFixed(2)}`);

  return lines.join('\n');
}
