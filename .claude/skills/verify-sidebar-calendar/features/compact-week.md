# One-week view in a short pane, and a set number of weeks

When the pane is too short for the whole month plus the start of the day list (92 px: its heading, a group label and a row), the calendar shows one week row and the day list scrolls on its own below it; above that the month stays whole, with the list scrolling on its own under it once it has 200 px and the pane scrolling as a whole before that (a six-row January 2027 stays whole in an 860 px pane and folds at 776 px; December 2026 stays whole at 776 px). The decision counts the rows of the month the window is named after, so arrows stepped by week into a month that fits bring that whole month back. A wheel or trackpad gesture over the calendar moves one week per gesture (events less than 300 ms apart count as one gesture), crossing into the next or previous month and updating the header. The first week shown is the selected day's; Today goes to today's week, and the header arrows (`Previous week` / `Next week`) step one week. A tall enough pane shows the month's own rows (5 for October 2026). There wheeling over the calendar slides the rows a week per 50 px of scroll (one mouse wheel notch, about 100 px, is one week; a pause of 300 ms drops leftover distance), also while dragging an entry: the next month's weeks come in dimmed under the current month's, and the header keeps naming the month of the top row (the month of its last day), so October stays in the header until the November 1 row reaches the top. In the full view the arrows (`Previous month` / `Next month`) and Today show a month's own rows again; leaving the one-week view shows the whole month of the row it was on. The decision follows the month's settled height: a first open whose rows are measured before the plugin's styles apply (for example under a warning) still shows the month on a tall pane. A hidden view (another tab of its sidebar shown, or the sidebar collapsed) is neither measured nor drawn; it is drawn when shown again, so switching sidebar tabs never changes the month. The month header sticks to the top of the pane when the list scrolls. With **Weeks shown on desktop and tablet** (or, on a phone, **Weeks shown on phone**) set to a number from 1 to 6, the calendar shows exactly that many weeks from the selected day's week and never folds to one week: the arrows (`Previous week` / `Next week`) and the wheel step a week, Today shows today's week on top, and the header names the month of the top row. On a pane with room for those weeks and 200 px of list, the list scrolls on its own (`is-fixed-weeks`); on a shorter one the whole pane scrolls down to the list. With fewer than three weeks shown, a drag opens rows up to three, and a drop below the shown rows brings the drop day's week to the top and selects it.

## Sub-features

- `o-switch` turns the one-week view on and off as the window height changes.
- `o-wheel` moves one week per gesture and crosses month boundaries.
- `o-arrows` steps one week per arrow click in the one-week view.
- `o-drop` keeps the drop day's week in view after a drag into the rows a drag opens.
- `o-fixed` shows a set number of weeks that never folds, steps a week, and keeps the list reachable on a short pane.

## How to get to it (user POV)

- Make the Obsidian window short, then scroll over the calendar.
- Set **Settings → Sidebar Calendar → Weeks shown on desktop and tablet** to a number. It is the first of the two weeks rows on a desktop; on a phone (`app.emulateMobile(true)`, body class `is-phone`) **Weeks shown on phone** comes first.

## Driving it with verify.cjs

Preconditions: baseline fixtures, `node $V sidebar 300`.

- **Switch.** Run `node $V eval "require('@electron/remote').getCurrentWindow().setSize(1024, 560); await new Promise((r) => setTimeout(r, 500)); return 1"` and `node $V snapshot o/short`. `compact` is `true`; the `.sidebar-calendar__weeks` element is one week tall (104 px with title bars) and its `scrollTop` shows today's week. Run `node $V screenshot o/short`.
- **Wheel.** Dispatch `new WheelEvent('wheel', { deltaY: 100, bubbles: true, cancelable: true })` on `.sidebar-calendar__weeks` through `eval`, waiting 400 ms between events. Each moves the shown row by 7 days; from the month's last row the header changes to the next month. Ten events 30 ms apart move one week.
- **Week by week.** In the tall window, dispatch `deltaY: 100` wheel events 400 ms apart on `.sidebar-calendar__weeks`. The first days of the rows go `09-27 … 10-25`, then `10-04 … 11-01`, `10-11 … 11-08`, `10-18 … 11-15`, `10-25 … 11-22` with the title `Oct2026` throughout, and then `11-01 … 11-29` with `Nov2026`. `Previous month` from there shows `09-27 … 10-25` again.
- **Arrows.** In the short window, click `[aria-label="Next week"]`: the shown row moves 7 days; `[aria-label="Previous week"]` moves it back, and `[aria-label="This week"]` shows today's week.
- **Drop.** Drag a bar from the shown row to a day in the third row that opens; after release the one row is that day's week and the day is selected.
- **Quick notches.** Three real `page.mouse.wheel(0, 100)` notches 80 ms apart move three weeks, not one.
- **Set weeks.** In the short window, open the settings tab and run `node $V --settings select '.setting-item:has(select option[value="month"]) select' 2`. Back on the calendar, `compact` is `false`, `.sidebar-calendar` has `is-fixed-weeks`, two `.sidebar-calendar__week` rows start on today's week, and the day list's own `scrollHeight` exceeds its `clientHeight` while the pane does not scroll. `Next week` four times from December 2026 moves the first days `11-29 → 12-06 → 12-13 → 12-20 → 12-27` and the title to `Jan2027` on the last step; `This week` goes back to `11-29`. A bar dragged onto a day of the third row (which opens during the drag) ends with rows starting on that day's week and that day selected.
- **Short pane.** With `4` in the 560 px window the pane has no room for 200 px of list: `is-fixed-weeks` is off, four rows show, and the pane's `scrollHeight` is larger than its height. A wheel over `.sidebar-calendar__weeks` moves a week and leaves `scrollTop` at 0; a wheel over the month title scrolls the pane down to the list.
- **Back.** Select `month` again, then `setSize(1024, 1000)` turns `compact` back to `false`. Then `node $V stop`.

## Gotchas

- `launch` sets the window to 1024 × 1000 so other recipes see the whole month; the default 800 px height is already short enough for the one-week view.
- `click` on a day in a hidden row makes Playwright scroll the week container; drive only visible rows.
