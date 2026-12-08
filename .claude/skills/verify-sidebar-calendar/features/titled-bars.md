# Titled bars

With **Bar style** set to **Bar with title** (the default), each bar is a filled, rounded chip in the category's color with the entry's title inside it, without a time or time range it starts with (`10:00 Standup` shows `Standup`, `09:00 - 10:30 Deep work` shows `Deep work`; the tooltip and the list keep it): one line, 11 px, `--text-on-accent`, cut with an ellipsis when it does not fit. Bar rows are 18 px with 16 px chips, so day cells are taller, and every week keeps the same height. A multi-day entry's title runs on across its week segments in the order shown: each segment but the last shown takes the whole words that fit; a word is cut between graphemes only where both pieces keep at least 4 units (a letter 1; a Hangul syllable, CJK character, kana or emoji 2) and the next segment shows 4 units of the second piece; a shorter word goes on whole to a later segment that holds it, leaving this one empty, or, held by none, stays shortened with an ellipsis where more of it shows. Otherwise only the last one shown is cut with an ellipsis. A title that fits in its first segment leaves the later ones empty, and when the entry starts in a week above the rows shown, the first segment shown starts the title. Resizing the pane, changing the font, the bar rows or the weeks shown splits the titles again, without redrawing on a resize. A segment cut at a week edge has a square end there, in the title style too. Every segment keeps the tooltip with the whole title and range. A done task's title is struck through; its chip is otherwise the same. **Thin line** draws the thin 4 px bars without text. Clicking, hovering and right-clicking a chip work as before, `+N` and the dots and rings are unchanged, and a drag that starts on a chip still selects a range.

## Sub-features

- `m-title` draws titled chips with ellipsis and struck-through done titles at a narrow (300 px) and a wide (450 px) calendar, light and dark.
- `m-events` keeps hover tooltip, context menu, click to open, `+N`, day select and drag-select from a chip.
- `m-flow` runs a multi-week title on across its segments, and splits it again when the pane is resized.
- `m-link` lights up every segment of the entry under the mouse and its row in the day list (`is-linked`), and a row's bars when the row is pointed at or has the keyboard focus; nothing lights up while a drag is under way. On touch, a tap, or a press held 100 ms without drifting more than 4 px, on a segment or a row lights the entry the same way until another tap in the view or a render; a press the page turns into a scroll, even after 100 ms, gives back the light from before it, and the mouse or a pen pointing or clicking in the view turns a finger's light off. With `.is-mobile` or `pointer: coarse`, a titled chip's cut ends carry a 2 px dotted strip.
- `m-line` switches back to thin bars from the settings tab.

## How to get to it (user POV)

- Open the calendar in the right sidebar and drag the sidebar edge to make it narrower or wider.
- **Settings → Sidebar Calendar → Bar style**: **Bar with title** or **Thin line**.

## Driving it with verify.cjs

Preconditions: baseline fixtures. `D(23).md` has the long `Quarterly planning workshop with the whole product team ~MM-24` under `# 개인`.

- **Narrow, light.** Run `node $V sidebar 336` (prints `"calendar":300`), `node $V theme light`, `node $V click ".sidebar-calendar__day[data-date=\"$(node $V day 22)\"]"` and `node $V snapshot m-title/narrow`. Every bar has `height` 18. A bar that is its entry's only one has a `text` equal to the title; the bars of `D(5).md:1` (Summer trip, which always crosses a week) have `text`s that put together give `Summer trip`, with `flowing: true` on every one but the last, except a bar holding a single word too short to cut that no later bar holds (`flowing: false`, `textClipped: true`); `D(23).md:1`'s last bar and the one-day bars have `textClipped: true`; `D(22).md:2` (Groceries) and the other done tasks have `done: true`; `weekHeights` has one value; `more` is `+1` under D(20) and D(27). Run `node $V screenshot m-title/w300-light '.mod-right-split'`.
- **Wide and dark.** Run `node $V sidebar 486` (`"calendar":450`) and `node $V screenshot m-title/w450-light '.mod-right-split'`, then `node $V theme dark` and the same at both widths (`m-title/w450-dark`, `m-title/w300-dark`).
- **Events on a chip.** `node $V hover '.sidebar-calendar__bar[data-event="D(23).md:1"]'` prints the full title and range. `rightclick` on it shows `Change dates…`. `click` on it opens `D(23).md` with the cursor on line 1. `node $V drag '.sidebar-calendar__bar[data-event="D(20).md:1"]' ".sidebar-calendar__day[data-date=\"$(node $V day 21)\"]"` highlights D(20) and D(21) and opens the add modal; press `Escape`.
- **Runs on, and again after a resize.** Run `node $V sidebar 256` (a 220 px calendar) and `node $V snapshot m-title/flow-220`, then `node $V sidebar 486` and `node $V snapshot m-title/flow-450`. In both, for every entry with more than one bar, the bars' `text`s put together give its title (spaces aside), no bar with `flowing: true` has `textClipped: true`, and only the last has `flowing: false`, except a bar whose text is one word too short to cut and held by no later bar (`flowing: false`, `textClipped: true`); a piece ends inside a word only where both pieces have 4+ letters or 2+ Hangul syllables; the break moves with the width. Run `node $V screenshot m-title/flow-220 '.mod-right-split'`.
- **Linked.** `node $V hover '.sidebar-calendar__bar[data-event="D(5).md:1"]'`, then in the same state `node $V eval 'return [...document.querySelectorAll(".sidebar-calendar .is-linked")].map((e) => e.className)'`: every bar of `D(5).md:1`, and its day-list row when the list shows it, and nothing else. A `drag` from one bar over another leaves nothing `is-linked` while it runs.
- **Thin line.** Open the settings tab, `node $V --settings select '.setting-item:has(.setting-item-name:text-is("Bar style")) select' line`. `settings.barStyle` is `"line"`, and a snapshot has every bar `height` 6 and `text` null, with a lower `weekHeights`. Run `node $V screenshot m-title/line '.mod-right-split'`. Selecting `title` brings the chips back.
- **Proof.** Keep the four width and theme screenshots and `m-title/line.png`, then run `node $V stop`.

## Gotchas

- Chips cover the middle of a day cell, so a click there opens the chip's note. `click` and `dblclick` on a `.sidebar-calendar__day` press its date number row for that reason.
- `sidebar` and `theme` change the window, not the vault; `stop` resets them.
- `hover` moves the real mouse, so `is-linked` stays until the pointer leaves; `eval` reads it without moving the pointer.
- White text has the least contrast on the `yellow` category color in the light theme. It stays legible at 11 px; to look at it, pick yellow for `업무` in the color popover and screenshot the sidebar.
