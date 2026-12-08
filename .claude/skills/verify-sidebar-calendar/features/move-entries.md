# Moving entries to another day

An event or a to-do moves to another day by dragging its bar, or its row in the day list, onto a day of the calendar, or from **Move to date…** in its context menu (bars, day-list rows, and entry lines in the editor). The dialog has a **Starts** date input, a preview of the new range, and **Cancel** and **Move**. A move keeps the entry's length, category, task box, title and indented lines: its lines leave the old daily note and go to the new day's note, created from the template if missing. An event goes after the last visible item of its category's H1; a to-do goes under the hidden sub-heading of that H1, which is added when missing. Once the press travels 4 px, a card in the entry's color follows the pointer with its title and the range it would get (opening to the left near the window's edge), the entry's bars and row fade, and the days it would cover are filled and outlined in its color; Escape, a release off the grid, or a release on its own place moves nothing, so a press without a drag stays a click. After a move from the calendar (a drop, its menu's **Move to date…**, Move to today), the calendar selects the new start day and brings its week into view, so the list shows the entry; a notice says where it went: `Moved "<title>" to <range>.`. On a phone or tablet (`Platform.isMobile`) that notice is left out while the calendar the move was made in is in sight with the new days among its weeks; a move from a note's own menu always gets it, even with a calendar in sight beside the note (a tablet), and so does a move from **Overdue** to a day outside the weeks shown. The dialog's date input has `min` 1900-01-01 and `max` 9999-12-31 (a four-digit year that never runs into the month, see [change-duration.md](./change-duration.md)); a start before 1900 or after 2999, typed or picked, shows `Dates go from 1900 to 2999. Check the year.`, one that would end the entry after 2999 shows `The entry would then end after 2999.`, and both disable **Move**. A click on the field, or a digit after a pause while the date is refused, starts its year over, as in **Change dates…**; typing moves nothing until **Move** or Enter. On touch, a bar is held 500 ms and a list row 800 ms (`LIST_HOLD_MS`) before it lifts: `navigator.vibrate` is called, the card appears above the finger at once, and every bar and the row of the entry get `is-held` (an outline in its color) until the finger lifts; a finger lifted while still moving faster than 0.3 px/ms (a flick) puts nothing down. A move to a day without a note while the template leaves a code block or frontmatter open makes no note; the notice names the template.

## Sub-features

- `p-menu` shows **Open note** (in the calendar), **Mark done** or **Mark not done** for a task, **Move to date…** for events and to-dos, and **Change dates…** only for events, in the calendar and the editor.
- `p-drag-bar` moves an event by dragging its bar, creating the target note.
- `p-drag-row` moves a to-do by dragging its day-list row, under `###### To do` in the target note.
- `p-dialog` moves an entry from the dialog, keeping its length.

## How to get to it (user POV)

- Drag a bar, or a row of the list under the calendar, onto another day.
- Right-click an entry in the calendar or a daily note, then **Move to date…**.

## Driving it with verify.cjs

Preconditions: baseline fixtures.

- **Menus.** Click D(10). `node $V rightclick ".sidebar-calendar__event-item[data-event=\"$(node $V day 10).md:3\"]"` shows `Open note`, `Mark done` and `Move to date…`; on `D(10).md:1` (a plain item) it shows `Open note`, `Change dates…` and `Move to date…`. In the open D(10) editor, right-clicking `.cm-line:has-text("메리츠증권")` ends the menu with `Mark done` and `Move to date…`, and `.cm-line:has-text("18시")` with `Change dates…` and `Move to date…`.
- **Drag a bar.** `node $V drag ".sidebar-calendar__bar[data-event=\"$(node $V day 20).md:1\"]" ".sidebar-calendar__day[data-date=\"$(node $V day 21)\"]"` prints `inRangeBeforeRelease` `[D(21)]`. After 1.5 s `D(20).md` no longer has `- Crowded 1`, and the new `D(21).md` is the template with `- Crowded 1` right after `# 업무`.
- **Drag a row.** With D(10) selected, drag `.sidebar-calendar__event-item[data-event="D(10).md:3"]` onto D(12). The D(10) editor loses `- [ ] 메리츠증권 자소서 작성` but keeps `## To do` (`### Later` is still under it, and `Renew passport` stays in the list without a bar), and the new `D(12).md` has `###### To do` and the item right after `# 개인`.
- **Dialog.** Right-click bar `D(27).md:4` (Budget, two days), click `Move to date`, `fill '.modal-container input[type=date]' D(29)`; the preview is `<D(29)> – <D(30)>`. Press Enter. `D(27).md` loses the Budget line and `D(29).md` has `- [ ] Budget ~MM-30` under `# 업무`.
- **Preview.** `node $V drag-cancel '<bar or row>' '<day>' p-move/preview` saves a screenshot mid-drag: `.sidebar-calendar__drag-preview` shows the title and range, and the source has `is-drag-source`. After Escape neither is left in the page.
- **Across months.** Create `2026-11-12.md` with `# 업무\n- [ ] November review\n` (`eval` `app.vault.create`), click `Next month`, and run `node $V drag-wheel '.sidebar-calendar__bar[data-event="2026-11-12.md:1"]' '-100|.sidebar-calendar__day[data-date="2026-10-28"]' p-move/across`. While held, the wheel slides the rows up a week so October's last row comes in above November: `title` is `Oct2026`. Drop on a day of that row, such as `2026-10-28`; the preview reads `November review` / `Wed, Oct 28`. After release, `2026-10-28.md` holds `- [ ] November review` and `2026-11-12.md` is `# 업무\n`.
- **Cancel restores the weeks.** Press on a bar, wheel two notches while holding, then press Escape (or release off the grid). The rows go back to the ones shown when the drag began (`09-27 … 10-25`), and nothing moves. A drop that does move an entry keeps the scrolled rows.
- **Twice at once.** `eval` two `moveEntry` calls on the same entry with `Promise.all` (what a double click on **Move to today** does). The first moves it; the second finds another entry on that line and shows `"<title>" changed before it could be moved. Try again.` The source loses only the moved line, and only one target note gets it.
- **One-week view drop.** In the short window of [compact-week.md](./compact-week.md), press a bar of the shown week and drag it to a day of the third row that opens. After release the one row shown is the drop day's week and that day is selected, so the moved entry is in view. A day-list row pressed, nudged a few px and released where it is moves nothing, although the rows opened under it.
- **Click still opens.** Clicking a bar without dragging opens its note at the line, as in [tooltips-day-list.md](./tooltips-day-list.md). Then `node $V stop`.

## Gotchas

- A note open in an editor is changed in the editor; read it from the editor, since the file lags by Obsidian's autosave.
- `drag` presses at the source's center. A press on a bar's start or end handle changes that day instead of moving; on a one-day bar the middle between them still moves it.
- In the one-week view the wheel moves a week, so other weeks are reachable while dragging too.
- The release point decides the day, so a screenshot taken mid-drag (which can make the browser report a stray move) does not change the drop.
