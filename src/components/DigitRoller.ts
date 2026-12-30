export type HighlightKind = 'carry' | 'hold' | 'ceil' | 'final' | null;

export interface DigitHighlight {
  start: number;
  length: number;
  kind: HighlightKind;
}

const DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];

/**
 * GPU-accelerated vertical odometer digit drum component.
 * Preserves DOM nodes across value transitions so individual digits smoothly roll
 * along their 0-9 reel without layout shifts or flashing.
 */
export class DigitRoller {
  public readonly el: HTMLSpanElement;
  private slots: Array<{
    slot: HTMLSpanElement;
    isNumeric: boolean;
    reel?: HTMLSpanElement;
    char: string;
  }> = [];
  private currentText = '';

  constructor(initialText = '0.00') {
    this.el = document.createElement('span');
    this.el.className = 'digit-roller';
    this.el.setAttribute('aria-live', 'polite');
    this.setValue(initialText);
  }

  private createSlot(char: string) {
    const slot = document.createElement('span');
    const isNumeric = char >= '0' && char <= '9';
    slot.className = isNumeric ? 'digit-slot is-numeric' : 'digit-slot is-static';

    if (isNumeric) {
      const reel = document.createElement('span');
      reel.className = 'digit-reel';
      reel.style.setProperty('--digit', char);

      for (const d of DIGITS) {
        const face = document.createElement('span');
        face.className = 'digit-face';
        face.textContent = d;
        reel.appendChild(face);
      }

      slot.appendChild(reel);
      return { slot, isNumeric: true, reel, char };
    }

    slot.textContent = char;
    return { slot, isNumeric: false, char };
  }

  private rebuild(text: string): void {
    this.el.innerHTML = '';
    this.slots = [];
    for (let i = 0; i < text.length; i++) {
      const item = this.createSlot(text[i]!);
      this.slots.push(item);
      this.el.appendChild(item.slot);
    }
  }

  public setValue(text: string, highlight?: DigitHighlight | null): void {
    const needsRebuild =
      text.length !== this.slots.length ||
      this.slots.some((slotItem, idx) => {
        const ch = text[idx]!;
        const isNum = ch >= '0' && ch <= '9';
        return isNum !== slotItem.isNumeric || (!isNum && ch !== slotItem.char);
      });

    if (needsRebuild) {
      // Preserve previous digit positions from the right when length changes (e.g. 99.50 -> 100.00)
      const prevDigits = this.currentText;
      this.rebuild(text);

      // Briefly initialize to old right-aligned digits and roll to new ones on next frame
      if (prevDigits.length > 0 && prevDigits !== text) {
        const offset = text.length - prevDigits.length;
        this.slots.forEach((slotItem, idx) => {
          if (slotItem.isNumeric && slotItem.reel) {
            const prevIdx = idx - offset;
            const prevCh = prevIdx >= 0 && prevIdx < prevDigits.length ? prevDigits[prevIdx] : '0';
            const startDigit = prevCh && prevCh >= '0' && prevCh <= '9' ? prevCh : '0';
            slotItem.reel.style.transition = 'none';
            slotItem.reel.style.setProperty('--digit', startDigit);
          }
        });
        // Force reflow once, then animate to target digits
        void this.el.offsetHeight;
        this.slots.forEach((slotItem, idx) => {
          if (slotItem.isNumeric && slotItem.reel) {
            slotItem.reel.style.transition = '';
            slotItem.reel.style.setProperty('--digit', text[idx]!);
            slotItem.char = text[idx]!;
          }
        });
      }
    } else {
      this.slots.forEach((slotItem, idx) => {
        const ch = text[idx]!;
        if (slotItem.isNumeric && slotItem.reel && slotItem.char !== ch) {
          slotItem.reel.style.setProperty('--digit', ch);
          slotItem.char = ch;
        }
      });
    }

    this.currentText = text;
    this.el.setAttribute('aria-label', text);
    this.applyHighlight(highlight ?? null);
  }

  public applyHighlight(highlight: DigitHighlight | null): void {
    this.slots.forEach((slotItem, idx) => {
      slotItem.slot.classList.remove(
        'is-target-carry',
        'is-target-hold',
        'is-target-ceil',
        'is-settled-final'
      );

      if (!highlight || !highlight.kind) return;

      if (highlight.kind === 'final') {
        slotItem.slot.classList.add('is-settled-final');
        return;
      }

      if (idx >= highlight.start && idx < highlight.start + highlight.length) {
        if (highlight.kind === 'carry') {
          slotItem.slot.classList.add('is-target-carry');
        } else if (highlight.kind === 'hold') {
          slotItem.slot.classList.add('is-target-hold');
        } else if (highlight.kind === 'ceil') {
          slotItem.slot.classList.add('is-target-ceil');
        }
      }
    });
  }
}

export function formatNumberWithCommas(value: number, decimals = 2): string {
  if (!Number.isFinite(value)) return '0.00';
  return value.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}
