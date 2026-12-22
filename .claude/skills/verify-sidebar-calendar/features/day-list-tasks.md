# Day list groups and tasks

The list under the calendar has up to two groups: `Events` (entries drawn on the grid) and `To-dos` (the tasks under the hidden sub-heading, `To do` by default). A group shows only when it has entries; a day with none shows one hint in the muted text color instead, `Double-click a day, drag across days, or press Shift+Enter on a day to add an entry.` (`Touch and hold a day to add an entry.` on mobile), or, while there is no category to add to, why and what to do (as the `h-no-kinds` notice, see [add-entries.md](./add-entries.md)). The list's header names the day, so only an entry that spans several days, or an overdue one, shows its date or range under its title. Every task has a box in the category color, square for an event and round for a to-do, that is empty while open and filled with a check when done; a plain item has a color bar. Clicking the circle, or **Mark done** / **Mark not done** in the entry's menu, checks or unchecks the entry's line in its start day's note, from any day the entry covers. Nothing else checks an entry: a click on the row opens the note at the line at once, and a double-click on the row only opens it. When the selected day is today, an `Overdue` group lists the open to-dos of earlier days, most recent first, with their date and a **Move to today** button: the 10 most recent, then a `Show N more` row that lists the rest. One checked there stays in its place, struck through, until another day is selected; checking it again opens it, the keyboard focus stays on its row, and a screen reader is told (`"title" is done. It stays in the list until another day is selected.`). Same-day entries sort untimed first, then by a time at the start of the title (`9:30`, `14:00`, `18시`, `9시 30분`, `오후 3시`, `3pm`). The group names `Events`, `To-dos` and `Overdue`, the hint and `Show N more` follow the language setting (`일정`, `할 일`, `지난 할 일`, `날짜를 두 번 클릭하거나, 여러 날짜에 걸쳐 끌거나, 날짜에서 Shift+Enter를 누르면 일정을 추가할 수 있습니다.`, `N개 더 보기`); the To-dos group no longer takes the sub-heading's name. By default only items with a checkbox are entries; **Show items without a checkbox** in the settings adds plain items outside the hidden sub-heading. Plain items under it are never entries.

When the day has nothing to show and its note has list items the calendar does not read, the hint has one more line (`.sidebar-calendar__day-list-unread`). Items without a checkbox while **Show items without a checkbox** is off name that setting; items under a top-level heading that is a category but for letter case or spaces (`# work` for Work) name both; items outside any top-level heading say to write under one. With several, the first of these is said. Not counted: indented lines, lists in quotes, code or front matter, numbered lists, empty bullets, plain items under the to-do sub-heading, and anything under any other top-level heading that is not a category or is turned off. There is no line when the day's entries are only hidden by the filter.

## Sub-features

- `n-groups` shows `Events` and `To-dos` only when they have entries, and one hint line on a day without any.
- `n-dates` shows a date or range only under an entry that spans several days, or an overdue one.
- `n-circle` toggles a task (event or to-do) from its circle with one click; a double-click on the circle toggles once.
- `n-dblclick` checks nothing on a double-click on a row: it opens the note.
- `n-overdue` lists on today the open to-dos whose last day has passed (one still running is only under To-dos), the latest to end first and at most 10 before `Show N more`, and moves one to today from its button.
- `n-ticked` keeps a checked overdue to-do in its place until another day is selected.
- `n-unread` says under the empty-day hint why the note's items are not shown.
- `n-plain` reads plain items only with `plainItems` on; plain items under `## To do` are never entries.

## How to get to it (user POV)

- Click a date and read the list under the calendar.
- Click a task's circle in the list, or right-click it (or its bar) and choose **Mark done**.
- Settings, Sidebar Calendar, **Show items without a checkbox**.

## Driving it with verify.cjs

Preconditions: baseline fixtures, with `plainItems` `true` in `data.json`.

- **Groups.** Click D(10) and run `node $V snapshot n/d10`. `dayList.groups` is `["Events", "To-dos"]`. The items are `D(5).md:1` (Summer trip, `marker` `circle`, a range), `D(10).md:1` (a plain item: `bar`, `range` `null`), `D(10).md:5` and `D(10).md:3` (`circle`, `range` `null`). No item is `D(10).md:6`. Run `node $V screenshot n/d10`.
- **Empty group.** Click D(8) and snapshot. `dayList.groups` is `["Events"]` (no to-dos there) and `dayList.empty` is `[]`; on a day with no entries `groups` is `[]` and `empty` is the hint.
- **Circle.** Run `node $V click ".sidebar-calendar__event-item[data-event=\"$(node $V day 10).md:3\"] .sidebar-calendar__event-check"`. The open editor's line 3 of `D(10).md` is `- [x] 메리츠증권 자소서 작성` (read it with `eval` from the markdown leaf's `editor.getLine(3)`; the file on disk lags by the editor's autosave). A `dblclick` on the same circle flips it exactly once.
- **Double-click checks nothing.** Click D(8), run `node $V dblclick ".sidebar-calendar__event-item[data-event=\"$(node $V day 5).md:1\"]"` and wait 1 s. `D(5).md` still reads `- [ ] Summer trip ~MM-12`, and `activeFile` is `D(5).md` with `cursorLine` `1`: a click opens the note at once.
- **Overdue.** Only when today is after D(10): click Today and read `dayList.groups`, which ends with `Overdue`; its items are `D(10).md:5` and `D(10).md:3`, each with a date. Click `.sidebar-calendar__event-item[data-event="D(10).md:3"] .sidebar-calendar__event-action`. Today's note gets `###### To do` and `- [ ] 메리츠증권 자소서 작성` under `# 개인`, and D(10) keeps `## To do`, because `### Later` and its items are still in its region, and the item moves from `Overdue` to `To do`. D(10)'s `## To do` would stay anyway: it is not at the level the setting writes (`######`), so the calendar takes it for one the user wrote. With the settings language `ko`, the groups read `일정`, `할 일`, `지난 할 일`. Turning off **Show overdue to-dos** (`지난 할 일 표시`) saves `showOverdue` `false` and removes the group.
- **Plain items off.** In Settings, turn off **Show items without a checkbox** (`node $V --settings click '.setting-item:has(.setting-item-name:text-is("Show items without a checkbox")) .checkbox-container'`). `plainItems` in `data.json` is `false`, and the bars are only `D(5).md:1`, `D(22).md:1`, `D(22).md:2`, `D(25).md:1`, `D(27).md:1` and `D(27).md:4`. Then `node $V stop`.

## Gotchas

- An entry written through the open editor reaches the file on disk only after Obsidian's autosave (about 2 s). Read the editor line to check a toggle right away.
- A row opens its note on the first click; only the circle and the menu check an entry.
- The baseline turns `plainItems` on so the plain-item fixtures stay entries; the plugin default is off.
