# Outlook usage slider

## What changes
- In Insights → Outlook, the Usage control becomes a slider from 5 to 500 hours per year, in steps of 5.
- When the page opens, the slider starts at the hours per year worked out from the last 360 days of counter history, rounded to the nearest 5 and kept between 5 and 500.
- As you move the slider, the forecast (variable costs, hours-based reserves, scheduled maintenance by hours, cost per hour) updates right away. You don't need to press Apply.
- The current value shows next to the slider, e.g. "120 hrs/year (≈10 hrs/month)". The label shows whether it's the auto value or your own.
- A "Reset to auto" link puts the slider back to the calculated value.
- When there isn't enough history, the slider starts at 5 and a note says so.
- The forecast period scales the hours (e.g. 120/year over 6 months = 60 hours).

## Technical details
- OutlookInsight.tsx: swap the manual-hours popover and Input for the shadcn Slider (min 5, max 500, step 5).
- Auto value: calculateUsageRate(log, 360); hours per year = rate × 365, rounded to 5 and clamped.
- State: autoHoursPerYear plus an optional override. The effective hoursPerMonth = hrs/yr ÷ 12 feeds the existing usageProjection, so the downstream calculations stay as they are.
- Debounce the slider input by about 250 ms before the costs are recalculated.
- The assumptions list shows hrs/year and where the value came from (auto or set by you).
- Add a small test for rounding/clamping and converting to the forecast period.
