import { describe, expect, it } from 'vitest';
import { cascadeRound } from './rounding';
import {
  calculateQuotes,
  DEFAULT_SETTINGS,
  PAYPAL_FEE_PRESETS,
  sumBatchCny,
  type ForexRates,
} from './calculator';

const SAMPLE_RATES: ForexRates = {
  cnyToPhp: 8.1,
  phpToUsd: 1 / 58,
  cnyToUsd: 8.1 / 58,
  source: 'Test Fixture',
  updatedAt: '2026-12-30T00:00:00Z',
  isManual: true,
};

describe('cascadeRound — 3-tier floor-safe cascading rounding', () => {
  it('handles tens (< 100): 16.46 -> 16.50 -> 17', () => {
    const res = cascadeRound(16.46);
    expect(res.tier).toBe('tens');
    expect(res.final).toBe(17);
    expect(res.steps[0]?.code).toBe('0.0X');
    expect(res.steps[0]?.after).toBe('16.50');
    expect(res.steps[1]?.code).toBe('0.X0');
    expect(res.steps[1]?.after).toBe('17.00');
  });

  it('handles tens (< 100) floor-safe when < 5: 16.44 -> 16', () => {
    const res = cascadeRound(16.44);
    expect(res.tier).toBe('tens');
    expect(res.final).toBe(16);
    expect(res.steps[0]?.after).toBe('16.40');
    expect(res.steps[1]?.after).toBe('16.00');
  });

  it('promotes 99.46 cleanly across boundary to 100', () => {
    const res = cascadeRound(99.46);
    expect(res.final).toBe(100);
  });

  it('handles hundreds (100-999): 145.45 -> 145.50 -> 146.00 -> 150', () => {
    const res = cascadeRound(145.45);
    expect(res.tier).toBe('hundreds');
    expect(res.final).toBe(150);
    expect(res.steps.map((s) => s.after)).toEqual(['145.50', '146.00', '150.00']);
  });

  it('cascades 144.45 through all three digits to 150', () => {
    const res = cascadeRound(144.45);
    expect(res.final).toBe(150);
    expect(res.steps.map((s) => s.after)).toEqual(['144.50', '145.00', '150.00']);
  });

  it('holds hundreds floor-safe when ones digit < 5: 144.44 -> 144 (does not drop to 140)', () => {
    const res = cascadeRound(144.44);
    expect(res.tier).toBe('hundreds');
    expect(res.final).toBe(144);
    expect(res.steps[2]?.action).toBe('floor_hold');
  });

  it('handles thousands (>= 1000) always rounding up: 1238 -> 1300', () => {
    const res = cascadeRound(1238);
    expect(res.tier).toBe('thousands');
    expect(res.final).toBe(1300);
    expect(res.steps.at(-1)?.action).toBe('always_ceil');
  });

  it('keeps exact hundred in thousands unchanged: 1200 -> 1200, while 1200.01 -> 1300', () => {
    expect(cascadeRound(1200).final).toBe(1200);
    expect(cascadeRound(1200.01).final).toBe(1300);
    expect(cascadeRound(1201).final).toBe(1300);
  });

  it('includes transparent sub-cent normalization step when raw FX has >2 decimals', () => {
    const res = cascadeRound(145.4518);
    expect(res.steps[0]?.place).toBe('normalize');
    expect(res.steps[0]?.after).toBe('145.45');
    expect(res.final).toBe(150);
  });

  it('handles zero and invalid inputs safely', () => {
    expect(cascadeRound(0).final).toBe(0);
    expect(cascadeRound(-5).final).toBe(0);
    expect(cascadeRound(Number.NaN).final).toBe(0);
  });
});

describe('calculateQuotes — CNY surcharge, Wise +300/+500, PayPal +300/+500 & PHP subtext', () => {
  it('does NOT apply +3% surcharge at exactly 200 CNY, and applies +3% above 200 CNY', () => {
    const at200 = calculateQuotes(200, SAMPLE_RATES, DEFAULT_SETTINGS);
    expect(at200.surchargeApplied).toBe(false);
    expect(at200.adjustedCny).toBe(200);

    const at201 = calculateQuotes(201, SAMPLE_RATES, DEFAULT_SETTINGS);
    expect(at201.surchargeApplied).toBe(true);
    expect(at201.adjustedCny).toBeCloseTo(207.03, 5);
  });

  it('produces Wise +300, +500, and +1000 PHP outputs with rounded USD and PHP subtext', () => {
    const out = calculateQuotes(300, SAMPLE_RATES, DEFAULT_SETTINGS);
    // 300 * 1.03 = 309 CNY -> * 8.1 = 2502.9 PHP
    expect(out.rawPhp).toBeCloseTo(2502.9, 4);
    expect(out.wiseOutputs).toHaveLength(3);

    const w300 = out.wiseOutputs[0]!;
    const w500 = out.wiseOutputs[1]!;
    const w1000 = out.wiseOutputs[2]!;

    expect(w300.markupPhp).toBe(300);
    expect(w300.totalPhp).toBeCloseTo(2802.9, 4);
    expect(w300.rawUsd).toBeCloseTo(2802.9 / 58, 4); // 48.3258 -> 48
    expect(w300.rounding.final).toBe(48);
    expect(w300.finalUsdInPhp).toBeCloseTo(48 * 58, 4);

    expect(w500.markupPhp).toBe(500);
    expect(w500.totalPhp).toBeCloseTo(3002.9, 4);
    expect(w500.rawUsd).toBeCloseTo(3002.9 / 58, 4); // 51.7741 -> 52
    expect(w500.rounding.final).toBe(52);
    expect(w500.finalUsdInPhp).toBeCloseTo(52 * 58, 4);

    expect(w1000.markupPhp).toBe(1000);
    expect(w1000.totalPhp).toBeCloseTo(3502.9, 4);
    expect(w1000.rawUsd).toBeCloseTo(3502.9 / 58, 4); // 60.3948 -> 60
    expect(w1000.rounding.final).toBe(60);
    expect(w1000.finalUsdInPhp).toBeCloseTo(60 * 58, 4);
  });

  it('produces PayPal +300, +500, and +1000 PHP outputs using PHP / 60 + official fee + PHP subtext', () => {
    const out = calculateQuotes(300, SAMPLE_RATES, DEFAULT_SETTINGS);
    expect(out.paypalOutputs).toHaveLength(3);

    const p300 = out.paypalOutputs[0]!;
    const p500 = out.paypalOutputs[1]!;
    const p1000 = out.paypalOutputs[2]!;

    expect(p300.markupPhp).toBe(300);
    expect(p300.totalPhp).toBeCloseTo(2802.9, 4);
    expect(p300.baseUsd).toBeCloseTo(2802.9 / 60, 5);
    const expectedRaw300 = (2802.9 / 60 + 0.49) / (1 - 0.0439);
    expect(p300.rawTotalUsd).toBeCloseTo(expectedRaw300, 5);
    expect(p300.rounding.final).toBe(cascadeRound(expectedRaw300).final);
    expect(p300.finalUsdInPhp).toBeCloseTo(p300.rounding.final * 58, 4);

    expect(p500.markupPhp).toBe(500);
    expect(p500.totalPhp).toBeCloseTo(3002.9, 4);
    expect(p500.baseUsd).toBeCloseTo(3002.9 / 60, 5);
    const expectedRaw500 = (3002.9 / 60 + 0.49) / (1 - 0.0439);
    expect(p500.rawTotalUsd).toBeCloseTo(expectedRaw500, 5);
    expect(p500.rounding.final).toBe(cascadeRound(expectedRaw500).final);

    expect(p1000.markupPhp).toBe(1000);
    expect(p1000.totalPhp).toBeCloseTo(3502.9, 4);
    expect(p1000.baseUsd).toBeCloseTo(3502.9 / 60, 5);
    const expectedRaw1000 = (3502.9 / 60 + 0.49) / (1 - 0.0439);
    expect(p1000.rawTotalUsd).toBeCloseTo(expectedRaw1000, 5);
    expect(p1000.rounding.final).toBe(cascadeRound(expectedRaw1000).final);
  });

  it('supports all 7 PayPal fee tiers from reference screenshot and Direct Add-on mode', () => {
    expect(PAYPAL_FEE_PRESETS).toHaveLength(7);

    for (const preset of PAYPAL_FEE_PRESETS) {
      const out = calculateQuotes(500, SAMPLE_RATES, {
        ...DEFAULT_SETTINGS,
        paypalPresetId: preset.id,
        paypalFeeMode: 'direct_addon',
      });
      const p300 = out.paypalOutputs[0]!;
      const base = (out.rawPhp + 300) / 60;
      const expected = base + base * (preset.percent / 100) + preset.fixedUsd;
      expect(p300.rawTotalUsd).toBeCloseTo(expected, 5);
    }
  });

  it('computes official Wise and official PayPal spread comparisons', () => {
    const out = calculateQuotes(500, SAMPLE_RATES, DEFAULT_SETTINGS);
    expect(out.comparison.midMarketUsdToPhp).toBeCloseTo(58, 4);
    expect(out.comparison.wise.totalUsd).toBeGreaterThan(out.comparison.midMarketCostUsd);
    // PayPal 4% spread makes effective rate 58 * 0.96 = 55.68
    expect(out.comparison.paypal.effectiveRateUsdToPhp).toBeCloseTo(55.68, 4);
    expect(out.comparison.paypal.totalUsd).toBeGreaterThan(out.comparison.wise.totalUsd);
  });

  it('aggregates batch items accurately', () => {
    const total = sumBatchCny([
      { id: '1', name: 'Jacket', amountCny: 180, qty: 2 },
      { id: '2', name: 'Cap', amountCny: 45.5, qty: 1 },
    ]);
    expect(total).toBeCloseTo(405.5, 4);
  });
});
