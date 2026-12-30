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
} from './core/calculator';
import { formatExactDecimal, type RoundingStep } from './core/rounding';
import {
  FALLBACK_RATES,
  fetchLiveForexRates,
  loadCachedRates,
} from './services/forexClient';
import { DigitRoller, formatNumberWithCommas } from './components/DigitRoller';
import { VariationsDrawer } from './components/VariationsDrawer';
import { PAYPAL_LOGO_SVG, WISE_LOGO_SVG } from './components/BrandLogos';
import { TierSliderSwitch } from './components/TierSliderSwitch';
import yangYangUrl from './assets/yangyang.webp';
import karaWordmarkLightUrl from './assets/kara-wordmark-light.png';
import karaWordmarkDarkUrl from './assets/kara-wordmark-dark.png';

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

function renderStepPills(steps: RoundingStep[]): string {
  if (steps.length === 0) return '';
  const items = steps
    .map(
      (s) =>
        `<span class="step-chip" title="${s.ruleNote}"><b>${s.code}</b> ${s.before} → ${s.after}</span>`
    )
    .join('');
  return `<div class="step-pills-row">${items}</div>`;
}

class KaraChinaApp {
  private settings: CalculatorSettings = loadSettings();
  private uiState: PersistedUiState = loadUiState();
  private rates: ForexRates = loadCachedRates() ?? FALLBACK_RATES;
  private isRefreshingFx = false;
  private toastTimer: number | null = null;

  private drawer: VariationsDrawer;
  private wiseRoller: DigitRoller;
  private paypalRoller: DigitRoller;
  private wiseSlider: TierSliderSwitch;
  private paypalSlider: TierSliderSwitch;

  private root: HTMLElement;
  private tickerCnyPhpEl!: HTMLElement;
  private tickerUsdPhpEl!: HTMLElement;
  private tickerDotEl!: HTMLElement;
  private refreshBtnEl!: HTMLButtonElement;
  private themeBtnEl!: HTMLButtonElement;
  private singleInputEl!: HTMLInputElement;
  private singlePanelEl!: HTMLElement;
  private batchPanelEl!: HTMLElement;
  private batchListEl!: HTMLElement;
  private batchTotalEl!: HTMLElement;
  private surchargeRowEl!: HTMLElement;
  private surchargeHeadingEl!: HTMLElement;
  private surchargeSubEl!: HTMLElement;
  private surchargeValEl!: HTMLElement;
  private basePhpEl!: HTMLElement;
  private basePhpRateEl!: HTMLElement;
  private baseUsdEl!: HTMLElement;
  private baseUsdRateEl!: HTMLElement;
  private fxSourceEl!: HTMLElement;

  // Wise single card refs
  private wisePhpSubEl!: HTMLElement;
  private wiseRawSummaryEl!: HTMLElement;
  private wiseDeltaEl!: HTMLElement;
  private wiseMathBodyEl!: HTMLElement;

  // PayPal single card refs
  private paypalPhpSubEl!: HTMLElement;
  private paypalRawSummaryEl!: HTMLElement;
  private paypalDeltaEl!: HTMLElement;
  private paypalMathBodyEl!: HTMLElement;
  private paypalSelectEl!: HTMLSelectElement;
  private paypalModeGrossEl!: HTMLButtonElement;
  private paypalModeAddEl!: HTMLButtonElement;

  private toastEl!: HTMLElement;

  constructor(root: HTMLElement) {
    this.root = root;
    this.wiseRoller = new DigitRoller('0.00');
    this.paypalRoller = new DigitRoller('0.00');

    this.wiseSlider = new TierSliderSwitch('wise', 'Select Wise markup tier', (id, dir) => {
      this.uiState.activeWiseTierId = id;
      this.saveUiState();
      this.recalculate();
      triggerDirectionalSlide(this.wisePhpSubEl, dir);
      triggerDirectionalSlide(this.wiseMathBodyEl, dir);
    });

    this.paypalSlider = new TierSliderSwitch('paypal', 'Select PayPal markup tier', (id, dir) => {
      this.uiState.activePaypalTierId = id;
      this.saveUiState();
      this.recalculate();
      triggerDirectionalSlide(this.paypalPhpSubEl, dir);
      triggerDirectionalSlide(this.paypalMathBodyEl, dir);
    });

    this.drawer = new VariationsDrawer(this.settings, this.rates, {
      onSettingsChange: (next) => {
        this.settings = next;
        this.saveSettings();
        this.recalculate();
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
        this.recalculate();
      },
      onResumeLiveRates: () => {
        this.refreshLiveRates(true);
      },
    });

    this.mountShell();
    this.bindGlobalShortcuts();
    this.recalculate();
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
      <div class="scene-bg" aria-hidden="true">
        <svg class="scene-waves" viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice">
          <path class="wave-a" d="M-60,0 L490,0 C450,150 310,200 220,295 C135,385 110,515 -60,565 Z" />
          <path class="wave-b" d="M845,0 L1480,0 L1480,535 C1365,555 1275,515 1220,425 C1155,320 1125,215 995,165 C900,128 855,62 845,0 Z" />
          <path class="wave-c" d="M1085,0 L1480,0 L1480,385 C1370,410 1250,365 1185,260 C1125,165 1095,82 1085,0 Z" />
          <path class="wave-d" d="M-60,585 C85,545 260,570 395,675 C495,752 575,830 620,920 L-60,920 Z" />
          <path class="wave-e" d="M885,920 C915,795 1030,725 1165,675 C1295,625 1375,520 1480,475 L1480,920 Z" />
        </svg>
        <img class="scene-yangyang" src="${yangYangUrl}" alt="" />
      </div>

      <header class="app-bar">
        <div class="app-bar-inner">
          <h1 class="app-brand" aria-label="Kara China">
            <img src="${karaWordmarkLightUrl}" alt="Kara China" class="app-wordmark app-wordmark-light" height="34" />
            <img src="${karaWordmarkDarkUrl}" alt="Kara China" class="app-wordmark app-wordmark-dark" height="34" />
          </h1>

          <div class="rate-chip" aria-label="Live exchange rates">
            <img src="/assets/fx-swap.png" alt="" class="rate-chip-icon" width="18" height="18" aria-hidden="true" />
            <span class="rate-chip-pair">
              <span class="rate-dot" id="ticker-dot"></span>
              <span>¥1</span>
              <strong id="ticker-cny-php">₱8.0800</strong>
            </span>
            <span class="rate-divider" aria-hidden="true"></span>
            <span class="rate-chip-pair">
              <span>$1</span>
              <strong id="ticker-usd-php">₱58.20</strong>
            </span>
            <span class="rate-divider" aria-hidden="true"></span>
            <button type="button" class="text-btn" id="fx-refresh-btn" title="Refresh live rates">
              Refresh
            </button>
          </div>

          <div class="app-actions">
            <button type="button" class="tonal-btn is-filled" id="copy-quote-btn" title="Copy formatted client quote">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <rect x="9" y="9" width="13" height="13" rx="2"></rect>
                <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
              </svg>
              Copy Quote
            </button>
            <button type="button" class="tonal-btn is-icon-only" id="variations-btn" aria-label="Settings and variations" title="Settings &amp; variations">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
                <path d="M4 6h16M4 12h16M4 18h16" />
                <circle cx="9" cy="6" r="2" fill="currentColor" />
                <circle cx="15" cy="12" r="2" fill="currentColor" />
                <circle cx="11" cy="18" r="2" fill="currentColor" />
              </svg>
            </button>
            <button type="button" class="tonal-btn is-icon-only" id="theme-toggle-btn" aria-label="Toggle light and dark theme" title="Toggle theme (D)"></button>
          </div>
        </div>
      </header>

      <main class="workspace">
        <aside class="workspace-left">
          <section class="m3-card" aria-label="Order amount in CNY">
            <div class="card-header">
              <div class="card-title-group">
                <img src="/assets/cny-coin.png" alt="" class="card-title-icon" width="24" height="24" aria-hidden="true" />
                <span class="section-label">Amount · CNY</span>
              </div>
              <div class="seg-pills" role="tablist">
                <button type="button" class="seg-pill" id="mode-single-btn" role="tab">Single</button>
                <button type="button" class="seg-pill" id="mode-batch-btn" role="tab">Batch</button>
              </div>
            </div>

            <div id="single-input-panel" style="display:flex;flex-direction:column;gap:0.85rem;">
              <div class="cny-field">
                <span class="cny-prefix" aria-hidden="true">¥</span>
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
                <span class="cny-suffix">CNY</span>
              </div>

              <div class="quick-chips" aria-label="Quick amount samples">
                <button type="button" class="m3-chip" data-quick-cny="150">¥150</button>
                <button type="button" class="m3-chip" data-quick-cny="200">¥200</button>
                <button type="button" class="m3-chip" data-quick-cny="350">¥350</button>
                <button type="button" class="m3-chip" data-quick-cny="1100">¥1,100</button>
                <button type="button" class="m3-chip" data-quick-cny="8900">¥8,900</button>
              </div>
            </div>

            <div id="batch-input-panel" hidden style="display:flex;flex-direction:column;gap:0.65rem;">
              <div class="batch-list" id="batch-list"></div>
              <div class="batch-summary">
                <button type="button" class="text-btn" id="batch-add-btn">+ Add Item</button>
                <span class="mono" style="font-size:0.85rem;font-weight:700;">
                  Total: <span id="batch-total-val">¥0.00</span>
                </span>
              </div>
            </div>

            <div class="surcharge-banner" id="surcharge-row">
              <div class="surcharge-left">
                <span class="surcharge-heading" id="surcharge-heading">+3% Surcharge</span>
                <span class="surcharge-sub" id="surcharge-sub">Applies above ¥200</span>
              </div>
              <span class="surcharge-total" id="surcharge-val">¥0.00</span>
            </div>

            <div class="base-tiles">
              <div class="base-tile">
                <span class="section-label">PHP Base</span>
                <span class="base-tile-val" id="base-php-val">₱0.00</span>
                <span class="base-tile-sub" id="base-php-rate">CNY → PHP</span>
              </div>
              <div class="base-tile">
                <span class="section-label">USD Base</span>
                <span class="base-tile-val" id="base-usd-val">$0.00</span>
                <span class="base-tile-sub" id="base-usd-rate">PHP → USD</span>
              </div>
            </div>

            <div class="card-foot-meta">
              <span id="fx-source-meta">Loading live rates…</span>
              <button type="button" class="text-btn" id="open-rate-override-btn">Edit Rate</button>
            </div>
          </section>
        </aside>

        <div class="workspace-right">
          <article class="m3-card m3-card-wise" id="wise-card" aria-label="Wise quote">
            <div class="card-header">
              ${WISE_LOGO_SVG}
              <div id="wise-slider-mount"></div>
            </div>

            <div class="quote-hero-row">
              <div class="quote-figure-block">
                <div class="quote-final-amount">
                  <span class="quote-currency-prefix">$</span>
                  <span id="wise-roller-mount"></span>
                  <span class="quote-currency-suffix">USD</span>
                </div>
                <div class="quote-php-subtext" id="wise-php-sub">≈ ₱0.00 PHP</div>
              </div>

              <div class="quote-right-actions">
                <button type="button" class="tonal-btn" id="wise-copy-btn">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <rect x="9" y="9" width="13" height="13" rx="2"></rect>
                    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
                  </svg>
                  Copy
                </button>
              </div>
            </div>

            <details class="math-details" id="wise-math-details">
              <summary class="math-summary">
                <span class="math-summary-left">
                  <span id="wise-raw-summary">Original $0.0000</span>
                  <span class="raw-delta-chip" id="wise-delta-chip">+$0.00</span>
                </span>
                <svg class="math-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </summary>
              <div class="math-body" id="wise-math-body"></div>
            </details>
          </article>

          <article class="m3-card m3-card-paypal" id="paypal-card" aria-label="PayPal quote">
            <div class="card-header">
              ${PAYPAL_LOGO_SVG}
              <div id="paypal-slider-mount"></div>
            </div>

            <div class="paypal-fee-bar">
              <select id="paypal-fee-select" class="m3-select" aria-label="PayPal fee tier"></select>
              <div class="seg-pills" role="group" aria-label="PayPal fee mode">
                <button type="button" class="seg-pill" id="pp-mode-gross">Gross-Up</button>
                <button type="button" class="seg-pill" id="pp-mode-addon">Direct +Fee</button>
              </div>
            </div>

            <div class="quote-hero-row">
              <div class="quote-figure-block">
                <div class="quote-final-amount">
                  <span class="quote-currency-prefix">$</span>
                  <span id="paypal-roller-mount"></span>
                  <span class="quote-currency-suffix">USD</span>
                </div>
                <div class="quote-php-subtext" id="paypal-php-sub">≈ ₱0.00 PHP</div>
              </div>

              <div class="quote-right-actions">
                <button type="button" class="tonal-btn" id="paypal-copy-btn">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <rect x="9" y="9" width="13" height="13" rx="2"></rect>
                    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
                  </svg>
                  Copy
                </button>
              </div>
            </div>

            <details class="math-details" id="paypal-math-details">
              <summary class="math-summary">
                <span class="math-summary-left">
                  <span id="paypal-raw-summary">Original $0.0000</span>
                  <span class="raw-delta-chip" id="paypal-delta-chip">+$0.00</span>
                </span>
                <svg class="math-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </summary>
              <div class="math-body" id="paypal-math-body"></div>
            </details>
          </article>
        </div>
      </main>

      <div class="toast-banner" id="toast-banner" role="status" aria-live="polite"></div>
    `;

    // Mount sliders, rollers, and drawer
    this.root.querySelector('#wise-slider-mount')!.appendChild(this.wiseSlider.el);
    this.root.querySelector('#paypal-slider-mount')!.appendChild(this.paypalSlider.el);
    this.root.querySelector('#wise-roller-mount')!.appendChild(this.wiseRoller.el);
    this.root.querySelector('#paypal-roller-mount')!.appendChild(this.paypalRoller.el);
    this.root.appendChild(this.drawer.backdropEl);
    this.root.appendChild(this.drawer.panelEl);

    // Grab DOM refs
    this.tickerCnyPhpEl = this.root.querySelector('#ticker-cny-php')!;
    this.tickerUsdPhpEl = this.root.querySelector('#ticker-usd-php')!;
    this.tickerDotEl = this.root.querySelector('#ticker-dot')!;
    this.refreshBtnEl = this.root.querySelector('#fx-refresh-btn')!;
    this.themeBtnEl = this.root.querySelector('#theme-toggle-btn')!;
    this.singleInputEl = this.root.querySelector('#cny-amount-input')!;
    this.singlePanelEl = this.root.querySelector('#single-input-panel')!;
    this.batchPanelEl = this.root.querySelector('#batch-input-panel')!;
    this.batchListEl = this.root.querySelector('#batch-list')!;
    this.batchTotalEl = this.root.querySelector('#batch-total-val')!;
    this.surchargeRowEl = this.root.querySelector('#surcharge-row')!;
    this.surchargeHeadingEl = this.root.querySelector('#surcharge-heading')!;
    this.surchargeSubEl = this.root.querySelector('#surcharge-sub')!;
    this.surchargeValEl = this.root.querySelector('#surcharge-val')!;
    this.basePhpEl = this.root.querySelector('#base-php-val')!;
    this.basePhpRateEl = this.root.querySelector('#base-php-rate')!;
    this.baseUsdEl = this.root.querySelector('#base-usd-val')!;
    this.baseUsdRateEl = this.root.querySelector('#base-usd-rate')!;
    this.fxSourceEl = this.root.querySelector('#fx-source-meta')!;

    this.wisePhpSubEl = this.root.querySelector('#wise-php-sub')!;
    this.wiseRawSummaryEl = this.root.querySelector('#wise-raw-summary')!;
    this.wiseDeltaEl = this.root.querySelector('#wise-delta-chip')!;
    this.wiseMathBodyEl = this.root.querySelector('#wise-math-body')!;

    this.paypalPhpSubEl = this.root.querySelector('#paypal-php-sub')!;
    this.paypalRawSummaryEl = this.root.querySelector('#paypal-raw-summary')!;
    this.paypalDeltaEl = this.root.querySelector('#paypal-delta-chip')!;
    this.paypalMathBodyEl = this.root.querySelector('#paypal-math-body')!;
    this.paypalSelectEl = this.root.querySelector('#paypal-fee-select')!;
    this.paypalModeGrossEl = this.root.querySelector('#pp-mode-gross')!;
    this.paypalModeAddEl = this.root.querySelector('#pp-mode-addon')!;

    this.toastEl = this.root.querySelector('#toast-banner')!;

    // Populate PayPal fee select options
    this.populatePayPalSelect();

    // Initialize input value & mode
    this.singleInputEl.value =
      this.uiState.singleAmountCny > 0 ? String(this.uiState.singleAmountCny) : '';
    this.syncModeTabs();
    this.renderBatchInputs();
    this.syncThemeButtonIcon();

    // Wire events
    this.singleInputEl.addEventListener('input', () => {
      const val = Number(this.singleInputEl.value);
      this.uiState.singleAmountCny = Number.isFinite(val) && val >= 0 ? val : 0;
      this.saveUiState();
      this.recalculate();
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-quick-cny]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = Number(btn.dataset.quickCny);
        this.uiState.mode = 'single';
        this.uiState.singleAmountCny = val;
        this.singleInputEl.value = String(val);
        this.syncModeTabs();
        this.saveUiState();
        this.recalculate();
      });
    });

    this.root.querySelector('#mode-single-btn')!.addEventListener('click', () => {
      this.uiState.mode = 'single';
      this.syncModeTabs();
      this.saveUiState();
      this.recalculate();
    });

    this.root.querySelector('#mode-batch-btn')!.addEventListener('click', () => {
      this.uiState.mode = 'batch';
      this.syncModeTabs();
      this.renderBatchInputs();
      this.saveUiState();
      this.recalculate();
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
      this.recalculate();
    });

    this.refreshBtnEl.addEventListener('click', () => this.refreshLiveRates(true));
    this.root.querySelector('#variations-btn')!.addEventListener('click', () => this.drawer.open());
    this.root.querySelector('#open-rate-override-btn')!.addEventListener('click', () => this.drawer.open());
    this.themeBtnEl.addEventListener('click', () => this.toggleTheme());

    this.paypalSelectEl.addEventListener('change', () => {
      const val = this.paypalSelectEl.value;
      if (val === '__custom__') {
        this.settings.paypalUseCustom = true;
      } else {
        this.settings.paypalUseCustom = false;
        this.settings.paypalPresetId = val;
      }
      this.saveSettings();
      this.recalculate();
    });

    this.paypalModeGrossEl.addEventListener('click', () => {
      this.settings.paypalFeeMode = 'gross_up';
      this.saveSettings();
      this.recalculate();
    });

    this.paypalModeAddEl.addEventListener('click', () => {
      this.settings.paypalFeeMode = 'direct_addon';
      this.saveSettings();
      this.recalculate();
    });

    this.root.querySelector('#wise-copy-btn')!.addEventListener('click', () => {
      const out = this.computeOutput();
      const active =
        out.wiseOutputs.find((w) => w.id === this.uiState.activeWiseTierId) ?? out.wiseOutputs[0];
      if (active) {
        this.copyToClipboard(
          `$${active.rounding.final.toFixed(2)} USD (≈ ₱${formatNumberWithCommas(active.finalUsdInPhp)})`,
          `Copied Wise +₱${active.markupPhp.toLocaleString('en-US')} quote`
        );
      }
    });

    this.root.querySelector('#paypal-copy-btn')!.addEventListener('click', () => {
      const out = this.computeOutput();
      const active =
        out.paypalOutputs.find((p) => p.id === this.uiState.activePaypalTierId) ??
        out.paypalOutputs[0];
      if (active) {
        this.copyToClipboard(
          `$${active.rounding.final.toFixed(2)} USD (≈ ₱${formatNumberWithCommas(active.finalUsdInPhp)})`,
          `Copied PayPal +₱${active.markupPhp.toLocaleString('en-US')} quote`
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

  private populatePayPalSelect(): void {
    this.paypalSelectEl.innerHTML = '';
    for (const preset of PAYPAL_FEE_PRESETS) {
      const opt = document.createElement('option');
      opt.value = preset.id;
      opt.textContent = `${preset.shortLabel} — ${preset.label}`;
      this.paypalSelectEl.appendChild(opt);
    }
    if (this.settings.paypalUseCustom) {
      const customOpt = document.createElement('option');
      customOpt.value = '__custom__';
      customOpt.textContent = `Custom (${this.settings.paypalCustomPercent}% + $${this.settings.paypalCustomFixedUsd.toFixed(2)})`;
      this.paypalSelectEl.appendChild(customOpt);
      this.paypalSelectEl.value = '__custom__';
    } else {
      this.paypalSelectEl.value = this.settings.paypalPresetId;
    }
  }

  private bindGlobalShortcuts(): void {
    window.addEventListener('keydown', (e) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      const inInput = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

      if (e.key === '/' && !inInput) {
        e.preventDefault();
        this.singleInputEl.focus();
        this.singleInputEl.select();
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
    this.syncThemeButtonIcon();
  }

  private syncThemeButtonIcon(): void {
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    this.themeBtnEl.innerHTML = isDark
      ? `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/></svg>`
      : `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>`;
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
        this.recalculate();
      });
      qtyEl.addEventListener('input', () => {
        const val = Number(qtyEl.value);
        this.uiState.batchItems[idx]!.qty = Number.isFinite(val) && val >= 1 ? Math.floor(val) : 1;
        this.saveUiState();
        this.recalculate();
      });
      rmEl.addEventListener('click', () => {
        if (this.uiState.batchItems.length <= 1) return;
        this.uiState.batchItems.splice(idx, 1);
        this.renderBatchInputs();
        this.saveUiState();
        this.recalculate();
      });

      this.batchListEl.appendChild(row);
    });
  }

  private computeOutput(): CalculationOutput {
    return calculateQuotes(this.getCurrentInputCny(), this.rates, this.settings, null);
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
      this.recalculate();
    } finally {
      this.isRefreshingFx = false;
      this.refreshBtnEl.textContent = 'Refresh';
    }
  }

  private recalculate(): void {
    const out = this.computeOutput();
    const usdToPhp = this.rates.phpToUsd > 0 ? 1 / this.rates.phpToUsd : 58;

    if (!out.wiseOutputs.some((w) => w.id === this.uiState.activeWiseTierId)) {
      this.uiState.activeWiseTierId = out.wiseOutputs[0]?.id ?? '';
    }
    if (!out.paypalOutputs.some((p) => p.id === this.uiState.activePaypalTierId)) {
      this.uiState.activePaypalTierId = out.paypalOutputs[0]?.id ?? '';
    }

    // 1. Live FX Rate Chip
    this.tickerCnyPhpEl.textContent = `₱${this.rates.cnyToPhp.toFixed(4)}`;
    this.tickerUsdPhpEl.textContent = `₱${usdToPhp.toFixed(2)}`;
    this.tickerDotEl.classList.toggle('is-manual', this.rates.isManual);

    // 2. Batch total & Surcharge banner
    this.batchTotalEl.textContent = `¥${formatNumberWithCommas(out.inputCny)}`;
    this.surchargeRowEl.classList.toggle('is-triggered', out.surchargeApplied);
    this.surchargeHeadingEl.textContent = !this.settings.surchargeEnabled
      ? 'Surcharge Off'
      : out.surchargeApplied
        ? `+${this.settings.surchargePercent}% Applied`
        : `No Surcharge`;
    this.surchargeSubEl.textContent = this.settings.surchargeEnabled
      ? `> ¥${this.settings.surchargeThresholdCny} (+¥${out.surchargeCny.toFixed(2)})`
      : 'Disabled in settings';
    this.surchargeValEl.textContent = `¥${formatNumberWithCommas(out.adjustedCny)}`;

    // 3. Base FX Tiles
    this.basePhpEl.textContent = `₱${formatNumberWithCommas(out.rawPhp)}`;
    this.basePhpRateEl.textContent = `× ${this.rates.cnyToPhp.toFixed(4)}`;
    this.baseUsdEl.textContent = `$${formatNumberWithCommas(out.baseLiveUsd)}`;
    this.baseUsdRateEl.textContent = `÷ ₱${usdToPhp.toFixed(2)}`;

    const updatedTime = new Date(this.rates.updatedAt);
    const timeLabel = Number.isNaN(updatedTime.getTime())
      ? ''
      : ` · ${updatedTime.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
    this.fxSourceEl.textContent = `${this.rates.source}${timeLabel}`;

    // 4. Wise Card (+₱300 | +₱500 | +₱1,000)
    this.wiseSlider.sync(
      out.wiseOutputs.map((w) => ({ id: w.id, label: w.label, markupPhp: w.markupPhp })),
      this.uiState.activeWiseTierId
    );
    const activeWise =
      out.wiseOutputs.find((w) => w.id === this.uiState.activeWiseTierId) ?? out.wiseOutputs[0];
    if (activeWise) {
      this.wiseRoller.setValue(formatNumberWithCommas(activeWise.rounding.final));
      this.wisePhpSubEl.innerHTML =
        `≈ <strong>₱${formatNumberWithCommas(activeWise.finalUsdInPhp)} PHP</strong>`;

      const deltaSign = activeWise.rounding.delta >= 0 ? '+' : '-';
      this.wiseRawSummaryEl.textContent = `Original $${formatExactDecimal(activeWise.rawUsd, 4)}`;
      this.wiseDeltaEl.textContent = `${deltaSign}$${Math.abs(activeWise.rounding.delta).toFixed(2)}`;
      this.wiseDeltaEl.classList.toggle('is-neutral', Math.abs(activeWise.rounding.delta) < 0.005);

      this.wiseMathBodyEl.innerHTML = `
        <div class="math-row">
          <span>PHP + Markup</span>
          <strong>₱${formatNumberWithCommas(out.rawPhp)} + ₱${activeWise.markupPhp.toLocaleString('en-US')} = ₱${formatNumberWithCommas(activeWise.totalPhp)}</strong>
        </div>
        <div class="math-row">
          <span>Live Rate Conversion</span>
          <strong>₱${formatNumberWithCommas(activeWise.totalPhp)} ÷ ${usdToPhp.toFixed(2)} = $${formatExactDecimal(activeWise.rawUsd, 4)}</strong>
        </div>
        ${renderStepPills(activeWise.rounding.steps)}
      `;
    }

    // 5. PayPal Card (+₱300 | +₱500 | +₱1,000)
    this.populatePayPalSelect();
    this.paypalModeGrossEl.classList.toggle('is-active', this.settings.paypalFeeMode === 'gross_up');
    this.paypalModeAddEl.classList.toggle('is-active', this.settings.paypalFeeMode === 'direct_addon');

    this.paypalSlider.sync(
      out.paypalOutputs.map((p) => ({ id: p.id, label: p.label, markupPhp: p.markupPhp })),
      this.uiState.activePaypalTierId
    );
    const activePaypal =
      out.paypalOutputs.find((p) => p.id === this.uiState.activePaypalTierId) ??
      out.paypalOutputs[0];
    if (activePaypal) {
      this.paypalRoller.setValue(formatNumberWithCommas(activePaypal.rounding.final));
      this.paypalPhpSubEl.innerHTML =
        `≈ <strong>₱${formatNumberWithCommas(activePaypal.finalUsdInPhp)} PHP</strong> <span>(₱${formatNumberWithCommas(activePaypal.finalUsdInPhpAtDivisor)} @ ÷${activePaypal.divisor})</span>`;

      const ppSign = activePaypal.rounding.delta >= 0 ? '+' : '-';
      this.paypalRawSummaryEl.textContent = `Original $${formatExactDecimal(activePaypal.rawTotalUsd, 4)}`;
      this.paypalDeltaEl.textContent = `${ppSign}$${Math.abs(activePaypal.rounding.delta).toFixed(2)}`;
      this.paypalDeltaEl.classList.toggle(
        'is-neutral',
        Math.abs(activePaypal.rounding.delta) < 0.005
      );

      this.paypalMathBodyEl.innerHTML = `
        <div class="math-row">
          <span>PHP + Markup</span>
          <strong>₱${formatNumberWithCommas(out.rawPhp)} + ₱${activePaypal.markupPhp.toLocaleString('en-US')} = ₱${formatNumberWithCommas(activePaypal.totalPhp)}</strong>
        </div>
        <div class="math-row">
          <span>Fixed Rate (÷ ${activePaypal.divisor})</span>
          <strong>$${formatExactDecimal(activePaypal.baseUsd, 4)} USD</strong>
        </div>
        <div class="math-row">
          <span>PayPal Fee (${activePaypal.feeMode === 'gross_up' ? 'Gross-Up' : 'Direct +Fee'})</span>
          <strong>+$${formatExactDecimal(activePaypal.feeAmountUsd, 4)} USD</strong>
        </div>
        ${renderStepPills(activePaypal.rounding.steps)}
      `;
    }

    // 6. Sync Variations drawer
    this.drawer.sync(this.settings, this.rates);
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
    }, 2200);
  }
}

const mountEl = document.getElementById('app');
if (mountEl) {
  new KaraChinaApp(mountEl);
}
