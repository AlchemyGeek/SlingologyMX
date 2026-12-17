/**
 * One calculation for aircraft hours, shared by the app (Edit All Counters)
 * and the connected-app counter endpoint. Pure and import-free so the browser
 * and the edge runtime run the same code.
 *
 * Tach is the primary meter: when a reading changes Tach, Airframe, Engine and
 * Prop TT move by the same amount and any totals supplied with it are ignored.
 * When Tach is omitted or unchanged, totals stay as they are unless supplied.
 * Hobbs mirrors Tach when the aircraft tracks Tach only.
 */

export interface CounterSnapshot {
  hobbs: number | null;
  tach: number | null;
  airframe_total_time: number | null;
  engine_total_time: number | null;
  prop_total_time: number | null;
}

export type CounterKey = keyof CounterSnapshot;
export const COUNTER_KEYS: CounterKey[] = [
  "hobbs",
  "tach",
  "airframe_total_time",
  "engine_total_time",
  "prop_total_time",
];
export const TACH_DRIVEN_KEYS: CounterKey[] = ["airframe_total_time", "engine_total_time", "prop_total_time"];

export type CounterReading = Partial<Record<CounterKey, number>>;

/** Round to one decimal, the precision counters are stored and shown in. */
export const roundCounter = (n: number): number => Math.round((n + Number.EPSILON) * 10) / 10;

/** Counters after applying a reading. Never mutates `current`. */
export function applyCounterReading(
  current: CounterSnapshot,
  reading: CounterReading,
  opts: { linkHobbsToTach: boolean },
): CounterSnapshot {
  const next: CounterSnapshot = { ...current };
  const hasTach = reading.tach !== undefined && reading.tach !== null;
  const newTach = hasTach ? roundCounter(Number(reading.tach)) : null;
  const delta = hasTach ? roundCounter((newTach as number) - Number(current.tach ?? 0)) : 0;

  if (hasTach) next.tach = newTach;

  for (const key of TACH_DRIVEN_KEYS) {
    if (delta !== 0) {
      next[key] = roundCounter(Math.max(0, Number(current[key] ?? 0) + delta));
    } else if (reading[key] !== undefined && reading[key] !== null) {
      next[key] = roundCounter(Number(reading[key]));
    }
  }

  if (opts.linkHobbsToTach && hasTach) {
    next.hobbs = newTach;
  } else if (reading.hobbs !== undefined && reading.hobbs !== null) {
    next.hobbs = roundCounter(Number(reading.hobbs));
  }

  return next;
}

/** Only the counters whose value differs from `current`. */
export function changedCounters(current: CounterSnapshot, next: CounterSnapshot): CounterReading {
  const out: CounterReading = {};
  for (const key of COUNTER_KEYS) {
    const value = next[key];
    if (value !== null && value !== undefined && value !== current[key]) out[key] = value;
  }
  return out;
}
