export type MagnitudeTier = 'tens' | 'hundreds' | 'thousands';

export type RoundingPlace =
  | 'normalize'
  | 'hundredths'
  | 'tenths'
  | 'ones'
  | 'thousands_ceil';

export type RoundingAction =
  | 'round_up'
  | 'floor_hold'
  | 'truncate'
  | 'always_ceil'
  | 'unchanged';

export interface RoundingStep {
  place: RoundingPlace;
  code: string;
  label: string;
  before: string;
  after: string;
  inspectedDigit: number;
  /** Zero-based character index inside `before` where the caliper locks */
  highlightIndex: number;
  /** Number of characters spanned by the caliper bracket */
  highlightLength: number;
  action: RoundingAction;
  delta: number;
  ruleNote: string;
}

export interface RoundingResult {
  original: number;
  normalizedOriginal: number;
  final: number;
  delta: number;
  tier: MagnitudeTier;
  tierLabel: string;
  steps: RoundingStep[];
}

export function formatCentsPlain(cents: number): string {
  const safe = Math.max(0, Math.round(cents));
  const whole = Math.floor(safe / 100);
  const frac = safe % 100;
  return `${whole}.${String(frac).padStart(2, '0')}`;
}

export function formatExactDecimal(value: number, maxDecimals = 4): string {
  if (!Number.isFinite(value)) return '0.00';
  const fixed = value.toFixed(maxDecimals);
  // Keep at least 2 decimal places, trim trailing zeros beyond 2
  const [intPart, decPart = '00'] = fixed.split('.');
  const trimmed = decPart.replace(/0+$/, '');
  const finalDec = trimmed.length < 2 ? decPart.slice(0, 2) : trimmed;
  return `${intPart}.${finalDec}`;
}

/**
 * 3-tier floor-safe cascading rounding engine:
 *  - Step 1 (0.0X hundredths): digit >= 5 carries +0.10; < 5 truncates hundredths.
 *  - Step 2 (0.X0 tenths):     digit >= 5 carries +1.00; < 5 holds whole unit.
 *  - Step 3 (Magnitude-aware):
 *      * Tens (< 100):       stops at whole unit (e.g. 16.46 -> 17, 16.44 -> 16)
 *      * Hundreds (100-999): ones >= 5 rounds up to nearest 10; < 5 holds floor-safe
 *                            (e.g. 145.45 -> 150, 144.45 -> 150, 144.44 -> 144)
 *      * Thousands (>=1000): always rounds up to the next 100
 *                            (e.g. 1238 -> 1300, 1201 -> 1300, 1200 -> 1200)
 */
export function cascadeRound(rawValue: number): RoundingResult {
  if (!Number.isFinite(rawValue) || rawValue <= 0) {
    return {
      original: 0,
      normalizedOriginal: 0,
      final: 0,
      delta: 0,
      tier: 'tens',
      tierLabel: 'Under 100 · Whole Unit',
      steps: [],
    };
  }

  const tier: MagnitudeTier =
    rawValue >= 1000 ? 'thousands' : rawValue >= 100 ? 'hundreds' : 'tens';

  const tierLabel =
    tier === 'thousands'
      ? 'Thousands (≥ 1,000) · Always Ceil ×100'
      : tier === 'hundreds'
        ? 'Hundreds (100–999) · Cascade 0X.00'
        : 'Tens (< 100) · Cascade to Whole Unit';

  const steps: RoundingStep[] = [];
  const rawCentsExact = rawValue * 100;
  let cents = Math.round(rawCentsExact);
  const normalizedOriginal = cents / 100;

  // Step 0: Show sub-cent normalization transparently if raw FX had > 2 decimals
  if (Math.abs(rawCentsExact - cents) > 1e-6) {
    const beforeStr = formatExactDecimal(rawValue, 4);
    const afterStr = formatCentsPlain(cents);
    const dotIdx = beforeStr.indexOf('.');
    const subCentDigit = Number(beforeStr[dotIdx + 3] ?? 0);
    steps.push({
      place: 'normalize',
      code: '0.00X',
      label: 'Sub-cent precision',
      before: beforeStr,
      after: afterStr,
      inspectedDigit: subCentDigit,
      highlightIndex: dotIdx + 3,
      highlightLength: Math.max(1, beforeStr.length - (dotIdx + 3)),
      action: cents > rawCentsExact ? 'round_up' : 'truncate',
      delta: Number((normalizedOriginal - rawValue).toFixed(6)),
      ruleNote: `FX precision → ${afterStr}`,
    });
  }

  // Step 1: Hundredths place (0.0X)
  {
    const beforeStr = formatCentsPlain(cents);
    const hundredths = cents % 10;
    const prevCents = cents;
    let action: RoundingAction = 'unchanged';
    let ruleNote = '0 → already aligned';

    if (hundredths >= 5) {
      cents = cents + (10 - hundredths);
      action = 'round_up';
      ruleNote = `${hundredths} ≥ 5 → carry +0.10`;
    } else if (hundredths > 0) {
      cents = cents - hundredths;
      action = 'truncate';
      ruleNote = `${hundredths} < 5 → drop to .${String(Math.floor((cents % 100) / 10))}0`;
    }

    const afterStr = formatCentsPlain(cents);
    steps.push({
      place: 'hundredths',
      code: '0.0X',
      label: 'Hundredths digit',
      before: beforeStr,
      after: afterStr,
      inspectedDigit: hundredths,
      highlightIndex: beforeStr.length - 1,
      highlightLength: 1,
      action,
      delta: Number(((cents - prevCents) / 100).toFixed(2)),
      ruleNote,
    });
  }

  // Step 2: Tenths place (0.X0)
  {
    const beforeStr = formatCentsPlain(cents);
    const tenths = Math.floor((cents % 100) / 10);
    const prevCents = cents;
    let action: RoundingAction = 'unchanged';
    let ruleNote = '0 → whole unit aligned';

    if (tenths >= 5) {
      cents = cents + (100 - tenths * 10);
      action = 'round_up';
      ruleNote = `${tenths} ≥ 5 → carry +1.00`;
    } else if (tenths > 0) {
      cents = cents - tenths * 10;
      action = 'floor_hold';
      ruleNote = `${tenths} < 5 → hold whole unit`;
    }

    const afterStr = formatCentsPlain(cents);
    steps.push({
      place: 'tenths',
      code: '0.X0',
      label: 'Tenths digit',
      before: beforeStr,
      after: afterStr,
      inspectedDigit: tenths,
      highlightIndex: beforeStr.length - 2,
      highlightLength: 1,
      action,
      delta: Number(((cents - prevCents) / 100).toFixed(2)),
      ruleNote,
    });
  }

  // Step 3: Magnitude-specific whole-number rounding
  if (tier === 'tens') {
    const beforeStr = formatCentsPlain(cents);
    const whole = Math.round(cents / 100);
    const dotIdx = beforeStr.indexOf('.');
    steps.push({
      place: 'ones',
      code: '0X.00',
      label: 'Tens tier lock',
      before: beforeStr,
      after: beforeStr,
      inspectedDigit: whole % 10,
      highlightIndex: dotIdx - 1,
      highlightLength: 1,
      action: 'floor_hold',
      delta: 0,
      ruleNote: `Under 100 → lock at ${whole}`,
    });
  } else if (tier === 'hundreds') {
    const beforeStr = formatCentsPlain(cents);
    const whole = Math.round(cents / 100);
    const ones = whole % 10;
    const prevCents = cents;
    let action: RoundingAction = 'unchanged';
    let ruleNote = '0 → already nearest 10';

    if (ones >= 5) {
      cents = (whole + (10 - ones)) * 100;
      action = 'round_up';
      ruleNote = `${ones} ≥ 5 → round up to ${cents / 100}`;
    } else if (ones > 0) {
      action = 'floor_hold';
      ruleNote = `${ones} < 5 → floor-safe hold at ${whole}`;
    }

    const afterStr = formatCentsPlain(cents);
    const dotIdx = beforeStr.indexOf('.');
    steps.push({
      place: 'ones',
      code: '0X.00',
      label: 'Ones digit (hundreds tier)',
      before: beforeStr,
      after: afterStr,
      inspectedDigit: ones,
      highlightIndex: dotIdx - 1,
      highlightLength: 1,
      action,
      delta: Number(((cents - prevCents) / 100).toFixed(2)),
      ruleNote,
    });
  } else {
    // Thousands tier: always round up to next 100 (e.g. 1238 -> 1300, 1200 -> 1200)
    const beforeStr = formatCentsPlain(cents);
    const prevCents = cents;
    const targetHundred =
      Math.abs(rawValue % 100) < 1e-9
        ? Math.round(rawValue)
        : Math.ceil(rawValue / 100) * 100;
    const nextCents = Math.max(cents, targetHundred * 100);
    const rem = Math.round(prevCents / 100) % 100;
    const changed = nextCents !== prevCents;
    cents = nextCents;

    const afterStr = formatCentsPlain(cents);
    const dotIdx = beforeStr.indexOf('.');
    steps.push({
      place: 'thousands_ceil',
      code: 'XX00',
      label: 'Thousands ceil to ×100',
      before: beforeStr,
      after: afterStr,
      inspectedDigit: rem,
      highlightIndex: Math.max(0, dotIdx - 2),
      highlightLength: 2,
      action: changed ? 'always_ceil' : 'unchanged',
      delta: Number(((cents - prevCents) / 100).toFixed(2)),
      ruleNote: changed
        ? `≥ 1,000 → always round up to ${targetHundred}`
        : `Exact hundred → keep ${targetHundred}`,
    });
  }

  const final = cents / 100;
  return {
    original: rawValue,
    normalizedOriginal,
    final,
    delta: Number((final - rawValue).toFixed(4)),
    tier,
    tierLabel,
    steps,
  };
}
