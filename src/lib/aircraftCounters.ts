/**
 * Tach-driven counter model.
 *
 * Tach is the master meter. Airframe, Engine and Prop TT advance 1:1 with Tach.
 * Airframe TT never resets; Engine/Prop TT restart from a starting value after
 * an overhaul or replacement recorded at a given Tach reading.
 * When Hobbs is linked to Tach it is hidden and mirrors Tach.
 */

import {
  applyCounterReading,
  roundCounter,
  type CounterSnapshot,
} from "../../supabase/functions/_shared/tachCounters";

export {
  applyCounterReading,
  changedCounters,
  roundCounter,
  COUNTER_KEYS,
  TACH_DRIVEN_KEYS,
  type CounterSnapshot,
  type CounterKey,
  type CounterReading,
} from "../../supabase/functions/_shared/tachCounters";

const round1 = roundCounter;

/** Component time at `tach` for a component installed at `installTach` with `startHours`. */
export function componentTimeFromTach(tach: number, installTach: number, startHours: number): number {
  return round1(Math.max(0, startHours + (tach - installTach)));
}

/**
 * Given current counters and a new Tach reading, derive Airframe/Engine/Prop TT
 * by applying the Tach delta. Hobbs mirrors Tach when linked.
 */
export function deriveFromTach(
  current: CounterSnapshot,
  newTach: number,
  opts: { linkHobbsToTach: boolean; newHobbs?: number | null },
): CounterSnapshot {
  return applyCounterReading(
    current,
    { tach: newTach, ...(opts.newHobbs != null ? { hobbs: opts.newHobbs } : {}) },
    { linkHobbsToTach: opts.linkHobbsToTach },
  );
}

/** Counter-type options shown in pickers; Hobbs is hidden when linked to Tach. */
export function visibleCounterTypes<T extends string>(all: readonly T[], linkHobbsToTach: boolean): T[] {
  return all.filter((t) => !(linkHobbsToTach && t === "Hobbs")) as T[];
}
