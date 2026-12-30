import type { CalculationOutput } from '../core/calculator';
import { PAYPAL_MARK_SVG, WISE_MARK_SVG } from './BrandLogos';
import { formatNumberWithCommas } from './DigitRoller';

function formatSignedUsd(diff: number): { text: string; cls: string } {
  if (Math.abs(diff) < 0.005) {
    return { text: '$0.00', cls: '' };
  }
  const sign = diff > 0 ? '+' : '-';
  return {
    text: `${sign}$${Math.abs(diff).toFixed(2)}`,
    cls: diff > 0 ? 'diff-positive' : 'diff-negative',
  };
}

/**
 * Renders the side-by-side Official Wise vs Official PayPal live conversion comparison ledger.
 */
export class ComparisonPanel {
  public readonly el: HTMLElement;
  private tbodyEl!: HTMLTableSectionElement;
  private noteEl!: HTMLSpanElement;

  constructor() {
    this.el = document.createElement('section');
    this.el.className = 'channel-section';
    this.el.id = 'official-comparison-section';
    this.el.innerHTML = `
      <div class="section-bar">
        <div class="section-title-wrap">
          <span class="section-kicker wise" aria-hidden="true"></span>
          <h2 class="section-heading">Official Conversion Comparison</h2>
        </div>
        <span class="section-rule-note" id="comparison-meta-note">Live Benchmark</span>
      </div>

      <div class="slip">
        <div class="comparison-table-wrap">
          <table class="ledger-table">
            <thead>
              <tr>
                <th>Channel / Conversion Method</th>
                <th class="num-col">Effective Rate (₱ / $1)</th>
                <th class="num-col">Provider Fee</th>
                <th class="num-col">Total USD (PHP Eq.)</th>
                <th class="num-col">Margin vs Official</th>
              </tr>
            </thead>
            <tbody id="comparison-tbody"></tbody>
          </table>
        </div>
      </div>
    `;

    this.tbodyEl = this.el.querySelector('#comparison-tbody')!;
    this.noteEl = this.el.querySelector('#comparison-meta-note')!;
  }

  public render(output: CalculationOutput): void {
    const cmp = output.comparison;
    const usdToPhp = cmp.midMarketUsdToPhp;

    this.noteEl.textContent = `Target ₱${formatNumberWithCommas(cmp.targetPhp)} · Mid-Market ₱${usdToPhp.toFixed(2)}/$`;

    if (output.inputCny <= 0) {
      this.tbodyEl.innerHTML = `
        <tr>
          <td colspan="5" style="text-align:center;color:var(--ink-muted);padding:1.5rem;">
            Enter a CNY amount to compare your Wise &amp; PayPal quotes against official provider rates.
          </td>
        </tr>
      `;
      return;
    }

    const rows: string[] = [
      `
      <tr>
        <td>
          <div class="provider-name">Mid-Market Live FX</div>
          <div class="provider-sub">Zero-fee interbank baseline</div>
        </td>
        <td class="num-col">₱${usdToPhp.toFixed(4)}</td>
        <td class="num-col">$0.00</td>
        <td class="num-col">
          <strong>$${cmp.midMarketCostUsd.toFixed(2)}</strong>
          <div class="table-php-sub">≈ ₱${formatNumberWithCommas(cmp.midMarketCostUsd * usdToPhp)}</div>
        </td>
        <td class="num-col" style="color:var(--ink-muted);">Baseline</td>
      </tr>
      `,
      `
      <tr>
        <td>
          <div class="provider-name">
            <span class="table-brand-icon">${WISE_MARK_SVG}</span>
            <span>Official Wise Transfer</span>
            <span class="live-tag">${cmp.wise.isLiveApi ? 'LIVE API' : 'MODEL'}</span>
          </div>
          <div class="provider-sub">${cmp.wise.sourceLabel} · ${cmp.wise.payInMethod} (${cmp.wise.estimatedDelivery})</div>
        </td>
        <td class="num-col">₱${cmp.wise.rateUsdToPhp.toFixed(4)}</td>
        <td class="num-col">$${cmp.wise.feeUsd.toFixed(2)}</td>
        <td class="num-col">
          <strong>$${cmp.wise.totalUsd.toFixed(2)}</strong>
          <div class="table-php-sub">≈ ₱${formatNumberWithCommas(cmp.wise.totalUsd * usdToPhp)}</div>
        </td>
        <td class="num-col" style="color:var(--ink-muted);">Wise Benchmark</td>
      </tr>
      `,
    ];

    for (const w of output.wiseOutputs) {
      const diff = formatSignedUsd(w.rounding.final - cmp.wise.totalUsd);
      rows.push(`
      <tr>
        <td>
          <div class="provider-name">Your Quote · Wise ${w.label} (+₱${w.markupPhp})</div>
          <div class="provider-sub">Raw $${w.rawUsd.toFixed(4)} → Rounded $${w.rounding.final.toFixed(2)}</div>
        </td>
        <td class="num-col">₱${w.effectivePhpPerUsd.toFixed(2)}</td>
        <td class="num-col">+₱${w.markupPhp}</td>
        <td class="num-col">
          <strong>$${w.rounding.final.toFixed(2)}</strong>
          <div class="table-php-sub">≈ ₱${formatNumberWithCommas(w.finalUsdInPhp)}</div>
        </td>
        <td class="num-col ${diff.cls}">${diff.text} vs Wise</td>
      </tr>
      `);
    }

    rows.push(`
      <tr>
        <td>
          <div class="provider-name">
            <span class="table-brand-icon">${PAYPAL_MARK_SVG}</span>
            <span>Official PayPal Conversion</span>
          </div>
          <div class="provider-sub">Mid-market minus ${cmp.paypal.spreadPercent.toFixed(1)}% FX spread + ${output.paypalActiveFee.percent}%${output.paypalActiveFee.fixedUsd > 0 ? ` + $${output.paypalActiveFee.fixedUsd.toFixed(2)}` : ''}</div>
        </td>
        <td class="num-col">₱${cmp.paypal.effectiveRateUsdToPhp.toFixed(4)}</td>
        <td class="num-col">$${cmp.paypal.feeUsd.toFixed(2)}</td>
        <td class="num-col">
          <strong>$${cmp.paypal.totalUsd.toFixed(2)}</strong>
          <div class="table-php-sub">≈ ₱${formatNumberWithCommas(cmp.paypal.totalUsd * usdToPhp)}</div>
        </td>
        <td class="num-col" style="color:var(--ink-muted);">PayPal Benchmark</td>
      </tr>
    `);

    for (const p of output.paypalOutputs) {
      const diff = formatSignedUsd(p.rounding.final - cmp.paypal.totalUsd);
      rows.push(`
      <tr>
        <td>
          <div class="provider-name">Your Quote · PayPal ${p.label} (+₱${p.markupPhp}, ÷${p.divisor})</div>
          <div class="provider-sub">Raw $${p.rawTotalUsd.toFixed(4)} → Rounded $${p.rounding.final.toFixed(2)}</div>
        </td>
        <td class="num-col">₱${p.effectivePhpPerUsd.toFixed(2)}</td>
        <td class="num-col">+₱${p.markupPhp} &amp; $${p.feeAmountUsd.toFixed(2)}</td>
        <td class="num-col">
          <strong>$${p.rounding.final.toFixed(2)}</strong>
          <div class="table-php-sub">≈ ₱${formatNumberWithCommas(p.finalUsdInPhp)}</div>
        </td>
        <td class="num-col ${diff.cls}">${diff.text} vs PayPal</td>
      </tr>
      `);
    }

    this.tbodyEl.innerHTML = rows.join('');
  }
}
