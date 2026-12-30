export interface TierSliderOption {
  id: string;
  label: string;
  markupPhp: number;
}

export type TierSliderTone = 'wise' | 'paypal';

/**
 * Tactile GPU-accelerated sliding segmented switch for stepping cleanly between
 * markup tiers (+₱300, +₱500, +₱1,000, plus any custom tiers).
 */
export class TierSliderSwitch {
  public readonly el: HTMLDivElement;
  private thumbEl: HTMLSpanElement;
  private buttons: HTMLButtonElement[] = [];
  private options: TierSliderOption[] = [];
  private activeId = '';
  private lastSignature = '';

  constructor(
    private tone: TierSliderTone,
    ariaLabel: string,
    private onSelect: (id: string, direction: 1 | -1 | 0) => void
  ) {
    this.el = document.createElement('div');
    this.el.className = `tier-slider tier-slider-${tone}`;
    this.el.setAttribute('role', 'tablist');
    this.el.setAttribute('aria-label', ariaLabel);

    this.thumbEl = document.createElement('span');
    this.thumbEl.className = 'tier-slider-thumb';
    this.thumbEl.setAttribute('aria-hidden', 'true');
    this.el.appendChild(this.thumbEl);
  }

  public sync(options: TierSliderOption[], activeId: string): void {
    const sig = options.map((o) => `${o.id}:${o.markupPhp}:${o.label}`).join('|');
    this.options = options;

    if (sig !== this.lastSignature) {
      this.lastSignature = sig;
      this.rebuild(options);
    }

    const activeIdx = Math.max(
      0,
      options.findIndex((o) => o.id === activeId)
    );
    this.activeId = options[activeIdx]?.id ?? '';
    this.el.style.setProperty('--count', String(Math.max(1, options.length)));
    this.el.style.setProperty('--active-idx', String(activeIdx));

    this.buttons.forEach((btn, idx) => {
      const isSelected = idx === activeIdx;
      btn.classList.toggle('is-active', isSelected);
      btn.setAttribute('aria-selected', String(isSelected));
      btn.tabIndex = isSelected ? 0 : -1;
    });
  }

  private rebuild(options: TierSliderOption[]): void {
    // Keep the persistent thumb node so CSS transitions survive option updates
    for (const btn of this.buttons) {
      btn.remove();
    }
    this.buttons = [];

    options.forEach((opt, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'tier-slider-btn';
      btn.setAttribute('role', 'tab');
      btn.dataset.tierId = opt.id;
      btn.title = `${opt.label} (+₱${opt.markupPhp.toLocaleString('en-US')})`;
      btn.innerHTML = `<span class="tier-slider-amount">+₱${opt.markupPhp.toLocaleString('en-US')}</span>`;

      btn.addEventListener('click', () => {
        if (opt.id === this.activeId) return;
        const prevIdx = this.options.findIndex((o) => o.id === this.activeId);
        const dir: 1 | -1 | 0 = prevIdx === -1 ? 0 : idx > prevIdx ? 1 : -1;
        this.onSelect(opt.id, dir);
      });

      btn.addEventListener('keydown', (e) => {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        e.preventDefault();
        const nextIdx =
          e.key === 'ArrowRight'
            ? (idx + 1) % this.options.length
            : (idx - 1 + this.options.length) % this.options.length;
        const nextOpt = this.options[nextIdx];
        if (nextOpt && nextOpt.id !== this.activeId) {
          const dir: 1 | -1 = e.key === 'ArrowRight' ? 1 : -1;
          this.onSelect(nextOpt.id, dir);
          this.buttons[nextIdx]?.focus();
        }
      });

      this.buttons.push(btn);
      this.el.appendChild(btn);
    });
  }

  public getTone(): TierSliderTone {
    return this.tone;
  }
}
