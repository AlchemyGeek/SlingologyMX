# Tach countdowns on the homepage counter tile

## Goal
Use the empty space in the homepage Tach tile to show every active reminder that counts down on Tach, with how many hours are left and a visual sense of how close each one is.

## What you will see
```text
+--------------------------------------------------------------------+
| TACH  [Primary]                 | COMING UP ON TACH (7)        [/] |
| 412.6 hrs                       | Oil change         3.4 hrs left  |
| Owner: 88.2 hrs                 | [##############------]  @ 416.0  |
|                                 | 50 hr inspection  12.4 hrs left  |
|                                 | [#########-----------]  @ 425.0  |
|                                 | Spark plugs       37.4 hrs left  |
|                                 | [####----------------]  @ 450.0  |
|                                 | Show 4 more                      |
+--------------------------------------------------------------------+
```
- A "Coming up on Tach" list sits beside the Tach reading on wide screens and below it on phones.
- Only active (not completed) reminders whose counter is Tach are listed, nearest first.
- Each row shows the reminder name, hours left, the Tach reading it is due at, and a bar that fills as the due point approaches.
- Colors follow the existing reminder rules: normal while far away, amber once inside that reminder's own alert window, red with "X hrs overdue" once past due.
- Clicking a row opens that reminder in Notifications.
- With no Tach reminders, the area shows a quiet "No Tach countdowns" line instead of empty space.
- If Hobbs is shown, it keeps its place next to Tach and the list goes underneath both readings across the full width.

## When there are many countdowns
- The tile shows the nearest ones only: 3 on phones, 4 on wider screens. Overdue and alerting items always sort first, so nothing urgent is hidden.
- A "Show N more" link expands the list inside the tile into a scrollable area with a fixed maximum height, so the tile never pushes the rest of the page far down. "Show less" collapses it.
- The heading always carries the total count, with a small red or amber count when items are overdue or alerting.
- Long reminder names are cut to one line with the full name on hover or tap.

## Out of scope
- Reminders tied to Hobbs, Airframe TT, Engine TT or Prop TT stay out of the tile, as chosen.
- No change to how reminders are created, completed or alerted.

## Optional ideas
- Show the estimated date each countdown will be reached, using recent flying pace from the Timeline.
- Add the same list for Engine TT and Prop TT in the smaller component row later.

## Technical details
- New pure helper `src/lib/tachCountdowns.ts`: takes counter notifications and current Tach, keeps `counter_type === "Tach"` and not completed, computes `remaining = initial_counter_value - tach`, status (`overdue` / `alert` when `remaining <= (alert_hours ?? 10)` / `ok`), bar fill, and sorts ascending by remaining. Unit tests beside the existing lib tests cover filtering, sorting, status thresholds and the bar clamp.
- Bar fill uses a shared scale so rows are comparable: `fill = clamp(1 - remaining / horizon)`, where horizon is the larger of 50 hrs and the furthest listed countdown. Overdue rows are full. First implementation step: check whether the notification row carries a starting reading; if it does, use per-reminder progress instead.
- New `src/components/TachCountdownList.tsx` renders the rows, the visible limit by breakpoint, and the expand/collapse region (`max-h` with `overflow-y-auto`).
- `AircraftCountersDisplay.tsx`: the primary card becomes a two-column layout from `lg` up (reading left, list right) and stacked below that; with Hobbs visible the list spans a full-width second row. Accepts `tachCountdowns` and `onOpenNotification`.
- `Dashboard.tsx`: reuse the active-notifications fetch that already drives sidebar alerts (confirm it selects `id`, `description`, `counter_type`, `initial_counter_value`, `alert_hours` and filters by the selected aircraft; extend the select if not). Refetch when the aircraft changes and after reminder edits. Row click calls the existing `setFocusRecord({ view: "notifications", id })` and switches to the notifications view.
- Verify in the preview at phone (505px) and desktop widths with 0, 2 and 8+ Tach reminders.
