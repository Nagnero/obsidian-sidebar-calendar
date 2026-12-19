# Sidebar Calendar verification map

This directory is the maintained source for verifying the user-facing behavior of Sidebar Calendar. Read this index before driving the app, then use the matching feature file as the recipe. `$V` is `.claude/skills/verify-sidebar-calendar/scripts/verify.cjs`, run from the repo root.

## Baseline preconditions

- `node $V launch` printed `verify: ready`, and `node $V doctor` passes.
- The window is 1024 × 1000 (set by `launch`), tall enough that the calendar shows the whole month.
- The calendar shows the current month, today is selected, and Settings is closed.
- Drive only an instance this run launched.

## Baseline fixtures

`launch` seeds these daily notes at the vault root on every run. `D(n)` is day `n` of the current month (`node $V day n`), and `MM` is the current month, so every fixture is in the month that opens by default. An entry's ID, used in `data-event`, is `<file>:<line>` with a 0-based line.

| File | Content | Entry IDs | Purpose |
| --- | --- | --- | --- |
| `Templates/Daily.md` | `# 업무`, blank, `# 개인`, blank, `# Journaling`, `How was today?` | none | The core Daily notes template; its H1s are the categories |
| `D(3).md` | `# 개인`, `## Morning` with `- Dentist`, then `# Notes` with `- not an entry` | `D(3).md:3` | One-day entry under a deeper heading inside a category; a non-category H1 ends the section |
| `D(5).md` | `# 업무`, `- [ ] Summer trip ~MM-12` | `D(5).md:1` | 8-day open task that always crosses a week boundary; red category; ring on D(5) only, not on D(8) which it covers |
| `D(8).md` | `# 개인`, `- Workshop (hobby) ~MM-09` | `D(8).md:1` | Parentheses stay in the title; overlaps Trip |
| `D(10).md` | `# 개인`, `- 18시 기헌이 약속`, `## To do`, `- [ ] 메리츠증권 자소서 작성`, `### Later`, `- [ ] Renew passport`, `- Plain note, not a to-do` | `D(10).md:1`, `:3`, `:5` | Task items under `## To do` (and `### Later` inside it) are listed under To do with a circle and no bar; the plain item there (line 6) is not an entry; the ring on D(10) comes only from the hidden tasks |
| `D(15).md` | `Existing daily note` | none | Daily note with no category H1 |
| `D(20).md` | `# 업무`, `- Crowded 1` … `- Crowded 4`, an indented `- nested note, not an entry` | `D(20).md:1` … `:4` | Four entries on one day, one more than the 3 lanes; nested item ignored |
| `D(22).md` | `# 업무`, `- [ ] Report`, `- [x] Groceries`, then `# Journaling` with `- Journal line, not an entry` | `D(22).md:1`, `:2` | Open and done task; a disabled category is not read; ring until Report is checked |
| `D(27).md` | `# 개인`, `- [x] Call mom`, `- Zoo`, `# 업무`, `- [ ] Budget ~MM-28`, `- Memo` | `D(27).md:1`, `:2`, `:4`, `:5` | Every list order differs on D(27); ring |
| `D(23).md` | `# 개인`, `- Quarterly planning workshop with the whole product team ~MM-24` | `D(23).md:1` | A title too long for its chip, cut with an ellipsis |
| `D(25).md` | `# 업무`, `- [x] Paid rent`, `- Lunch`, then `# Journaling` with `- [ ] Journal task, not read` | `D(25).md:1`, `:2` | Only done and plain items in enabled categories: dot, no ring |

Plugin settings (`data.json`): settings language unset (the default, `en`), week starts Sunday, 3 bar rows per week, bar style unset (the default, `title`), daily notes on, hidden sub-heading unset (the default, `To do`), `plainItems` `true` (not the default, so the plain-item fixtures are entries; the default `false` reads only items with a checkbox), categories `업무` (on, `red`), `개인` (on, empty color = theme accent), `Journaling` (off), `lastKind` empty, `listSort` unset (the default, `start`). Core plugin Daily notes is on with `.obsidian/daily-notes.json` = `{"folder":"","format":"YYYY-MM-DD","template":"Templates/Daily"}` (the keys Obsidian 1.14 reads into `app.internalPlugins.getPluginById('daily-notes').instance.options`).

## Driving conventions

- Start every recipe from the baseline. A recipe that mutates the vault or settings ends with `node $V stop`, and the next recipe launches again.
- Prefer `aria-label`s and `data-date` / `data-event` attributes over position.
- Read results from `snapshot` JSON; use screenshots as the human-readable proof.
- Treat every command as literal.

## Proof and skip reporting

- Capture a snapshot before and after each user action, and one screenshot per feature.
- Mutation proof includes a second read: the vault file, or `settings` through `eval`.
- Record the feature ID and entry point with every artifact.
- Report an unreachable path with the command tried and the unmet precondition. Do not report it as verified through another path.

## Feature entry contract

Each feature file starts with an H1 title and one paragraph of user-visible behavior, then exactly four H2 sections in this order: `Sub-features`, `How to get to it (user POV)`, `Driving it with verify.cjs`, `Gotchas`.

## Features

- [One-day events](./one-day-events.md) (`c-*`) covers short bars for single-day entries and which list items count as entries.
- [Multi-day event bars](./multi-day-bars.md) (`d-*`) covers bars split across weeks, lane stacking, and `+N` overflow.
- [Category colors and settings](./kind-colors.md) (`e-*`) covers category colors and the color popover, the template status line, turning categories on and off, and categories following template edits.
- [Tooltips and day list](./tooltips-day-list.md) (`f-*`) covers bar tooltips, the selected day's list, done entries (plain bars, struck-through list items, hiding them), and opening an entry at its line.
- [Daily notes](./daily-notes.md) (`g-*`) covers note dots, open-task rings, opening an existing daily note, and the absence of an open or create button.
- [Adding entries](./add-entries.md) (`h-*`) covers adding an entry by dragging across days or double-clicking a day, choosing its category.
- [Sorting the day list](./sort-day-list.md) (`i-*`) covers the sort and filter menu, the four list orders, and the saved choice.
- [Settings language](./settings-language.md) (`j-*`) covers the English / Korean switch at the top of the settings tab and the saved choice.
- [To do sub-heading](./todo-subheading.md) (`l-*`) covers items under `## To do` that are listed and ringed but not drawn, adding entries above that sub-heading, and its setting.
- [Titled bars](./titled-bars.md) (`m-*`) covers chips with the entry's title at narrow and wide widths, light and dark, events on chips, and the line style.
- [Day list groups and tasks](./day-list-tasks.md) (`n-*`) covers the Events and To-dos groups, the empty-day hint, dates, the circle, that a double-click checks nothing, the overdue cap, and the plain-items setting.
- [Moving entries](./move-entries.md) (`p-*`) covers dragging bars and day-list rows to another day, **Move to date…**, the notice after a move, and which menu items events and to-dos get.
- [Event and to-do](./convert-entry.md) (`c-*`) covers **Make it a to-do** and **Make it an event** in the entry menu: same note and category, the line kept as written, a plain item getting a task box.
- [Checkbox marks](./checkbox-marks.md) (`m-*`) covers which marks read as done (`x`, `X`, `-`) and that every other mark is open and kept as written.
- [Month title language](./month-title.md) (`t-*`) covers the header's month and year in the plugin's language, year first in Korean.
- [A to-do's end on its row](./todo-end-label.md) (`u-*`) covers the `until Sat, Dec 26` / `12월 26일 (토)까지` line and the days the to-do is listed on.
- [Edit title, copy, delete](./entry-actions.md) (`e-*`) covers **Edit title…**, **Copy to date…** and **Delete…** in the entry menu: the title as written, copies as the same kind, the confirm dialog and the Undo row, and the refusals.
- [One-week view and weeks shown](./compact-week.md) (`o-*`) covers the one-week calendar in a short pane, moving it a week per wheel gesture, and a set number of weeks that never folds.
- [Keyboard](./keyboard.md) (`q-*`) covers the Tab stops, moving through the days with the keys, selecting, opening and adding from a day, the rows' keys and menus, the focus kept across renders, and the commands.
- [Changing an entry's duration](./change-duration.md) (`k-*`) covers dragging a bar's start and end handles, and **Change dates…** in the context menu of bars, day-list items and entry lines in the editor, its dialog with the start date, and the open-editor and closed-note write paths.

Not mapped yet: month navigation, week start setting, day rollover. Auto refresh is exercised only through `f-done` (a file edited on disk, and a checkbox clicked in the editor with `task-latency`) `h-*` and `k-*` (files the plugin writes, and an edit through the open editor).
