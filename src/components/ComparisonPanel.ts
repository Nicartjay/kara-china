import type { CalculationOutput } from '../core/calculator';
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
          <h2 class="section-heading">Official Wise &amp; PayPal Comparison</h2>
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
                <th class="num-col">Total USD</th>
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
    const wise200 = output.wiseOutputs[0];
    const wise500 = output.wiseOutputs[1];

    this.noteEl.textContent = `Target ₱${formatNumberWithCommas(cmp.targetPhp)} · Mid-Market ₱${cmp.midMarketUsdToPhp.toFixed(2)}/$`;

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

    const diffW200 = formatSignedUsd(cmp.wise.diffVsWise200Usd);
    const diffW500 = formatSignedUsd(cmp.wise.diffVsWise500Usd);
    const diffPp = formatSignedUsd(cmp.paypal.diffVsCustomPaypalUsd);

    const rows: string[] = [
      `
      <tr>
        <td>
          <div class="provider-name">Mid-Market Live FX</div>
          <div class="provider-sub">Zero-fee interbank baseline</div>
        </td>
        <td class="num-col">₱${cmp.midMarketUsdToPhp.toFixed(4)}</td>
        <td class="num-col">$0.00</td>
        <td class="num-col"><strong>$${cmp.midMarketCostUsd.toFixed(2)}</strong></td>
        <td class="num-col" style="color:var(--ink-muted);">Baseline</td>
      </tr>
      `,
      `
      <tr>
        <td>
          <div class="provider-name">
            Official Wise Transfer
            <span class="live-tag">${cmp.wise.isLiveApi ? 'LIVE API' : 'MODEL'}</span>
          </div>
          <div class="provider-sub">${cmp.wise.sourceLabel} · ${cmp.wise.payInMethod} (${cmp.wise.estimatedDelivery})</div>
        </td>
        <td class="num-col">₱${cmp.wise.rateUsdToPhp.toFixed(4)}</td>
        <td class="num-col">$${cmp.wise.feeUsd.toFixed(2)}</td>
        <td class="num-col"><strong>$${cmp.wise.totalUsd.toFixed(2)}</strong></td>
        <td class="num-col" style="color:var(--ink-muted);">Wise Benchmark</td>
      </tr>
      `,
    ];

    if (wise200) {
      rows.push(`
      <tr>
        <td>
          <div class="provider-name">Your Quote · ${wise200.label} (+₱${wise200.markupPhp})</div>
          <div class="provider-sub">Raw $${wise200.rawUsd.toFixed(4)} → Rounded $${wise200.rounding.final.toFixed(2)}</div>
        </td>
        <td class="num-col">₱${wise200.effectivePhpPerUsd.toFixed(2)}</td>
        <td class="num-col">+₱${wise200.markupPhp}</td>
        <td class="num-col"><strong>$${wise200.rounding.final.toFixed(2)}</strong></td>
        <td class="num-col ${diffW200.cls}">${diffW200.text} vs Wise</td>
      </tr>
      `);
    }

    if (wise500) {
      rows.push(`
      <tr>
        <td>
          <div class="provider-name">Your Quote · ${wise500.label} (+₱${wise500.markupPhp})</div>
          <div class="provider-sub">Raw $${wise500.rawUsd.toFixed(4)} → Rounded $${wise500.rounding.final.toFixed(2)}</div>
        </td>
        <td class="num-col">₱${wise500.effectivePhpPerUsd.toFixed(2)}</td>
        <td class="num-col">+₱${wise500.markupPhp}</td>
        <td class="num-col"><strong>$${wise500.rounding.final.toFixed(2)}</strong></td>
        <td class="num-col ${diffW500.cls}">${diffW500.text} vs Wise</td>
      </tr>
      `);
    }

    rows.push(`
      <tr>
        <td>
          <div class="provider-name">Official PayPal Conversion</div>
          <div class="provider-sub">Mid-market minus ${cmp.paypal.spreadPercent.toFixed(1)}% FX spread + ${output.paypal.feePercent}% + $${output.paypal.feeFixedUsd.toFixed(2)}</div>
        </td>
        <td class="num-col">₱${cmp.paypal.effectiveRateUsdToPhp.toFixed(4)}</td>
        <td class="num-col">$${cmp.paypal.feeUsd.toFixed(2)}</td>
        <td class="num-col"><strong>$${cmp.paypal.totalUsd.toFixed(2)}</strong></td>
        <td class="num-col" style="color:var(--ink-muted);">PayPal Benchmark</td>
      </tr>
      <tr>
        <td>
          <div class="provider-name">Your Quote · PayPal (÷ ${output.paypal.divisor} + Fee)</div>
          <div class="provider-sub">Raw $${output.paypal.rawTotalUsd.toFixed(4)} → Rounded $${output.paypal.rounding.final.toFixed(2)}</div>
        </td>
        <td class="num-col">₱${output.paypal.effectivePhpPerUsd.toFixed(2)}</td>
        <td class="num-col">$${output.paypal.feeAmountUsd.toFixed(2)}</td>
        <td class="num-col"><strong>$${output.paypal.rounding.final.toFixed(2)}</strong></td>
        <td class="num-col ${diffPp.cls}">${diffPp.text} vs PayPal</td>
      </tr>
    `);

    this.tbodyEl.innerHTML = rows.join('');
  }
}
