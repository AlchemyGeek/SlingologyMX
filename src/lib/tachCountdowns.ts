export type TachCountdownStatus = "overdue" | "alert" | "ok";

export interface TachCountdownSource {
  id: string;
  description: string;
  aircraft_id?: string | null;
  notification_basis?: string | null;
  counter_type?: string | null;
  initial_counter_value?: number | null;
  counter_step?: number | null;
  alert_hours?: number | null;
  is_completed?: boolean | null;
}

export interface TachCountdown {
  id: string;
  description: string;
  dueAt: number;
  remaining: number;
  status: TachCountdownStatus;
  /** 0..1, how close the reminder is to its due reading. */
  fill: number;
}

export const DEFAULT_ALERT_HOURS = 10;
export const MIN_HORIZON_HOURS = 50;

const round1 = (n: number) => Math.round(n * 10) / 10;
const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/**
 * Active Tach-based reminders for one aircraft, nearest first.
 * A repeating reminder fills over its own interval; a one-off reminder fills
 * on a scale shared by all one-off rows so they stay comparable.
 */
export function buildTachCountdowns(
  notifications: TachCountdownSource[],
  currentTach: number | null | undefined,
  aircraftId?: string | null,
): TachCountdown[] {
  if (typeof currentTach !== "number" || !Number.isFinite(currentTach)) return [];

  const rows = notifications
    .filter((n) => !n.is_completed)
    .filter((n) => n.counter_type === "Tach")
    .filter((n) => n.initial_counter_value !== null && n.initial_counter_value !== undefined)
    .filter((n) => !aircraftId || !n.aircraft_id || n.aircraft_id === aircraftId)
    .map((n) => ({ n, dueAt: Number(n.initial_counter_value), remaining: round1(Number(n.initial_counter_value) - currentTach) }));

  const horizon = Math.max(MIN_HORIZON_HOURS, ...rows.map((r) => r.remaining));

  return rows
    .map(({ n, dueAt, remaining }) => {
      const alertHours = n.alert_hours ?? DEFAULT_ALERT_HOURS;
      const status: TachCountdownStatus = remaining < 0 ? "overdue" : remaining <= alertHours ? "alert" : "ok";
      const scale = n.counter_step && n.counter_step > 0 ? Number(n.counter_step) : horizon;
      const fill = remaining <= 0 ? 1 : clamp01(1 - remaining / scale);
      return { id: n.id, description: n.description, dueAt, remaining, status, fill };
    })
    .sort((a, b) => a.remaining - b.remaining || a.description.localeCompare(b.description));
}

export function formatCountdownRemaining(remaining: number): string {
  if (remaining < 0) return `${Math.abs(remaining).toFixed(1)} hrs overdue`;
  if (remaining === 0) return "Due now";
  return `${remaining.toFixed(1)} hrs left`;
}
