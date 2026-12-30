import {
  DEFAULT_SETTINGS,
  type CalculatorSettings,
  type ForexRates,
  type MarkupTierConfig,
} from '../core/calculator';

export interface VariationsDrawerCallbacks {
  onSettingsChange: (next: CalculatorSettings) => void;
  onManualRatesApply: (cnyToPhp: number, usdToPhp: number) => void;
  onResumeLiveRates: () => void;
}

/**
 * Slide-over Variations & Calibration Drawer for customizing:
 *  - CNY +3% surcharge threshold and rate
 *  - Wise PHP markup tiers (+300 / +500 + custom variations)
 *  - PayPal PHP markup tiers (+300 / +500 + custom variations)
 *  - PayPal divisor (locked at 60 default), official FX spread %, custom PayPal fee
 *  - Manual FX rate lock / override
 */
export class VariationsDrawer {
  public readonly backdropEl: HTMLDivElement;
  public readonly panelEl: HTMLElement;
  private bodyEl!: HTMLDivElement;
  private settings: CalculatorSettings;
  private rates: ForexRates;
  private isOpen = false;

  constructor(
    initialSettings: CalculatorSettings,
    initialRates: ForexRates,
    private callbacks: VariationsDrawerCallbacks
  ) {
    this.settings = structuredClone(initialSettings);
    this.rates = { ...initialRates };

    this.backdropEl = document.createElement('div');
    this.backdropEl.className = 'drawer-backdrop';
    this.backdropEl.addEventListener('click', () => this.close());

    this.panelEl = document.createElement('aside');
    this.panelEl.className = 'drawer-panel';
    this.panelEl.setAttribute('aria-label', 'Calculation Variations and Calibration');
    this.panelEl.innerHTML = `
      <div class="drawer-head">
        <h2 class="drawer-title">Variations &amp; Calibration</h2>
        <button type="button" class="tool-btn" id="drawer-close-btn">Close</button>
      </div>
      <div class="drawer-body" id="drawer-body"></div>
    `;

    this.bodyEl = this.panelEl.querySelector('#drawer-body')!;
    this.panelEl.querySelector('#drawer-close-btn')!.addEventListener('click', () => this.close());

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.isOpen) this.close();
    });

    this.render();
  }

  public open(): void {
    this.isOpen = true;
    this.backdropEl.classList.add('is-open');
    this.panelEl.classList.add('is-open');
    this.render();
  }

  public close(): void {
    this.isOpen = false;
    this.backdropEl.classList.remove('is-open');
    this.panelEl.classList.remove('is-open');
  }

  public sync(settings: CalculatorSettings, rates: ForexRates): void {
    this.settings = structuredClone(settings);
    this.rates = { ...rates };
    if (this.isOpen) this.render();
  }

  private emitSettings(): void {
    this.callbacks.onSettingsChange(structuredClone(this.settings));
  }

  private bindTierEditor(
    container: HTMLElement,
    tiers: MarkupTierConfig[],
    prefix: string
  ): void {
    tiers.forEach((tier, idx) => {
      const row = document.createElement('div');
      row.className = 'custom-tier-item';
      row.innerHTML = `
        <input type="text" class="field-input" value="${tier.label}" aria-label="${prefix} tier name" />
        <input type="number" class="field-input mono" step="10" min="0" value="${tier.markupPhp}" aria-label="${prefix} markup PHP" />
        <button type="button" class="icon-remove-btn" title="Remove tier" ${tiers.length <= 1 ? 'disabled' : ''}>×</button>
      `;
      const [nameInput, phpInput, rmBtn] = row.children as unknown as [
        HTMLInputElement,
        HTMLInputElement,
        HTMLButtonElement,
      ];
      nameInput.addEventListener('input', () => {
        tiers[idx]!.label = nameInput.value || `+₱${tier.markupPhp}`;
        this.emitSettings();
      });
      phpInput.addEventListener('input', () => {
        const val = Number(phpInput.value);
        if (Number.isFinite(val) && val >= 0) {
          tiers[idx]!.markupPhp = val;
          this.emitSettings();
        }
      });
      rmBtn.addEventListener('click', () => {
        if (tiers.length <= 1) return;
        tiers.splice(idx, 1);
        this.emitSettings();
        this.render();
      });
      container.appendChild(row);
    });
  }

  private render(): void {
    const usdToPhp = this.rates.phpToUsd > 0 ? 1 / this.rates.phpToUsd : 58;

    this.bodyEl.innerHTML = `
      <div class="settings-group">
        <span class="micro-label">CNY Threshold Surcharge</span>
        <label class="settings-row">
          <span>Enable automatic surcharge above threshold</span>
          <input type="checkbox" id="cfg-surcharge-enabled" ${this.settings.surchargeEnabled ? 'checked' : ''} />
        </label>
        <div class="settings-grid-2">
          <label class="field-label">
            Trigger Above (CNY)
            <input type="number" id="cfg-threshold" class="field-input mono" step="1" min="0" value="${this.settings.surchargeThresholdCny}" />
          </label>
          <label class="field-label">
            Surcharge (%)
            <input type="number" id="cfg-surcharge-pct" class="field-input mono" step="0.1" min="0" value="${this.settings.surchargePercent}" />
          </label>
        </div>
      </div>

      <div class="settings-group">
        <div class="settings-row">
          <span class="micro-label">Wise PHP Markup Tiers</span>
          <button type="button" class="link-btn" id="cfg-add-wise-tier">+ Add Variation</button>
        </div>
        <div class="custom-tier-list" id="cfg-wise-tier-list"></div>
      </div>

      <div class="settings-group">
        <div class="settings-row">
          <span class="micro-label">PayPal PHP Markup Tiers</span>
          <button type="button" class="link-btn" id="cfg-add-paypal-tier">+ Add Variation</button>
        </div>
        <div class="custom-tier-list" id="cfg-paypal-tier-list"></div>
      </div>

      <div class="settings-group">
        <span class="micro-label">PayPal Calibration</span>
        <div class="settings-grid-2">
          <label class="field-label">
            PHP → USD Divisor (default 60)
            <input type="number" id="cfg-pp-divisor" class="field-input mono" step="0.5" min="1" value="${this.settings.paypalDivisor}" />
          </label>
          <label class="field-label">
            Official PayPal FX Spread (%)
            <input type="number" id="cfg-pp-spread" class="field-input mono" step="0.1" min="0" max="20" value="${this.settings.officialPaypalSpreadPercent}" />
          </label>
        </div>

        <label class="settings-row" style="margin-top:0.35rem;">
          <span>Use Custom PayPal Fee Override</span>
          <input type="checkbox" id="cfg-pp-custom" ${this.settings.paypalUseCustom ? 'checked' : ''} />
        </label>
        <div class="settings-grid-2">
          <label class="field-label">
            Custom Fee (%)
            <input type="number" id="cfg-pp-custom-pct" class="field-input mono" step="0.01" min="0" value="${this.settings.paypalCustomPercent}" />
          </label>
          <label class="field-label">
            Custom Fixed ($)
            <input type="number" id="cfg-pp-custom-fixed" class="field-input mono" step="0.01" min="0" value="${this.settings.paypalCustomFixedUsd}" />
          </label>
        </div>
      </div>

      <div class="settings-group">
        <div class="settings-row">
          <span class="micro-label">Live Forex Override</span>
          <span class="mono" style="font-size:0.72rem;color:var(--ink-muted);">${this.rates.isManual ? 'LOCKED MANUAL' : this.rates.source}</span>
        </div>
        <div class="settings-grid-2">
          <label class="field-label">
            1 CNY = ? PHP
            <input type="number" id="cfg-rate-cny-php" class="field-input mono" step="0.0001" min="0.01" value="${this.rates.cnyToPhp.toFixed(4)}" />
          </label>
          <label class="field-label">
            1 USD = ? PHP
            <input type="number" id="cfg-rate-usd-php" class="field-input mono" step="0.01" min="1" value="${usdToPhp.toFixed(2)}" />
          </label>
        </div>
        <div style="display:flex;gap:0.5rem;margin-top:0.25rem;">
          <button type="button" class="tool-btn is-primary" id="cfg-apply-rates" style="flex:1;justify-content:center;">Pin Manual Rates</button>
          <button type="button" class="tool-btn" id="cfg-resume-live">Resume Live FX</button>
        </div>
      </div>

      <div style="display:flex;justify-content:space-between;align-items:center;padding-top:0.25rem;">
        <button type="button" class="link-btn" id="cfg-reset-defaults">Reset All Defaults</button>
        <span class="mono" style="font-size:0.7rem;color:var(--ink-muted);">Saved locally</span>
      </div>
    `;

    // Bind surcharge inputs
    this.bodyEl.querySelector('#cfg-surcharge-enabled')!.addEventListener('change', (e) => {
      this.settings.surchargeEnabled = (e.target as HTMLInputElement).checked;
      this.emitSettings();
    });
    this.bodyEl.querySelector('#cfg-threshold')!.addEventListener('input', (e) => {
      const val = Number((e.target as HTMLInputElement).value);
      if (Number.isFinite(val) && val >= 0) {
        this.settings.surchargeThresholdCny = val;
        this.emitSettings();
      }
    });
    this.bodyEl.querySelector('#cfg-surcharge-pct')!.addEventListener('input', (e) => {
      const val = Number((e.target as HTMLInputElement).value);
      if (Number.isFinite(val) && val >= 0) {
        this.settings.surchargePercent = val;
        this.emitSettings();
      }
    });

    // Bind Wise tiers list
    this.bindTierEditor(
      this.bodyEl.querySelector('#cfg-wise-tier-list')!,
      this.settings.wiseTiers,
      'Wise'
    );
    this.bodyEl.querySelector('#cfg-add-wise-tier')!.addEventListener('click', () => {
      this.settings.wiseTiers.push({
        id: `wise-custom-${Date.now()}`,
        label: 'Custom',
        markupPhp: 700,
      });
      this.emitSettings();
      this.render();
    });

    // Bind PayPal tiers list
    this.bindTierEditor(
      this.bodyEl.querySelector('#cfg-paypal-tier-list')!,
      this.settings.paypalTiers,
      'PayPal'
    );
    this.bodyEl.querySelector('#cfg-add-paypal-tier')!.addEventListener('click', () => {
      this.settings.paypalTiers.push({
        id: `paypal-custom-${Date.now()}`,
        label: 'Custom',
        markupPhp: 700,
      });
      this.emitSettings();
      this.render();
    });

    // Bind PayPal settings
    this.bodyEl.querySelector('#cfg-pp-divisor')!.addEventListener('input', (e) => {
      const val = Number((e.target as HTMLInputElement).value);
      if (Number.isFinite(val) && val >= 1) {
        this.settings.paypalDivisor = val;
        this.emitSettings();
      }
    });
    this.bodyEl.querySelector('#cfg-pp-spread')!.addEventListener('input', (e) => {
      const val = Number((e.target as HTMLInputElement).value);
      if (Number.isFinite(val) && val >= 0 && val <= 25) {
        this.settings.officialPaypalSpreadPercent = val;
        this.emitSettings();
      }
    });
    this.bodyEl.querySelector('#cfg-pp-custom')!.addEventListener('change', (e) => {
      this.settings.paypalUseCustom = (e.target as HTMLInputElement).checked;
      this.emitSettings();
    });
    this.bodyEl.querySelector('#cfg-pp-custom-pct')!.addEventListener('input', (e) => {
      const val = Number((e.target as HTMLInputElement).value);
      if (Number.isFinite(val) && val >= 0) {
        this.settings.paypalCustomPercent = val;
        this.emitSettings();
      }
    });
    this.bodyEl.querySelector('#cfg-pp-custom-fixed')!.addEventListener('input', (e) => {
      const val = Number((e.target as HTMLInputElement).value);
      if (Number.isFinite(val) && val >= 0) {
        this.settings.paypalCustomFixedUsd = val;
        this.emitSettings();
      }
    });

    // Bind FX override
    this.bodyEl.querySelector('#cfg-apply-rates')!.addEventListener('click', () => {
      const cnyPhp = Number((this.bodyEl.querySelector('#cfg-rate-cny-php') as HTMLInputElement).value);
      const uToP = Number((this.bodyEl.querySelector('#cfg-rate-usd-php') as HTMLInputElement).value);
      if (Number.isFinite(cnyPhp) && cnyPhp > 0 && Number.isFinite(uToP) && uToP > 0) {
        this.callbacks.onManualRatesApply(cnyPhp, uToP);
      }
    });
    this.bodyEl.querySelector('#cfg-resume-live')!.addEventListener('click', () => {
      this.callbacks.onResumeLiveRates();
    });

    // Reset all
    this.bodyEl.querySelector('#cfg-reset-defaults')!.addEventListener('click', () => {
      this.settings = structuredClone(DEFAULT_SETTINGS);
      this.emitSettings();
      this.callbacks.onResumeLiveRates();
      this.render();
    });
  }
}
