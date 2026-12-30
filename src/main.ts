import './styles/tokens.css';
import './styles/main.css';
import './styles/animations.css';

import {
  calculateQuotes,
  DEFAULT_SETTINGS,
  formatClientQuoteText,
  PAYPAL_FEE_PRESETS,
  sumBatchCny,
  type BatchItem,
  type CalculationOutput,
  type CalculatorSettings,
  type ForexRates,
  type WiseOfficialQuote,
} from './core/calculator';
import { formatExactDecimal } from './core/rounding';
import {
  FALLBACK_RATES,
  fetchLiveForexRates,
  fetchOfficialWiseQuote,
  loadCachedRates,
} from './services/forexClient';
import { DigitRoller, formatNumberWithCommas } from './components/DigitRoller';
import { RoundingTheater, type MotionSpeed } from './components/RoundingTheater';
import { ComparisonPanel } from './components/ComparisonPanel';
import { VariationsDrawer } from './components/VariationsDrawer';
import { PAYPAL_LOGO_SVG, WISE_LOGO_SVG } from './components/BrandLogos';
import { TierSliderSwitch } from './components/TierSliderSwitch';

const SETTINGS_STORAGE_KEY = 'kara_china_settings_v3';
const STATE_STORAGE_KEY = 'kara_china_state_v2';

interface PersistedUiState {
  mode: 'single' | 'batch';
  singleAmountCny: number;
  batchItems: BatchItem[];
  activeWiseTierId: string;
  activePaypalTierId: string;
}

function loadSettings(): CalculatorSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return structuredClone(DEFAULT_SETTINGS);
    const parsed = JSON.parse(raw) as Partial<CalculatorSettings>;
    return {
      ...structuredClone(DEFAULT_SETTINGS),
      ...parsed,
      wiseTiers:
        Array.isArray(parsed.wiseTiers) && parsed.wiseTiers.length > 0
          ? parsed.wiseTiers
          : structuredClone(DEFAULT_SETTINGS.wiseTiers),
      paypalTiers:
        Array.isArray(parsed.paypalTiers) && parsed.paypalTiers.length > 0
          ? parsed.paypalTiers
          : structuredClone(DEFAULT_SETTINGS.paypalTiers),
    };
  } catch {
    return structuredClone(DEFAULT_SETTINGS);
  }
}

function loadUiState(): PersistedUiState {
  const defaults: PersistedUiState = {
    mode: 'single',
    singleAmountCny: 350,
    batchItems: [
      { id: 'item-1', name: 'Item A', amountCny: 220, qty: 1 },
      { id: 'item-2', name: 'Item B', amountCny: 130, qty: 1 },
    ],
    activeWiseTierId: 'wise-300',
    activePaypalTierId: 'paypal-300',
  };

  try {
    const raw = localStorage.getItem(STATE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedUiState>;
      return {
        mode: parsed.mode === 'batch' ? 'batch' : 'single',
        singleAmountCny:
          typeof parsed.singleAmountCny === 'number' && parsed.singleAmountCny >= 0
            ? parsed.singleAmountCny
            : defaults.singleAmountCny,
        batchItems:
          Array.isArray(parsed.batchItems) && parsed.batchItems.length > 0
            ? parsed.batchItems
            : defaults.batchItems,
        activeWiseTierId:
          typeof parsed.activeWiseTierId === 'string' && parsed.activeWiseTierId
            ? parsed.activeWiseTierId
            : defaults.activeWiseTierId,
        activePaypalTierId:
          typeof parsed.activePaypalTierId === 'string' && parsed.activePaypalTierId
            ? parsed.activePaypalTierId
            : defaults.activePaypalTierId,
      };
    }
  } catch {
    // ignore
  }
  return defaults;
}

function triggerDirectionalSlide(el: HTMLElement, direction: 1 | -1 | 0): void {
  if (direction === 0) return;
  el.classList.remove('anim-slide-right', 'anim-slide-left');
  void el.offsetWidth;
  el.classList.add(direction > 0 ? 'anim-slide-right' : 'anim-slide-left');
}

class KaraChinaApp {
  private settings: CalculatorSettings = loadSettings();
  private uiState: PersistedUiState = loadUiState();
  private rates: ForexRates = loadCachedRates() ?? FALLBACK_RATES;
  private officialWiseQuote: WiseOfficialQuote | null = null;
  private isRefreshingFx = false;
  private wiseDebounceTimer: number | null = null;
  private toastTimer: number | null = null;

  private motionSpeed: MotionSpeed =
    (document.documentElement.getAttribute('data-motion') as MotionSpeed) || 'cinematic';

  // Persistent component instances
  private theater: RoundingTheater;
  private comparisonPanel: ComparisonPanel;
  private drawer: VariationsDrawer;
  private wiseRoller: DigitRoller;
  private paypalRoller: DigitRoller;
  private wiseSlider: TierSliderSwitch;
  private paypalSlider: TierSliderSwitch;

  // Key DOM refs
  private root: HTMLElement;
  private tickerCnyPhpEl!: HTMLElement;
  private tickerUsdPhpEl!: HTMLElement;
  private tickerDotEl!: HTMLElement;
  private refreshBtnEl!: HTMLButtonElement;
  private themeBtnEl!: HTMLButtonElement;
  private motionBtnEl!: HTMLButtonElement;
  private singleInputEl!: HTMLInputElement;
  private singlePanelEl!: HTMLElement;
  private batchPanelEl!: HTMLElement;
  private batchListEl!: HTMLElement;
  private batchTotalEl!: HTMLElement;
  private surchargeRowEl!: HTMLElement;
  private surchargeBadgeEl!: HTMLElement;
  private surchargeSubEl!: HTMLElement;
  private surchargeValEl!: HTMLElement;
  private basePhpEl!: HTMLElement;
  private basePhpRateEl!: HTMLElement;
  private baseUsdEl!: HTMLElement;
  private baseUsdRateEl!: HTMLElement;
  private fxSourceEl!: HTMLElement;

  // Single-card Wise refs
  private wiseSlipEl!: HTMLElement;
  private wiseTierLabelEl!: HTMLElement;
  private wiseTierTagEl!: HTMLElement;
  private wiseDeltaEl!: HTMLElement;
  private wisePhpSubEl!: HTMLElement;
  private wiseDerivationEl!: HTMLElement;
  private wiseTraceBtnEl!: HTMLButtonElement;

  // Single-card PayPal refs
  private paypalSlipEl!: HTMLElement;
  private paypalTierLabelEl!: HTMLElement;
  private paypalTierTagEl!: HTMLElement;
  private paypalDeltaEl!: HTMLElement;
  private paypalPhpSubEl!: HTMLElement;
  private paypalDerivationEl!: HTMLElement;
  private paypalTraceBtnEl!: HTMLButtonElement;
  private paypalPresetsEl!: HTMLElement;
  private paypalModeGrossEl!: HTMLButtonElement;
  private paypalModeAddEl!: HTMLButtonElement;
  private paypalRuleHeadingEl!: HTMLElement;

  private toastEl!: HTMLElement;

  constructor(root: HTMLElement) {
    this.root = root;
    this.wiseRoller = new DigitRoller('0.00');
    this.paypalRoller = new DigitRoller('0.00');

    this.wiseSlider = new TierSliderSwitch('wise', 'Select Wise markup tier', (id, dir) => {
      const prevActive = this.uiState.activeWiseTierId;
      this.uiState.activeWiseTierId = id;
      this.saveUiState();
      this.recalculate(false);
      triggerDirectionalSlide(this.wiseDerivationEl, dir);
      triggerDirectionalSlide(this.wisePhpSubEl, dir);
      // If user is currently tracing Wise in the Theater, sync the Theater to the newly slid tier
      if (this.theater.getSelectedSourceId() === prevActive) {
        this.theater.selectSource(id, false);
      }
    });

    this.paypalSlider = new TierSliderSwitch('paypal', 'Select PayPal markup tier', (id, dir) => {
      const prevActive = this.uiState.activePaypalTierId;
      this.uiState.activePaypalTierId = id;
      this.saveUiState();
      this.recalculate(false);
      triggerDirectionalSlide(this.paypalDerivationEl, dir);
      triggerDirectionalSlide(this.paypalPhpSubEl, dir);
      if (this.theater.getSelectedSourceId() === prevActive) {
        this.theater.selectSource(id, false);
      }
    });

    this.theater = new RoundingTheater(() => this.highlightInspectedSlips());
    this.theater.setMotionSpeed(this.motionSpeed);
    this.comparisonPanel = new ComparisonPanel();
    this.drawer = new VariationsDrawer(this.settings, this.rates, {
      onSettingsChange: (next) => {
        this.settings = next;
        this.saveSettings();
        this.recalculate(true);
      },
      onManualRatesApply: (cnyToPhp, usdToPhp) => {
        this.rates = {
          cnyToPhp,
          phpToUsd: 1 / usdToPhp,
          cnyToUsd: cnyToPhp / usdToPhp,
          source: 'Manual Lock',
          updatedAt: new Date().toISOString(),
          isManual: true,
        };
        this.showToast(`Pinned: ¥1 = ₱${cnyToPhp.toFixed(4)} · $1 = ₱${usdToPhp.toFixed(2)}`);
        this.recalculate(true);
      },
      onResumeLiveRates: () => {
        this.refreshLiveRates(true);
      },
    });

    this.mountShell();
    this.bindGlobalShortcuts();
    this.recalculate(false);
    this.refreshLiveRates(false);
  }

  private getCurrentInputCny(): number {
    return this.uiState.mode === 'batch'
      ? sumBatchCny(this.uiState.batchItems)
      : this.uiState.singleAmountCny;
  }

  private saveSettings(): void {
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(this.settings));
    } catch {
      // ignore
    }
  }

  private saveUiState(): void {
    try {
      localStorage.setItem(STATE_STORAGE_KEY, JSON.stringify(this.uiState));
    } catch {
      // ignore
    }
  }

  private mountShell(): void {
    this.root.innerHTML = `
      <header class="masthead">
        <div class="masthead-inner">
          <div class="brand-lockup">
            <h1 class="brand-title">Kara China</h1>
            <span class="brand-code">FX QUOTATION DESK · CNY / PHP / USD</span>
          </div>

          <div class="masthead-ticker" aria-label="Live exchange rates">
            <span class="ticker-pair">
              <span class="ticker-dot" id="ticker-dot"></span>
              <span>1 CNY</span>
              <strong id="ticker-cny-php">₱8.0800</strong>
            </span>
            <span class="ticker-pair">
              <span>1 USD</span>
              <strong id="ticker-usd-php">₱58.20</strong>
            </span>
            <button type="button" class="link-btn" id="fx-refresh-btn" title="Refresh live forex rates">
              Refresh
            </button>
          </div>

          <div class="masthead-controls">
            <button type="button" class="tool-btn" id="copy-quote-btn" title="Copy formatted client quote">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square">
                <rect x="9" y="9" width="13" height="13" rx="1"></rect>
                <path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"></path>
              </svg>
              Copy Quote
            </button>
            <button type="button" class="tool-btn" id="motion-toggle-btn" title="Switch animation speed"></button>
            <button type="button" class="tool-btn" id="variations-btn" title="Configure fees, thresholds & custom tiers">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square">
                <path d="M4 6h16M4 12h16M4 18h16" />
                <circle cx="9" cy="6" r="2" fill="currentColor" />
                <circle cx="15" cy="12" r="2" fill="currentColor" />
                <circle cx="11" cy="18" r="2" fill="currentColor" />
              </svg>
              Variations
            </button>
            <button type="button" class="tool-btn" id="theme-toggle-btn" title="Toggle Editorial Light / FX Terminal Dark (Shortcut: D)"></button>
          </div>
        </div>
      </header>

      <main class="desk-shell">
        <aside class="desk-rail">
          <div class="slip">
            <div class="slip-header">
              <span class="micro-label">Order Input · CNY</span>
              <div class="mode-tabs" role="tablist">
                <button type="button" class="mode-tab" id="mode-single-btn" role="tab">Single</button>
                <button type="button" class="mode-tab" id="mode-batch-btn" role="tab">Batch</button>
              </div>
            </div>

            <div class="slip-body">
              <div id="single-input-panel">
                <div class="cny-input-wrap">
                  <span class="cny-symbol" aria-hidden="true">¥</span>
                  <input
                    id="cny-amount-input"
                    class="cny-input"
                    type="number"
                    inputmode="decimal"
                    step="0.01"
                    min="0"
                    placeholder="0.00"
                    aria-label="Order amount in Chinese Yuan"
                  />
                  <span class="cny-code-tag">CNY</span>
                </div>

                <div class="quick-chips" aria-label="Quick amount samples">
                  <button type="button" class="chip-btn" data-quick-cny="150">¥150</button>
                  <button type="button" class="chip-btn" data-quick-cny="200">¥200</button>
                  <button type="button" class="chip-btn" data-quick-cny="350">¥350</button>
                  <button type="button" class="chip-btn" data-quick-cny="1100">¥1,100</button>
                  <button type="button" class="chip-btn" data-quick-cny="8900">¥8,900</button>
                </div>
              </div>

              <div id="batch-input-panel" hidden>
                <div class="batch-list" id="batch-list"></div>
                <div class="batch-summary">
                  <button type="button" class="link-btn" id="batch-add-btn">+ Add Item</button>
                  <span class="mono" style="font-size:0.86rem;font-weight:600;">
                    Total: <span id="batch-total-val">¥0.00</span>
                  </span>
                </div>
              </div>

              <div class="surcharge-row" id="surcharge-row">
                <div class="surcharge-meta">
                  <div class="surcharge-title">
                    <span>CNY Surcharge Rule</span>
                    <span class="surcharge-badge" id="surcharge-badge">INACTIVE</span>
                  </div>
                  <span class="surcharge-sub" id="surcharge-sub">Applies +3% when &gt; ¥200</span>
                </div>
                <div class="surcharge-val" id="surcharge-val">¥0.00</div>
              </div>
            </div>

            <div class="fx-base-grid">
              <div class="fx-base-cell">
                <span class="micro-label">Live PHP Base</span>
                <span class="fx-base-amount" id="base-php-val">₱0.00</span>
                <span class="fx-base-rate" id="base-php-rate">CNY → PHP</span>
              </div>
              <div class="fx-base-cell">
                <span class="micro-label">Live USD Base</span>
                <span class="fx-base-amount" id="base-usd-val">$0.00</span>
                <span class="fx-base-rate" id="base-usd-rate">PHP → USD</span>
              </div>
            </div>

            <div class="fx-footer">
              <span id="fx-source-meta">Loading live rates…</span>
              <button type="button" class="link-btn" id="open-rate-override-btn">Edit Rate</button>
            </div>
          </div>

          <div class="slip">
            <div class="slip-header">
              <span class="micro-label">Cascading Round Rules</span>
              <span class="mono" style="font-size:0.7rem;color:var(--ink-muted);">FLOOR-SAFE</span>
            </div>
            <div class="slip-body" style="padding:0.9rem 1.15rem;display:flex;flex-direction:column;gap:0.45rem;font-size:0.78rem;color:var(--ink-secondary);">
              <div style="display:flex;justify-content:space-between;gap:0.5rem;">
                <span>Order of steps</span>
                <span class="mono" style="color:var(--ink-primary);font-weight:600;">0.0X → 0.X0 → 0X.00</span>
              </div>
              <div style="display:flex;justify-content:space-between;gap:0.5rem;">
                <span>Under 100 (Tens)</span>
                <span class="mono">16.46 → 17 · 16.44 → 16</span>
              </div>
              <div style="display:flex;justify-content:space-between;gap:0.5rem;">
                <span>100–999 (Hundreds)</span>
                <span class="mono">145.45 → 150 · 144.44 → 144</span>
              </div>
              <div style="display:flex;justify-content:space-between;gap:0.5rem;">
                <span>1,000+ (Thousands)</span>
                <span class="mono">1238 → 1300 (ceil ×100)</span>
              </div>
            </div>
          </div>
        </aside>

        <div class="desk-stage" id="desk-stage">
          <section class="channel-section" id="wise-section" aria-label="Wise quotation">
            <div class="section-bar">
              <div class="section-title-wrap">
                ${WISE_LOGO_SVG}
              </div>
              <span class="section-rule-note">(PHP + Tier Fee) × live PHP→USD · Cascade Round</span>
            </div>

            <article class="quote-slip" id="wise-slip">
              <div class="quote-slip-top">
                <div class="slip-header-meta">
                  <div class="quote-slip-title">
                    <span id="wise-tier-label">Standard</span>
                    <span class="tier-tag wise" id="wise-tier-tag">+₱300</span>
                  </div>
                  <span class="delta-stamp" id="wise-delta-stamp">+$0.00</span>
                </div>
                <div id="wise-slider-mount"></div>
              </div>

              <div class="quote-slip-main">
                <div class="single-card-grid">
                  <div class="quote-figure-block">
                    <div class="quote-final-amount">
                      <span class="quote-currency-prefix">$</span>
                      <span id="wise-roller-mount"></span>
                      <span class="quote-currency-suffix">USD</span>
                    </div>
                    <div class="quote-php-subtext" id="wise-php-sub">≈ ₱0.00 PHP</div>
                  </div>
                  <div class="derivation-strip" id="wise-derivation"></div>
                </div>
              </div>

              <div class="quote-slip-actions">
                <button type="button" class="trace-trigger-btn" id="wise-trace-btn">
                  Trace Rounding Steps →
                </button>
                <button type="button" class="copy-mini-btn" id="wise-copy-btn">
                  Copy USD
                </button>
              </div>
            </article>
          </section>

          <section class="channel-section" id="paypal-section" aria-label="PayPal quotation">
            <div class="section-bar">
              <div class="section-title-wrap">
                ${PAYPAL_LOGO_SVG}
              </div>
              <span class="section-rule-note" id="paypal-rule-heading">(PHP + Tier Fee) ÷ 60 + Official PayPal Fee · Cascade Round</span>
            </div>

            <article class="quote-slip" id="paypal-slip">
              <div class="quote-slip-top">
                <div class="slip-header-meta">
                  <div class="quote-slip-title">
                    <span id="paypal-tier-label">Standard</span>
                    <span class="tier-tag paypal" id="paypal-tier-tag">+₱300</span>
                  </div>
                  <span class="delta-stamp" id="paypal-delta-stamp">+$0.00</span>
                </div>
                <div id="paypal-slider-mount"></div>
              </div>

              <div class="paypal-controls-bar">
                <div class="preset-pills" id="paypal-presets"></div>
                <div class="mode-tabs" role="group" aria-label="PayPal fee calculation mode">
                  <button type="button" class="mode-tab" id="pp-mode-gross">Gross-Up (Net)</button>
                  <button type="button" class="mode-tab" id="pp-mode-addon">Direct +Fee</button>
                </div>
              </div>

              <div class="quote-slip-main">
                <div class="single-card-grid">
                  <div class="quote-figure-block">
                    <div class="quote-final-amount">
                      <span class="quote-currency-prefix">$</span>
                      <span id="paypal-roller-mount"></span>
                      <span class="quote-currency-suffix">USD</span>
                    </div>
                    <div class="quote-php-subtext" id="paypal-php-sub">≈ ₱0.00 PHP</div>
                  </div>
                  <div class="derivation-strip" id="paypal-derivation"></div>
                </div>
              </div>

              <div class="quote-slip-actions">
                <button type="button" class="trace-trigger-btn" id="paypal-trace-btn">
                  Trace Rounding Steps →
                </button>
                <button type="button" class="copy-mini-btn" id="paypal-copy-btn">
                  Copy USD
                </button>
              </div>
            </article>
          </section>
        </div>
      </main>

      <div class="toast-banner" id="toast-banner" role="status" aria-live="polite"></div>
    `;

    // Mount theater, comparison panel, sliders, rollers, and variations drawer
    const stage = this.root.querySelector('#desk-stage')!;
    stage.appendChild(this.theater.el);
    stage.appendChild(this.comparisonPanel.el);
    this.root.appendChild(this.drawer.backdropEl);
    this.root.appendChild(this.drawer.panelEl);

    this.root.querySelector('#wise-slider-mount')!.appendChild(this.wiseSlider.el);
    this.root.querySelector('#paypal-slider-mount')!.appendChild(this.paypalSlider.el);
    this.root.querySelector('#wise-roller-mount')!.appendChild(this.wiseRoller.el);
    this.root.querySelector('#paypal-roller-mount')!.appendChild(this.paypalRoller.el);

    // Grab DOM refs
    this.tickerCnyPhpEl = this.root.querySelector('#ticker-cny-php')!;
    this.tickerUsdPhpEl = this.root.querySelector('#ticker-usd-php')!;
    this.tickerDotEl = this.root.querySelector('#ticker-dot')!;
    this.refreshBtnEl = this.root.querySelector('#fx-refresh-btn')!;
    this.themeBtnEl = this.root.querySelector('#theme-toggle-btn')!;
    this.motionBtnEl = this.root.querySelector('#motion-toggle-btn')!;
    this.singleInputEl = this.root.querySelector('#cny-amount-input')!;
    this.singlePanelEl = this.root.querySelector('#single-input-panel')!;
    this.batchPanelEl = this.root.querySelector('#batch-input-panel')!;
    this.batchListEl = this.root.querySelector('#batch-list')!;
    this.batchTotalEl = this.root.querySelector('#batch-total-val')!;
    this.surchargeRowEl = this.root.querySelector('#surcharge-row')!;
    this.surchargeBadgeEl = this.root.querySelector('#surcharge-badge')!;
    this.surchargeSubEl = this.root.querySelector('#surcharge-sub')!;
    this.surchargeValEl = this.root.querySelector('#surcharge-val')!;
    this.basePhpEl = this.root.querySelector('#base-php-val')!;
    this.basePhpRateEl = this.root.querySelector('#base-php-rate')!;
    this.baseUsdEl = this.root.querySelector('#base-usd-val')!;
    this.baseUsdRateEl = this.root.querySelector('#base-usd-rate')!;
    this.fxSourceEl = this.root.querySelector('#fx-source-meta')!;

    this.wiseSlipEl = this.root.querySelector('#wise-slip')!;
    this.wiseTierLabelEl = this.root.querySelector('#wise-tier-label')!;
    this.wiseTierTagEl = this.root.querySelector('#wise-tier-tag')!;
    this.wiseDeltaEl = this.root.querySelector('#wise-delta-stamp')!;
    this.wisePhpSubEl = this.root.querySelector('#wise-php-sub')!;
    this.wiseDerivationEl = this.root.querySelector('#wise-derivation')!;
    this.wiseTraceBtnEl = this.root.querySelector('#wise-trace-btn')!;

    this.paypalSlipEl = this.root.querySelector('#paypal-slip')!;
    this.paypalTierLabelEl = this.root.querySelector('#paypal-tier-label')!;
    this.paypalTierTagEl = this.root.querySelector('#paypal-tier-tag')!;
    this.paypalDeltaEl = this.root.querySelector('#paypal-delta-stamp')!;
    this.paypalPhpSubEl = this.root.querySelector('#paypal-php-sub')!;
    this.paypalDerivationEl = this.root.querySelector('#paypal-derivation')!;
    this.paypalTraceBtnEl = this.root.querySelector('#paypal-trace-btn')!;
    this.paypalPresetsEl = this.root.querySelector('#paypal-presets')!;
    this.paypalModeGrossEl = this.root.querySelector('#pp-mode-gross')!;
    this.paypalModeAddEl = this.root.querySelector('#pp-mode-addon')!;
    this.paypalRuleHeadingEl = this.root.querySelector('#paypal-rule-heading')!;

    this.toastEl = this.root.querySelector('#toast-banner')!;

    // Initialize input value & mode
    this.singleInputEl.value =
      this.uiState.singleAmountCny > 0 ? String(this.uiState.singleAmountCny) : '';
    this.syncModeTabs();
    this.renderBatchInputs();
    this.renderPayPalPresetButtons();
    this.syncThemeButtonLabel();
    this.syncMotionButtonLabel();

    // Wire events
    this.singleInputEl.addEventListener('input', () => {
      const val = Number(this.singleInputEl.value);
      this.uiState.singleAmountCny = Number.isFinite(val) && val >= 0 ? val : 0;
      this.saveUiState();
      this.recalculate(true);
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-quick-cny]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = Number(btn.dataset.quickCny);
        this.uiState.mode = 'single';
        this.uiState.singleAmountCny = val;
        this.singleInputEl.value = String(val);
        this.syncModeTabs();
        this.saveUiState();
        this.recalculate(true);
      });
    });

    this.root.querySelector('#mode-single-btn')!.addEventListener('click', () => {
      this.uiState.mode = 'single';
      this.syncModeTabs();
      this.saveUiState();
      this.recalculate(true);
    });

    this.root.querySelector('#mode-batch-btn')!.addEventListener('click', () => {
      this.uiState.mode = 'batch';
      this.syncModeTabs();
      this.renderBatchInputs();
      this.saveUiState();
      this.recalculate(true);
    });

    this.root.querySelector('#batch-add-btn')!.addEventListener('click', () => {
      this.uiState.batchItems.push({
        id: `item-${Date.now()}`,
        name: `Item ${String.fromCharCode(65 + (this.uiState.batchItems.length % 26))}`,
        amountCny: 0,
        qty: 1,
      });
      this.renderBatchInputs();
      this.saveUiState();
      this.recalculate(true);
    });

    this.refreshBtnEl.addEventListener('click', () => this.refreshLiveRates(true));
    this.root.querySelector('#variations-btn')!.addEventListener('click', () => this.drawer.open());
    this.root.querySelector('#open-rate-override-btn')!.addEventListener('click', () => this.drawer.open());

    this.themeBtnEl.addEventListener('click', () => this.toggleTheme());
    this.motionBtnEl.addEventListener('click', () => this.cycleMotionSpeed());

    this.paypalModeGrossEl.addEventListener('click', () => {
      this.settings.paypalFeeMode = 'gross_up';
      this.saveSettings();
      this.recalculate(true);
    });

    this.paypalModeAddEl.addEventListener('click', () => {
      this.settings.paypalFeeMode = 'direct_addon';
      this.saveSettings();
      this.recalculate(true);
    });

    this.wiseTraceBtnEl.addEventListener('click', () => {
      this.theater.selectSource(this.uiState.activeWiseTierId, true);
    });

    this.root.querySelector('#wise-copy-btn')!.addEventListener('click', () => {
      const out = this.computeOutput();
      const active =
        out.wiseOutputs.find((w) => w.id === this.uiState.activeWiseTierId) ?? out.wiseOutputs[0];
      if (active) {
        this.copyToClipboard(
          `$${active.rounding.final.toFixed(2)} USD (≈ ₱${formatNumberWithCommas(active.finalUsdInPhp)})`,
          `Copied Wise +₱${active.markupPhp} quote`
        );
      }
    });

    this.paypalTraceBtnEl.addEventListener('click', () => {
      this.theater.selectSource(this.uiState.activePaypalTierId, true);
    });

    this.root.querySelector('#paypal-copy-btn')!.addEventListener('click', () => {
      const out = this.computeOutput();
      const active =
        out.paypalOutputs.find((p) => p.id === this.uiState.activePaypalTierId) ??
        out.paypalOutputs[0];
      if (active) {
        this.copyToClipboard(
          `$${active.rounding.final.toFixed(2)} USD (≈ ₱${formatNumberWithCommas(active.finalUsdInPhp)})`,
          `Copied PayPal +₱${active.markupPhp} quote`
        );
      }
    });

    this.root.querySelector('#copy-quote-btn')!.addEventListener('click', () => {
      const out = this.computeOutput();
      const text = formatClientQuoteText(
        out,
        this.rates,
        this.uiState.mode === 'batch' ? this.uiState.batchItems : undefined
      );
      this.copyToClipboard(text, 'Copied full client quote');
    });
  }

  private bindGlobalShortcuts(): void {
    window.addEventListener('keydown', (e) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      const inInput = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

      if (e.key === '/' && !inInput) {
        e.preventDefault();
        this.singleInputEl.focus();
        this.singleInputEl.select();
      } else if ((e.key === 'r' || e.key === 'R') && !inInput && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        this.theater.playSequence(true);
      } else if ((e.key === 'd' || e.key === 'D') && !inInput && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        this.toggleTheme();
      }
    });
  }

  private toggleTheme(): void {
    const current = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
    const next = current === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    try {
      localStorage.setItem('kara_theme', next);
    } catch {
      // ignore
    }
    this.syncThemeButtonLabel();
  }

  private syncThemeButtonLabel(): void {
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    this.themeBtnEl.innerHTML = isDark
      ? `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/></svg>Paper`
      : `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>Terminal`;
  }

  private cycleMotionSpeed(): void {
    const order: MotionSpeed[] = ['cinematic', 'snappy', 'instant'];
    const idx = order.indexOf(this.motionSpeed);
    this.motionSpeed = order[(idx + 1) % order.length]!;
    document.documentElement.setAttribute('data-motion', this.motionSpeed);
    this.theater.setMotionSpeed(this.motionSpeed);
    try {
      localStorage.setItem('kara_motion', this.motionSpeed);
    } catch {
      // ignore
    }
    this.syncMotionButtonLabel();
    this.showToast(`Motion: ${this.motionSpeed}`);
  }

  private syncMotionButtonLabel(): void {
    const labels: Record<MotionSpeed, string> = {
      cinematic: 'Motion: Full',
      snappy: 'Motion: Fast',
      instant: 'Motion: Off',
    };
    this.motionBtnEl.textContent = labels[this.motionSpeed];
  }

  private syncModeTabs(): void {
    const isSingle = this.uiState.mode === 'single';
    this.root.querySelector('#mode-single-btn')!.classList.toggle('is-active', isSingle);
    this.root.querySelector('#mode-batch-btn')!.classList.toggle('is-active', !isSingle);
    this.singlePanelEl.hidden = !isSingle;
    this.batchPanelEl.hidden = isSingle;
  }

  private renderBatchInputs(): void {
    this.batchListEl.innerHTML = '';
    this.uiState.batchItems.forEach((item, idx) => {
      const row = document.createElement('div');
      row.className = 'batch-row';
      row.innerHTML = `
        <input type="text" class="field-input" value="${item.name}" placeholder="Item name" aria-label="Item name" />
        <input type="number" class="field-input mono" step="0.01" min="0" value="${item.amountCny || ''}" placeholder="¥ CNY" aria-label="Unit CNY" />
        <input type="number" class="field-input mono" step="1" min="1" value="${item.qty}" aria-label="Quantity" />
        <button type="button" class="icon-remove-btn" title="Remove item" ${this.uiState.batchItems.length <= 1 ? 'disabled' : ''}>×</button>
      `;

      const [nameEl, cnyEl, qtyEl, rmEl] = row.children as unknown as [
        HTMLInputElement,
        HTMLInputElement,
        HTMLInputElement,
        HTMLButtonElement,
      ];

      nameEl.addEventListener('input', () => {
        this.uiState.batchItems[idx]!.name = nameEl.value;
        this.saveUiState();
      });
      cnyEl.addEventListener('input', () => {
        const val = Number(cnyEl.value);
        this.uiState.batchItems[idx]!.amountCny = Number.isFinite(val) && val >= 0 ? val : 0;
        this.saveUiState();
        this.recalculate(true);
      });
      qtyEl.addEventListener('input', () => {
        const val = Number(qtyEl.value);
        this.uiState.batchItems[idx]!.qty = Number.isFinite(val) && val >= 1 ? Math.floor(val) : 1;
        this.saveUiState();
        this.recalculate(true);
      });
      rmEl.addEventListener('click', () => {
        if (this.uiState.batchItems.length <= 1) return;
        this.uiState.batchItems.splice(idx, 1);
        this.renderBatchInputs();
        this.saveUiState();
        this.recalculate(true);
      });

      this.batchListEl.appendChild(row);
    });
  }

  private renderPayPalPresetButtons(): void {
    this.paypalPresetsEl.innerHTML = '';
    for (const preset of PAYPAL_FEE_PRESETS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `preset-pill${!this.settings.paypalUseCustom && this.settings.paypalPresetId === preset.id ? ' is-active' : ''}`;
      btn.textContent = preset.shortLabel;
      btn.title = preset.label;
      btn.addEventListener('click', () => {
        this.settings.paypalUseCustom = false;
        this.settings.paypalPresetId = preset.id;
        this.saveSettings();
        this.recalculate(true);
      });
      this.paypalPresetsEl.appendChild(btn);
    }
  }

  private computeOutput(): CalculationOutput {
    return calculateQuotes(
      this.getCurrentInputCny(),
      this.rates,
      this.settings,
      this.officialWiseQuote
    );
  }

  private async refreshLiveRates(notifyUser: boolean): Promise<void> {
    if (this.isRefreshingFx) return;
    this.isRefreshingFx = true;
    this.refreshBtnEl.textContent = 'Updating…';

    try {
      const live = await fetchLiveForexRates();
      this.rates = live;
      if (notifyUser) {
        this.showToast(`Rates updated · ${live.source}`);
      }
      this.recalculate(true);
    } finally {
      this.isRefreshingFx = false;
      this.refreshBtnEl.textContent = 'Refresh';
    }
  }

  private scheduleOfficialWiseQuote(targetPhp: number): void {
    if (this.wiseDebounceTimer !== null) {
      window.clearTimeout(this.wiseDebounceTimer);
    }
    if (targetPhp < 50) {
      this.officialWiseQuote = null;
      return;
    }

    this.wiseDebounceTimer = window.setTimeout(async () => {
      const quote = await fetchOfficialWiseQuote(targetPhp);
      if (quote && quote.available) {
        this.officialWiseQuote = quote;
        const out = this.computeOutput();
        this.comparisonPanel.render(out);
      }
    }, 350);
  }

  private highlightInspectedSlips(): void {
    const inspected = this.theater.getSelectedSourceId();
    const isWise = inspected === this.uiState.activeWiseTierId;
    const isPaypal = inspected === this.uiState.activePaypalTierId;

    this.wiseSlipEl.classList.toggle('is-inspected', isWise);
    this.wiseTraceBtnEl.classList.toggle('is-active', isWise);

    this.paypalSlipEl.classList.toggle('is-inspected', isPaypal);
    this.paypalTraceBtnEl.classList.toggle('is-active', isPaypal);
  }

  private recalculate(fetchWiseLive: boolean): void {
    const out = this.computeOutput();
    const usdToPhp = this.rates.phpToUsd > 0 ? 1 / this.rates.phpToUsd : 58;

    // Ensure selected tier IDs always exist (e.g. after editing custom tiers in Variations)
    if (!out.wiseOutputs.some((w) => w.id === this.uiState.activeWiseTierId)) {
      this.uiState.activeWiseTierId = out.wiseOutputs[0]?.id ?? '';
    }
    if (!out.paypalOutputs.some((p) => p.id === this.uiState.activePaypalTierId)) {
      this.uiState.activePaypalTierId = out.paypalOutputs[0]?.id ?? '';
    }

    // 1. Update masthead FX ticker
    this.tickerCnyPhpEl.textContent = `₱${this.rates.cnyToPhp.toFixed(4)}`;
    this.tickerUsdPhpEl.textContent = `₱${usdToPhp.toFixed(2)}`;
    this.tickerDotEl.classList.toggle('is-manual', this.rates.isManual);

    // 2. Update rail batch total & surcharge strip
    this.batchTotalEl.textContent = `¥${formatNumberWithCommas(out.inputCny)}`;
    this.surchargeRowEl.classList.toggle('is-triggered', out.surchargeApplied);
    this.surchargeBadgeEl.textContent = !this.settings.surchargeEnabled
      ? 'DISABLED'
      : out.surchargeApplied
        ? `+${this.settings.surchargePercent}% APPLIED`
        : 'NO SURCHARGE';
    this.surchargeSubEl.textContent = this.settings.surchargeEnabled
      ? `Triggers > ¥${this.settings.surchargeThresholdCny} (+¥${out.surchargeCny.toFixed(2)})`
      : 'Surcharge rule turned off in Variations';
    this.surchargeValEl.textContent = `¥${formatNumberWithCommas(out.adjustedCny)}`;

    // 3. Base FX conversions
    this.basePhpEl.textContent = `₱${formatNumberWithCommas(out.rawPhp)}`;
    this.basePhpRateEl.textContent = `¥${formatNumberWithCommas(out.adjustedCny)} × ${this.rates.cnyToPhp.toFixed(4)}`;
    this.baseUsdEl.textContent = `$${formatNumberWithCommas(out.baseLiveUsd)}`;
    this.baseUsdRateEl.textContent = `≈ ₱${formatNumberWithCommas(out.baseLiveUsdInPhp)} · ÷₱${usdToPhp.toFixed(2)}`;

    const updatedTime = new Date(this.rates.updatedAt);
    const timeLabel = Number.isNaN(updatedTime.getTime())
      ? ''
      : ` · ${updatedTime.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
    this.fxSourceEl.textContent = `${this.rates.source}${timeLabel}`;

    // 4. Wise single active slip + gliding slider (+₱300 / +₱500 / +₱1,000)
    this.wiseSlider.sync(
      out.wiseOutputs.map((w) => ({ id: w.id, label: w.label, markupPhp: w.markupPhp })),
      this.uiState.activeWiseTierId
    );
    const activeWise =
      out.wiseOutputs.find((w) => w.id === this.uiState.activeWiseTierId) ?? out.wiseOutputs[0];
    if (activeWise) {
      this.wiseTierLabelEl.textContent = activeWise.label;
      this.wiseTierTagEl.textContent = `+₱${activeWise.markupPhp.toLocaleString('en-US')}`;

      const deltaSign = activeWise.rounding.delta >= 0 ? '+' : '-';
      this.wiseDeltaEl.textContent = `${deltaSign}$${Math.abs(activeWise.rounding.delta).toFixed(2)} round`;
      this.wiseDeltaEl.classList.toggle('is-neutral', Math.abs(activeWise.rounding.delta) < 0.005);

      this.wiseRoller.setValue(formatNumberWithCommas(activeWise.rounding.final));

      this.wisePhpSubEl.innerHTML =
        `≈ <strong>₱${formatNumberWithCommas(activeWise.finalUsdInPhp)} PHP</strong> <span>(at live ₱${usdToPhp.toFixed(2)}/$)</span>`;

      this.wiseDerivationEl.innerHTML = `
        <div class="derivation-line">
          <span>PHP + Markup</span>
          <strong>₱${formatNumberWithCommas(out.rawPhp)} + ₱${activeWise.markupPhp.toLocaleString('en-US')} = ₱${formatNumberWithCommas(activeWise.totalPhp)}</strong>
        </div>
        <div class="derivation-line">
          <span>Original Exact USD</span>
          <strong>$${formatExactDecimal(activeWise.rawUsd, 4)}</strong>
        </div>
        <div class="derivation-line">
          <span>Cascade Rule</span>
          <strong>${activeWise.rounding.tierLabel.split('·')[1]?.trim() ?? 'Cascade'}</strong>
        </div>
      `;
    }

    // 5. PayPal single active slip + gliding slider (+₱300 / +₱500 / +₱1,000)
    this.renderPayPalPresetButtons();
    this.paypalModeGrossEl.classList.toggle('is-active', this.settings.paypalFeeMode === 'gross_up');
    this.paypalModeAddEl.classList.toggle('is-active', this.settings.paypalFeeMode === 'direct_addon');
    this.paypalRuleHeadingEl.textContent = `(PHP + Tier Fee) ÷ ${out.paypalActiveFee.divisor} + ${out.paypalActiveFee.percent}%${out.paypalActiveFee.fixedUsd > 0 ? ` + $${out.paypalActiveFee.fixedUsd.toFixed(2)}` : ''} · Cascade Round`;

    this.paypalSlider.sync(
      out.paypalOutputs.map((p) => ({ id: p.id, label: p.label, markupPhp: p.markupPhp })),
      this.uiState.activePaypalTierId
    );
    const activePaypal =
      out.paypalOutputs.find((p) => p.id === this.uiState.activePaypalTierId) ??
      out.paypalOutputs[0];
    if (activePaypal) {
      this.paypalTierLabelEl.textContent = activePaypal.label;
      this.paypalTierTagEl.textContent = `+₱${activePaypal.markupPhp.toLocaleString('en-US')}`;

      const ppSign = activePaypal.rounding.delta >= 0 ? '+' : '-';
      this.paypalDeltaEl.textContent = `${ppSign}$${Math.abs(activePaypal.rounding.delta).toFixed(2)} round`;
      this.paypalDeltaEl.classList.toggle(
        'is-neutral',
        Math.abs(activePaypal.rounding.delta) < 0.005
      );

      this.paypalRoller.setValue(formatNumberWithCommas(activePaypal.rounding.final));

      this.paypalPhpSubEl.innerHTML =
        `≈ <strong>₱${formatNumberWithCommas(activePaypal.finalUsdInPhp)} PHP</strong> <span>(₱${formatNumberWithCommas(activePaypal.finalUsdInPhpAtDivisor)} @ ÷${activePaypal.divisor})</span>`;

      this.paypalDerivationEl.innerHTML = `
        <div class="derivation-line">
          <span>PHP + Markup</span>
          <strong>₱${formatNumberWithCommas(out.rawPhp)} + ₱${activePaypal.markupPhp.toLocaleString('en-US')} = ₱${formatNumberWithCommas(activePaypal.totalPhp)}</strong>
        </div>
        <div class="derivation-line">
          <span>Fixed Rate (÷ ${activePaypal.divisor})</span>
          <strong>$${formatExactDecimal(activePaypal.baseUsd, 4)} USD</strong>
        </div>
        <div class="derivation-line">
          <span>PayPal Fee (${activePaypal.feeMode === 'gross_up' ? 'Gross-Up' : 'Add-On'})</span>
          <strong>+$${formatExactDecimal(activePaypal.feeAmountUsd, 4)} USD</strong>
        </div>
        <div class="derivation-line">
          <span>Original Exact USD</span>
          <strong>$${formatExactDecimal(activePaypal.rawTotalUsd, 4)} USD</strong>
        </div>
      `;
    }

    // 6. Update Rounding Proof Theater sources
    const theaterSources = [
      ...out.wiseOutputs.map((w) => ({
        id: w.id,
        label: `Wise +₱${w.markupPhp.toLocaleString('en-US')}`,
        currencyPrefix: '$',
        rounding: w.rounding,
      })),
      ...out.paypalOutputs.map((p) => ({
        id: p.id,
        label: `PayPal +₱${p.markupPhp.toLocaleString('en-US')}`,
        currencyPrefix: '$',
        rounding: p.rounding,
      })),
      {
        id: 'php-base',
        label: 'PHP Base',
        currencyPrefix: '₱',
        rounding: out.roundedPhp,
      },
    ];
    this.theater.updateSources(theaterSources, usdToPhp);
    this.highlightInspectedSlips();

    // 7. Update Official Wise & PayPal Comparison table + Drawer sync
    this.comparisonPanel.render(out);
    this.drawer.sync(this.settings, this.rates);

    if (fetchWiseLive) {
      this.scheduleOfficialWiseQuote(out.rawPhp);
    }
  }

  private async copyToClipboard(text: string, message: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      this.showToast(message);
    } catch {
      const area = document.createElement('textarea');
      area.value = text;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      document.execCommand('copy');
      area.remove();
      this.showToast(message);
    }
  }

  private showToast(msg: string): void {
    this.toastEl.textContent = msg;
    this.toastEl.classList.add('is-visible');
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.classList.remove('is-visible');
    }, 2300);
  }
}

const mountEl = document.getElementById('app');
if (mountEl) {
  new KaraChinaApp(mountEl);
}
