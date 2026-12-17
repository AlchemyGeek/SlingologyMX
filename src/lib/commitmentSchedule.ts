import { addDays, addMonths, differenceInCalendarDays, differenceInCalendarMonths, startOfDay } from "date-fns";

/**
 * The one schedule for repeating Commitments. Reminders, past (backfilled)
 * transactions and Outlook all read their dates from here, and the database's
 * generate_commitment_transactions function applies the same rule:
 *
 *   occurrence n = first date + n steps, always counted from the first date
 *
 * so a Commitment that starts on the 31st falls on the last day of shorter
 * months and returns to the 31st afterwards. Standalone reminders keep their
 * own recurrence in src/lib/recurrence.ts.
 */

type Step = { unit: "days" | "months"; size: number };

const STEPS: Record<string, Step> = {
  Weekly: { unit: "days", size: 7 },
  // For Commitments, Bi-Monthly means every two weeks.
  "Bi-Monthly": { unit: "days", size: 14 },
  Monthly: { unit: "months", size: 1 },
  Quarterly: { unit: "months", size: 3 },
  "Semi-Annual": { unit: "months", size: 6 },
  Yearly: { unit: "months", size: 12 },
};

export function isRepeatingCommitment(recurrence: string | null | undefined): boolean {
  return !!recurrence && recurrence in STEPS;
}

/** The n-th occurrence (0 = the first date). */
export function commitmentOccurrence(firstDate: Date, recurrence: string | null | undefined, index: number): Date {
  const first = startOfDay(firstDate);
  const step = recurrence ? STEPS[recurrence] : undefined;
  if (!step || index <= 0) return first;
  return step.unit === "days" ? addDays(first, step.size * index) : addMonths(first, step.size * index);
}

/** Index of the first occurrence on or after `date`. */
function firstIndexOnOrAfter(first: Date, recurrence: string, date: Date): number {
  const step = STEPS[recurrence];
  if (date <= first) return 0;
  let index =
    step.unit === "days"
      ? Math.floor(differenceInCalendarDays(date, first) / step.size)
      : Math.max(0, Math.floor(differenceInCalendarMonths(date, first) / step.size) - 1);
  while (commitmentOccurrence(first, recurrence, index) < date) index++;
  return index;
}

export interface OccurrenceWindow {
  /** First day included. */
  from: Date;
  /** Last day included. */
  to: Date;
  /** The Commitment's final date; nothing falls after it. */
  finalDate?: Date | null;
}

/** Every occurrence from `from` to `to`, both included, oldest first. */
export function commitmentOccurrencesBetween(
  firstDate: Date,
  recurrence: string | null | undefined,
  window: OccurrenceWindow,
): Date[] {
  const first = startOfDay(firstDate);
  const from = startOfDay(window.from);
  let to = startOfDay(window.to);
  if (window.finalDate) {
    const final = startOfDay(window.finalDate);
    if (final < to) to = final;
  }
  if (to < from) return [];

  if (!isRepeatingCommitment(recurrence)) {
    return first >= from && first <= to ? [first] : [];
  }

  const dates: Date[] = [];
  for (let index = firstIndexOnOrAfter(first, recurrence as string, from); ; index++) {
    const date = commitmentOccurrence(first, recurrence, index);
    if (date > to) break;
    dates.push(date);
  }
  return dates;
}

/** The first occurrence on or after `onOrAfter`, or null once past the final date. */
export function nextCommitmentOccurrence(
  firstDate: Date,
  recurrence: string | null | undefined,
  onOrAfter: Date,
  finalDate?: Date | null,
): Date | null {
  const first = startOfDay(firstDate);
  const from = startOfDay(onOrAfter);
  let next: Date;
  if (!isRepeatingCommitment(recurrence)) {
    // A one-off Commitment keeps its single date, as before.
    next = first;
  } else {
    next = commitmentOccurrence(first, recurrence, firstIndexOnOrAfter(first, recurrence as string, from));
  }
  if (finalDate && next > startOfDay(finalDate)) return null;
  return next;
}

/** Whether `date` is one of the Commitment's occurrences. */
export function isCommitmentDueOn(
  firstDate: Date,
  recurrence: string | null | undefined,
  date: Date,
  finalDate?: Date | null,
): boolean {
  return commitmentOccurrencesBetween(firstDate, recurrence, { from: date, to: date, finalDate }).length === 1;
}
