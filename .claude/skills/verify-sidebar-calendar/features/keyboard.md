# Keyboard

The calendar works without a pointer. **Tab** stops at the header's buttons (`‹`, **Today**, `›`), at one day of the grid, at the list's **Open note** and sort buttons, at each list row and at an overdue row's **Move to today** button; a warning's **Daily notes settings** button comes first when there is one. The grid is `role="grid"`: one day has `tabindex="0"` (the selected day, which the arrow keys move, else today or the 1st) and every other `-1`. Each day reads out as its long date, then `daily note`, `unchecked tasks` and `N events` as they apply (hidden text, not `aria-label`, which Obsidian would show as a tooltip). Focus rings use `--text-muted` (at least 3:1 on the sidebar in the default themes), or the system's `Highlight` under `forced-colors: active`, and a render keeps the focus on the same control.

## Sub-features

- `q-tab` Tab order from **Today**: `nav:next`, the day's tab stop, `list:note`, `list:sort`, then the rows (`data-focus` keys).
- `q-arrows` on a day, Left/Right move the selection a day, Up/Down a week, Home/End to the week's ends, Page Up/Page Down a month; the list follows, and the calendar follows into the next month (whole month) or slides a week at a time (a number of weeks, or the one-week view).
- `q-select` Space selects the day without opening anything; Enter opens its daily note (creating it as **Create note** does); Shift+Enter opens the add dialog for that day, and the focus returns to the day after adding. **Add entry to the selected day** adds to the day the arrows moved to.
- `q-dialog` in the add, Move and Duration dialogs Tab and Shift+Tab wrap inside the dialog, however fast they are pressed, and no key reaches the calendar behind; in the add dialog each row of buttons is one Tab stop.
- `q-rows` on a row, Up/Down move between rows across the groups, Enter opens the entry, Space checks or unchecks a task, Shift+F10 or the menu key opens the entry's menu once, under the row (Escape closes it and the focus returns to that row); the focus stays on the row after each.
- `q-speech` each row has `aria-haspopup="menu"`, `aria-keyshortcuts="Shift+F10"` and its category in hidden text; one polite region at the end of the window's body (`.sidebar-calendar__live`, `Speaker`) reads every notice, deletions, restores, and the month or weeks a header button brought, with or without a calendar open. A notice that refuses or warns stays until it is clicked or closed by key (`LastingNotice`), one that confirms fades. The switches in the settings tab report on or off, each once. Dialogs have `role="dialog"`, `aria-modal` and their title as their name; dialogs, menu items, notices and the settings tab have `lang`.
- `q-latest` what is read out is how things are now: a newer text about the same thing (whether a to-do is done, an entry's kind, category or place, whether an Undo works, the month shown) takes the place of the older one, so six quick ticks give the first state and, a second after the last, the last. A refusal is read before texts that only confirm, at once even while one of those is up.
- `q-follow` after **Make it a to-do**, **Make it an event**, **Change category…**, **Edit title…**, **Change dates…**, **Copy to date…** or **Move to date…** from a row, the focus is on that entry's row, whatever line it has now; so it is when a line is put in above it. If the list no longer shows it, the focus goes to the row in its place.
- `q-undo` after Enter on **Undo** the focus is on the restored entry's row if the selected day lists it; after a dismiss, on the next Undo row's first button, else the first entry.
- `q-notices` Escape with the focus in the calendar, or **Close notices** from anywhere, closes every lasting notice, says `Closed the notice.` or `Closed N notices.`, and leaves the focus where it was; an Escape that closes a menu or dialog or cancels a drag leaves them. At most 3 are up; a fourth hides the oldest.
- `q-forced` with forced colors emulated (`Emulation.setEmulatedMedia`), open boxes are empty and done ones checked, and the selected day, today, focus, pressed buttons, swatches and note dots are visible, in both bar styles; the plugin's notices have a border.
- `q-more` Enter on **Show N more** lists the rest and moves the focus to the first row it brings.
- `q-commands` **Go to today** (reveals a collapsed sidebar and focuses today's day), **Show previous month or week**, **Show next month or week**, **Add entry to today**, **Add entry to the selected day**, **Open the selected day's note**, **Close notices** (in the palette only while a lasting notice is up), named in the language setting.

## Recipe

- Launch, then `node $V eval "document.querySelector('.sidebar-calendar__today-btn').focus()"` and press Tab (`node $V press Tab`) a few times, reading `document.activeElement.dataset.focus` with `eval` after each.
- Focus `.sidebar-calendar__day[tabindex="0"]`, press `ArrowRight`, `ArrowDown`, `PageDown`, and check the focused `data-focus` and the header's month after each.
- Press Space, then Enter, and check `.is-selected`, `app.workspace.getActiveFile()` and the focused element.
- Focus a row, press Space and read the note's line; press `Shift+F10` and check that exactly one `.menu` is open.
- Run each command with `app.commands.executeCommandById('sidebar-calendar:<id>')` from an open editor.
