import { cascadeRound, formatExactDecimal, type RoundingResult, type RoundingStep } from '../core/rounding';
import { DigitRoller, type HighlightKind } from './DigitRoller';

export interface TheaterSourceOption {
  id: string;
  label: string;
  currencyPrefix: string;
  rounding: RoundingResult;
}

export type MotionSpeed = 'cinematic' | 'snappy' | 'instant';

/**
 * Interactive "Rounding Proof Theater" that choreographs the 3-tier cascading
 * rounding sequence right-to-left (0.0X -> 0.X0 -> 0X.00 / XX00) with live caliper
 * focus, rolling digit drums, step scrubbing, and a built-in sandbox tester.
 */
export class RoundingTheater {
  public readonly el: HTMLElement;
  private roller: DigitRoller;
  private prefixEl!: HTMLSpanElement;
  private calloutCodeEl!: HTMLSpanElement;
  private calloutNoteEl!: HTMLSpanElement;
  private origValEl!: HTMLElement;
  private finalValEl!: HTMLElement;
  private phpEqRowEl!: HTMLElement;
  private phpEqValEl!: HTMLElement;
  private deltaValEl!: HTMLElement;
  private tierBadgeEl!: HTMLSpanElement;
  private sourcesEl!: HTMLDivElement;
  private timelineEl!: HTMLDivElement;
  private sandboxInputEl!: HTMLInputElement;

  private sources: TheaterSourceOption[] = [];
  private selectedSourceId = 'wise-300';
  private sandboxValue: number | null = null;
  private usdToPhpRate = 58.2;
  private activeRounding: RoundingResult = cascadeRound(145.45);
  private activePrefix = '$';
  private timers: number[] = [];
  private activeStepIdx = -1;
  private speed: MotionSpeed = 'cinematic';
  private lastPlayedKey = '';

  constructor(private onSourceSelect?: (sourceId: string) => void) {
    this.roller = new DigitRoller('0.00');
    this.el = document.createElement('section');
    this.el.className = 'channel-section';
    this.el.id = 'rounding-theater-section';
    this.buildShell();
  }

  private buildShell(): void {
    this.el.innerHTML = `
      <div class="section-bar">
        <div class="section-title-wrap">
          <span class="section-kicker proof" aria-hidden="true"></span>
          <h2 class="section-heading">Rounding Proof Theater</h2>
        </div>
        <span class="section-rule-note" id="theater-tier-badge">0.0X → 0.X0 → 0X.00</span>
      </div>

      <div class="theater-slip">
        <div class="theater-toolbar">
          <div class="theater-sources" id="theater-sources"></div>
          <div style="display:flex;align-items:center;gap:0.4rem;">
            <button type="button" class="tool-btn" id="theater-replay-btn" title="Replay step-by-step derivation (Shortcut: R)">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square">
                <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                <path d="M3 3v5h5" />
              </svg>
              Replay Steps
            </button>
          </div>
        </div>

        <div class="theater-stage">
          <div class="theater-readout-wrap">
            <div class="theater-drum-stage">
              <span class="micro-label">Live Cascading Derivation</span>
              <div class="theater-main-figure">
                <span class="theater-prefix" id="theater-prefix">$</span>
                <span id="theater-roller-mount"></span>
              </div>
              <div class="theater-callout" aria-live="polite">
                <span class="callout-code is-done" id="theater-callout-code">FINAL</span>
                <span class="callout-note" id="theater-callout-note">Ready</span>
              </div>
            </div>

            <div class="theater-proof-summary">
              <div class="proof-pair">
                <span>Original Exact</span>
                <strong id="theater-orig-val">$0.00</strong>
              </div>
              <div class="proof-pair">
                <span>Rounded Output</span>
                <strong id="theater-final-val">$0.00</strong>
              </div>
              <div class="proof-pair" id="theater-php-eq-row">
                <span>In PHP (Live)</span>
                <strong id="theater-php-eq-val">≈ ₱0.00</strong>
              </div>
              <div class="proof-pair">
                <span>Rounding Delta</span>
                <strong id="theater-delta-val">+$0.00</strong>
              </div>
            </div>
          </div>

          <div class="step-timeline" id="theater-timeline"></div>

          <div class="sandbox-bar">
            <div class="sandbox-presets">
              <span class="micro-label">Test Any Rule:</span>
              <button type="button" class="chip-btn" data-sandbox="16.46">16.46 → 17</button>
              <button type="button" class="chip-btn" data-sandbox="16.44">16.44 → 16</button>
              <button type="button" class="chip-btn" data-sandbox="145.45">145.45 → 150</button>
              <button type="button" class="chip-btn" data-sandbox="144.44">144.44 → 144</button>
              <button type="button" class="chip-btn" data-sandbox="1238">1238 → 1300</button>
            </div>
            <div class="sandbox-input-group">
              <label for="theater-sandbox-input" class="micro-label">Custom</label>
              <input
                id="theater-sandbox-input"
                type="number"
                step="0.01"
                min="0"
                placeholder="e.g. 145.45"
                class="sandbox-input"
              />
              <button type="button" class="tool-btn" id="theater-sandbox-run" style="height:30px;padding:0 0.6rem;">
                Run
              </button>
            </div>
          </div>
        </div>
      </div>
    `;

    this.prefixEl = this.el.querySelector('#theater-prefix')!;
    this.calloutCodeEl = this.el.querySelector('#theater-callout-code')!;
    this.calloutNoteEl = this.el.querySelector('#theater-callout-note')!;
    this.origValEl = this.el.querySelector('#theater-orig-val')!;
    this.finalValEl = this.el.querySelector('#theater-final-val')!;
    this.phpEqRowEl = this.el.querySelector('#theater-php-eq-row')!;
    this.phpEqValEl = this.el.querySelector('#theater-php-eq-val')!;
    this.deltaValEl = this.el.querySelector('#theater-delta-val')!;
    this.tierBadgeEl = this.el.querySelector('#theater-tier-badge')!;
    this.sourcesEl = this.el.querySelector('#theater-sources')!;
    this.timelineEl = this.el.querySelector('#theater-timeline')!;
    this.sandboxInputEl = this.el.querySelector('#theater-sandbox-input')!;

    const mount = this.el.querySelector('#theater-roller-mount')!;
    mount.appendChild(this.roller.el);

    this.el.querySelector('#theater-replay-btn')!.addEventListener('click', () => {
      this.playSequence(true);
    });

    this.el.querySelectorAll<HTMLButtonElement>('[data-sandbox]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = Number(btn.dataset.sandbox);
        if (Number.isFinite(val)) {
          this.sandboxInputEl.value = String(val);
          this.inspectSandboxValue(val);
        }
      });
    });

    const runSandbox = () => {
      const val = Number(this.sandboxInputEl.value);
      if (Number.isFinite(val) && val > 0) {
        this.inspectSandboxValue(val);
      }
    };

    this.el.querySelector('#theater-sandbox-run')!.addEventListener('click', runSandbox);
    this.sandboxInputEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') runSandbox();
    });
  }

  public setMotionSpeed(speed: MotionSpeed): void {
    this.speed = speed;
  }

  public getSelectedSourceId(): string {
    return this.selectedSourceId;
  }

  public selectSource(sourceId: string, scrollIntoView = false): void {
    this.sandboxValue = null;
    this.selectedSourceId = sourceId;
    this.syncActiveFromSources(true);
    this.renderSourcePills();
    if (this.onSourceSelect) this.onSourceSelect(sourceId);
    if (scrollIntoView) {
      this.el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }

  public inspectSandboxValue(value: number): void {
    this.sandboxValue = value;
    this.selectedSourceId = '__sandbox__';
    this.activePrefix = '$';
    this.activeRounding = cascadeRound(value);
    this.renderSourcePills();
    this.renderMetaAndTimeline();
    this.playSequence(true);
  }

  public updateSources(sources: TheaterSourceOption[], usdToPhpRate?: number): void {
    if (typeof usdToPhpRate === 'number' && usdToPhpRate > 0) {
      this.usdToPhpRate = usdToPhpRate;
    }
    this.sources = sources;
    if (
      this.selectedSourceId !== '__sandbox__' &&
      !sources.some((s) => s.id === this.selectedSourceId)
    ) {
      this.selectedSourceId = sources[0]?.id ?? '';
    }
    this.renderSourcePills();
    if (this.sandboxValue === null) {
      this.syncActiveFromSources(false);
    } else {
      this.renderMetaAndTimeline();
    }
  }

  private syncActiveFromSources(forceReplay: boolean): void {
    const found = this.sources.find((s) => s.id === this.selectedSourceId) ?? this.sources[0];
    if (!found) return;
    this.activePrefix = found.currencyPrefix;
    this.activeRounding = found.rounding;
    this.renderMetaAndTimeline();

    const key = `${found.id}:${found.rounding.original.toFixed(6)}`;
    if (forceReplay || key !== this.lastPlayedKey) {
      this.lastPlayedKey = key;
      this.playSequence(forceReplay);
    }
  }

  private renderSourcePills(): void {
    this.sourcesEl.innerHTML = '';
    for (const src of this.sources) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `source-pill${this.selectedSourceId === src.id ? ' is-active' : ''}`;
      btn.textContent = src.label;
      btn.addEventListener('click', () => this.selectSource(src.id, false));
      this.sourcesEl.appendChild(btn);
    }
    if (this.sandboxValue !== null) {
      const badge = document.createElement('span');
      badge.className = 'source-pill is-active';
      badge.textContent = `Sandbox: ${this.sandboxValue}`;
      this.sourcesEl.appendChild(badge);
    }
  }

  private renderMetaAndTimeline(): void {
    const r = this.activeRounding;
    this.prefixEl.textContent = this.activePrefix;
    this.tierBadgeEl.textContent = r.tierLabel;

    this.origValEl.textContent = `${this.activePrefix}${formatExactDecimal(r.original, 4)}`;
    this.finalValEl.textContent = `${this.activePrefix}${r.final.toFixed(2)}`;
    const isUsd = this.activePrefix === '$';
    this.phpEqRowEl.hidden = !isUsd;
    if (isUsd) {
      const eqPhp = r.final * this.usdToPhpRate;
      this.phpEqValEl.textContent = `≈ ₱${eqPhp.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    }
    const sign = r.delta >= 0 ? '+' : '-';
    this.deltaValEl.textContent = `${sign}${this.activePrefix}${Math.abs(r.delta).toFixed(2)}`;

    this.timelineEl.innerHTML = '';

    if (r.steps.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'step-rule-note';
      empty.textContent = 'Enter a CNY amount above zero to watch the cascading rounding trace.';
      this.timelineEl.appendChild(empty);
      return;
    }

    r.steps.forEach((step, idx) => {
      const card = document.createElement('button');
      card.type = 'button';
      const isHold = step.action === 'floor_hold' || step.action === 'unchanged';
      card.className = `step-card${isHold ? ' is-hold-step' : ''}`;
      card.dataset.stepIndex = String(idx);
      card.innerHTML = `
        <div class="step-card-head">
          <span class="step-place-code">${step.code}</span>
          <span>Step ${idx + 1}</span>
        </div>
        <div class="step-transform">${step.before} → ${step.after}</div>
        <div class="step-rule-note">${step.ruleNote}</div>
      `;
      card.addEventListener('click', () => {
        this.clearTimers();
        this.showStepInteractive(idx);
      });
      this.timelineEl.appendChild(card);
    });
  }

  private clearTimers(): void {
    for (const id of this.timers) {
      window.clearTimeout(id);
    }
    this.timers = [];
  }

  private highlightStepCard(activeIdx: number, allDone = false): void {
    this.activeStepIdx = activeIdx;
    this.timelineEl.querySelectorAll<HTMLElement>('.step-card').forEach((card, idx) => {
      card.classList.toggle('is-active', !allDone && idx === activeIdx);
      card.classList.toggle('is-done', allDone || idx < activeIdx);
    });
  }

  private kindForStep(step: RoundingStep): HighlightKind {
    if (step.action === 'always_ceil') return 'ceil';
    if (step.action === 'round_up') return 'carry';
    return 'hold';
  }

  private setCallout(code: string, note: string, tone: 'carry' | 'hold' | 'done'): void {
    this.calloutCodeEl.textContent = code;
    this.calloutNoteEl.textContent = note;
    this.calloutCodeEl.classList.remove('is-hold', 'is-done');
    if (tone === 'hold') this.calloutCodeEl.classList.add('is-hold');
    if (tone === 'done') this.calloutCodeEl.classList.add('is-done');
  }

  private showStepInteractive(idx: number): void {
    const step = this.activeRounding.steps[idx];
    if (!step) return;
    this.highlightStepCard(idx, false);
    const kind = this.kindForStep(step);
    this.roller.setValue(step.before, {
      start: step.highlightIndex,
      length: step.highlightLength,
      kind,
    });
    this.setCallout(
      step.code,
      `${step.label}: ${step.ruleNote}`,
      kind === 'hold' ? 'hold' : 'carry'
    );

    const timer = window.setTimeout(() => {
      this.roller.setValue(step.after, {
        start: Math.min(step.highlightIndex, Math.max(0, step.after.length - 1)),
        length: step.highlightLength,
        kind,
      });
    }, this.speed === 'instant' ? 0 : 240);
    this.timers.push(timer);
  }

  public playSequence(userInitiated = false): void {
    this.clearTimers();
    const r = this.activeRounding;

    if (r.steps.length === 0) {
      this.roller.setValue('0.00', null);
      this.setCallout('IDLE', 'Enter an amount to begin', 'hold');
      return;
    }

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (this.speed === 'instant' || (reducedMotion && !userInitiated)) {
      this.roller.setValue(r.final.toFixed(2), { start: 0, length: 0, kind: 'final' });
      this.highlightStepCard(r.steps.length - 1, true);
      this.setCallout(
        'FINAL',
        `${this.activePrefix}${formatExactDecimal(r.original, 4)} → ${this.activePrefix}${r.final.toFixed(2)}`,
        'done'
      );
      return;
    }

    const phaseLockMs = this.speed === 'snappy' ? 280 : 520;
    const phaseRollMs = this.speed === 'snappy' ? 320 : 560;

    // Frame 0: lock onto original unrounded value
    const firstBefore = r.steps[0]!.before;
    this.roller.setValue(firstBefore, null);
    this.highlightStepCard(-1, false);
    this.setCallout('RAW', `Original value ${this.activePrefix}${firstBefore}`, 'hold');

    let elapsed = this.speed === 'snappy' ? 220 : 380;

    r.steps.forEach((step, idx) => {
      const kind = this.kindForStep(step);
      const tone = kind === 'hold' ? 'hold' : 'carry';

      // Phase A: caliper locks onto target digit(s) on `before`
      this.timers.push(
        window.setTimeout(() => {
          this.highlightStepCard(idx, false);
          this.roller.setValue(step.before, {
            start: step.highlightIndex,
            length: step.highlightLength,
            kind,
          });
          this.setCallout(step.code, step.ruleNote, tone);
        }, elapsed)
      );
      elapsed += phaseLockMs;

      // Phase B: drums roll upward/settle to `after`
      this.timers.push(
        window.setTimeout(() => {
          this.roller.setValue(step.after, {
            start: Math.min(step.highlightIndex, Math.max(0, step.after.length - 1)),
            length: step.highlightLength,
            kind,
          });
        }, elapsed)
      );
      elapsed += phaseRollMs;
    });

    // Final settle stamp
    this.timers.push(
      window.setTimeout(() => {
        this.highlightStepCard(r.steps.length - 1, true);
        this.roller.setValue(r.final.toFixed(2), { start: 0, length: 0, kind: 'final' });
        const deltaSign = r.delta >= 0 ? '+' : '-';
        this.setCallout(
          'FINAL',
          `Settled at ${this.activePrefix}${r.final.toFixed(2)} (${deltaSign}${this.activePrefix}${Math.abs(r.delta).toFixed(2)} from raw)`,
          'done'
        );
      }, elapsed + 80)
    );
  }

  public getActiveStepIndex(): number {
    return this.activeStepIdx;
  }
}
