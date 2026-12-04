export const USAGE_SLIDER_MIN = 5;
export const USAGE_SLIDER_MAX = 500;
export const USAGE_SLIDER_STEP = 5;

/** Round hours/year to the slider step and clamp to the slider range. */
export function snapHoursPerYear(hours: number): number {
  if (!Number.isFinite(hours) || hours <= 0) return USAGE_SLIDER_MIN;
  const snapped = Math.round(hours / USAGE_SLIDER_STEP) * USAGE_SLIDER_STEP;
  return Math.min(USAGE_SLIDER_MAX, Math.max(USAGE_SLIDER_MIN, snapped));
}

/** Convert a daily usage rate to annual hours (365 days). */
export function dailyRateToHoursPerYear(ratePerDay: number): number {
  return ratePerDay * 365;
}

/** Hours flown over the forecast period for a given annual rate. */
export function hoursForPeriod(hoursPerYear: number, forecastMonths: number): number {
  return Math.round(((hoursPerYear / 12) * forecastMonths) * 10) / 10;
}
