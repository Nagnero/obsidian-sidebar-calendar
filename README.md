# Sidebar Calendar

A monthly calendar in the [Obsidian](https://obsidian.md) sidebar for the schedule you keep in your daily notes.

**English** · [한국어](README.ko.md)

![Daily note and the calendar side by side](docs/images/overview.png)

> [!NOTE]
> **Beta (0.4).** Tested on desktop (Windows, Obsidian 1.12.7). Touch support on mobile is new and experimental. Please report problems in [Issues](https://github.com/Nagnero/obsidian-sidebar-calendar/issues).

- **Multi-day entries at a glance.** An entry that spans several days is one bar from its first day to its last, with its title and a color per category. When it runs into the next week, its title goes on in the next row, and pointing at or touching any part of it lights up all of it.
- **Events and to-dos.** Events go on the calendar. To-dos stay in the list for their day.
- **Drag to add and move.** Drag across days to add an entry, drag a bar to move it, drag either end of it to change when it starts or ends.
- **Check off from the list.** Tick tasks in the list under the calendar, from any day an entry covers.
- **Overdue to-dos.** Unfinished to-dos from earlier days show up on today.
- **Your notes stay Markdown.** Everything is read from and written back to lines in your daily notes.

## Contents

- [Installation](#installation)
- [Quick start](#quick-start)
- [Writing entries](#writing-entries)
- [Using the calendar](#using-the-calendar)
- [Settings](#settings)
- [FAQ](#faq)
- [Mobile and touch](#mobile-and-touch)
- [Troubleshooting](#troubleshooting)

## Installation

In a new vault, community plugins are off at first: open **Settings → Community plugins** and press **Turn on community plugins** (this leaves restricted mode).

### During the beta, with BRAT

1. Under **Settings → Community plugins → Browse**, search for [BRAT](https://github.com/TfTHacker/obsidian42-brat), install it and enable it.
2. Run the command **BRAT: Add a beta plugin for testing** (BRAT's commands are in English) and enter `Nagnero/obsidian-sidebar-calendar`.
3. Enable **Sidebar Calendar** under **Settings → Community plugins**.

BRAT installs new releases for you.

### Manually

1. Download `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/Nagnero/obsidian-sidebar-calendar/releases/latest).
2. In **Settings → Community plugins**, press the folder button (**Open plugins folder**) in the **Installed plugins** row. It opens your vault's `.obsidian/plugins` folder. Make a folder named `sidebar-calendar` in it and put the three files there.
3. Press the refresh button (**Reload plugins**) in the same row. **Sidebar Calendar** appears in the list; enable it.

### From the community plugins

The plugin is not in the community plugins list yet. It will be submitted after the beta. Once it is accepted, search for **Sidebar Calendar** under **Settings → Community plugins → Browse**.

Once enabled, the calendar opens in the right sidebar. On a desktop it opens beside your note, which keeps the cursor; on a phone or tablet the right drawer opens with the calendar in it.

## Quick start

1. Make a template: an ordinary note, for example `Templates/Daily`, with a top-level heading (an H1, starting with a single `#`) for each category of entry:

   ```markdown
   # Work

   # Personal
   ```

2. Choose that note as the template of the core **Daily notes** plugin, under **Settings → Daily notes → Template file location**. Until you do, a warning at the top of the calendar says what the template needs and has a button that goes there. A template without a top-level heading gets a warning too, with a button that opens it.
3. In the calendar, drag across the days the entry should cover, or double-click a single day. A dialog opens: type a title and press Enter. The entry is added to that day's daily note, made from your template if it did not exist.
4. Click a day to see its entries in the list below. **Open note** next to the day's name opens its daily note, and right-clicking an entry shows what else you can do with it.

## Writing entries

Each top-level heading of the template (an H1 like `# Work`) is a **category**. Under it in a daily note, every top-level task is one entry that starts on the note's date.

```markdown
# Work
- [ ] 10:00 Design review
- [ ] Conference trip ~10-23
  - Hotel booked
## To do
- [ ] Review pull requests
```

| You write | You get |
| --- | --- |
| `- [ ] Title` under `# Work` | An **event**, drawn on the calendar |
| `- [ ] Title` under a `To do` sub-heading | A **to-do**, listed for its day (and through a `~` end, if it has one, with "until Sat, Dec 26" on its row). Adding a to-do from the calendar writes the sub-heading for you (see [Settings](#settings)) |
| `~10-23` at the end | An entry that lasts until Oct 23 (`~10/23` and `~2026-10-23` work too) |
| `10:00`, `9:30`, `18시`, `3pm` at the start | Ordering by time in the day's list. A bar shows the title without it, since a narrow bar would show only the time |
| An indented line | A note about the entry, not an entry |
| `- Title` without a checkbox | Nothing, unless **Show items without a checkbox** is on |

## Using the calendar

### Add an entry

Drag across days, or double-click one. Pick a category and **Event** or **To do**, type a title, and press Enter or **Add**. The day the entry goes to is then selected, so the list shows it there, even a to-do, which has no bar. When you add to one day, ending the title with `~12-20` makes the entry last until Dec 20; the dialog shows how under the title. An end must fall from 1970 to 2099, and one written with its year, as in `~2027-01-05`, not before the day you add to; the dialog says so, and adds nothing, until it is right. A date that is no day, such as `~02-30`, is refused the same way; in a note, one stays in the title as written, so you see it, and it stays there when you move the entry, check it off or change its category. A new end is written after it. A range you dragged across keeps such dates in the title as written. A month and day earlier in the year than the day you add to are the next year's: `~01-02` added on Dec 26 lasts into January, and `~02-29` added on Dec 20 2027 lasts until Feb 29 2028. A daily note that does not exist yet is created from your template. In the template, `{{date}}` and `{{date:FORMAT}}` give that note's own date (the core plugin gives the current date, which is the same for the only note it creates, today's).

<img src="docs/images/add.png" width="560" alt="Adding an entry">

### Move an entry

Drag a bar, or a row from the list, onto another day. To reach other weeks while dragging, wheel over the calendar, or hold the drag just above or below the weeks and they slide one at a time (that edge of the weeks lights up). Press Escape, or release outside the weeks, to cancel. After a move, the day the entry went to is selected and in view, so the list shows it there, and a notice says where it went. On a phone or tablet the list is the confirmation and the notice is left out while the calendar is in sight, since it would cover the calendar's header; a move made from a note's own menu, or while the calendar is out of sight, still gets one.

Every move to another day, a changed first day included, also shows a row with **Undo** in the list, which puts both notes back at once. It is there for the move just made: it leaves when you select another day or move another entry (see [Can I undo a change?](#can-i-undo-a-change)).

<img src="docs/images/move.png" width="320" alt="Moving an entry by dragging">

You can also right-click an entry and choose **Move to date…**. Pick the new start day; the dialog previews the new range, with the year of any date not in this year or not in the entry's, and of an end in another year than its start. It takes dates from 1970 to 2099, so a year typed short, such as 0019 for 19, is refused until you put it right. To do so, type the year's four digits: a digit that no year from 1970 to 2099 can go on with starts the year over, so 19 and then 2026 gives 2026, at any pace and with or without a click or Enter between. A year half typed keeps its digits through a click or Enter. Where the year comes first in the field, as in Korean, a year that shows 0020 or 0197 to 0209 can still become one, so the digits typed next go on from it (20, then 2026, gives 2020-02-06): press Backspace first, or click the year and type the whole date, all eight digits. On an entry dated 29 February, press Backspace first. Where the year comes last, as in US or UK English, a year typed after a 0 (0, then 2026) can be refused: type the year again. A start that would make the entry end after 2099 is refused too. An entry already dated outside those years opens with the same word, and moves once you choose a day in them; it still shows in the calendar, and can be dragged, resized, checked off and given another category as before. Typing moves nothing until you press **Move** or Enter. The calendar then shows that day, as after a drag; from **Overdue** it stays on today instead (see [Overdue to-dos](#overdue-to-dos)).

<img src="docs/images/menu.png" width="180" alt="Context menu"> <img src="docs/images/move-dialog.png" width="400" alt="Move to date dialog">

### Change an entry's category

Right-click an entry and choose **Change category…**, then pick the category. The entry and its indented lines move under that `#` heading in the same note, keeping their dates; a to-do stays a to-do. Moving a to-do line under another heading by hand would make it an event unless the `To do` sub-heading comes along.

### Turn an event into a to-do, or back

Right-click an event and choose **Make it a to-do**, or a to-do and choose **Make it an event**. The line and its indented lines stay in the same daily note and the same `#` category: a to-do goes under that category's `To do` sub-heading (made if the category has none), an event goes where a new event is added, above it. The line is kept as written: title, checkbox, links, tags and the `~` end. A to-do has no bar, so an event with a range keeps its `~` end and shows in the list under **To-dos** with its dates; a to-do with a `~` end gets a bar for them when it becomes an event. An item without a checkbox gets one (`- [ ]`) as a to-do, because only checked or unchecked items count under the sub-heading, and keeps it when it becomes an event again. The sub-heading stays, even when it is left empty. Long press does the same on a phone.

### Edit the title, copy or delete an entry

Right-click an entry for three more items; a long press opens the same menu on a phone.

- **Edit title…** opens a field with the title as written in the note, links, tags and markup included, selected. Only the title changes: the checkbox, the `~` end, trailing parentheses and the indented lines stay as they were. The title is everything after the marker and checkbox except a `~` date that ends the line, so a time such as `10:00` is part of it. An empty title is refused, and so is one that would change the entry's dates or checkbox, such as a title that ends in `~12-24` on an entry with no `~` end.
- **Copy to date…** works like **Move to date…**, with the same date field and limits, but the original stays. The copy goes under the same `#` category in that day's note, as the same kind (a to-do under the `To do` sub-heading, made if the category has none), in a note made from the template when the day has none. A range keeps its length, a task box starts open (a plain item stays plain) and indented lines are copied as written. Copying to the entry's own day adds a second line. The selected day stays; a notice says where the copy went, except on a phone whose calendar already shows those days.
- **Delete…** asks first, naming the entry and its days; the focus starts on **Cancel**. It removes the line and the lines indented under it, never the note or a heading, so a note can be left holding only its template; a child set apart by a blank line stays, as it does when the entry is moved. Delete is never held back for the sake of Undo. The calendar then shows a row under the day's name, `Deleted "title" (Mon, Dec 21)`, with its own **Undo**, **Copy lines** (an icon: the deleted lines onto the clipboard; a phone leaves it out while the row has its Undo) and a button to dismiss it; a screen reader is told when it appears. **When Undo works.** Only while the note is exactly as the delete left it, character for character: Undo then puts the lines back where they were and checks that the result is exactly the note from before the delete. Nothing is searched for or guessed, so lines never come back in the wrong place or twice. **Otherwise** the row has no Undo button and says why: *the note changed since the delete* (anything in the note, even another line, a sync, or a newer deletion that you dismissed), *First undo "…"*, with the name of a newer deletion or move that touches this note (in one note deletions and moves are undone newest first, and each undo makes the next one possible), or *the note was not found* (renamed or deleted outside Obsidian). Rows are recomputed shortly after the note changes (not on every keystroke), so Undo comes back if the note becomes exactly as the delete left it; a row offers Undo only while the note is, as far as the calendar knows, exactly as the delete left it, and the note is checked again when you press (nothing is written if it changed in between). A screen reader is told when a row loses or regains Undo; the row shows a short reason, with the full explanation as its tooltip. If the note is exactly as it was before the delete (Ctrl+Z in an open note), the row says so and leaves; nothing is written. **Copy lines** is on every row that cannot be undone and on every row on a computer; only a row that can be undone now, on a phone, leaves it out (its Undo brings the lines back, and the row gets Copy lines the moment Undo is off). Deletions in different notes do not wait for each other, and a note renamed or moved in Obsidian is followed. A row goes when it is undone, dismissed, or already back; a record is small, so up to 100 are kept; past that the oldest one that can no longer be undone goes first (else the oldest) and a notice offers its lines with **Copy lines**. **After a reload** of Obsidian or the plugin all rows are gone and the deleted lines stay deleted: Ctrl+Z in a note that is still open, or Obsidian's File recovery, are the only ways back. A delete from a note's own menu also shows a notice with **Undo** for 20 seconds; the command **Undo the last deletion or move** reaches the newest that can be undone from the keyboard. A note with Windows line breaks (`\r\n`) comes back byte for byte while it is not open in an editor; Obsidian itself saves an open one with `\n`. The rows sit in the list, so nothing covers the calendar's header; on every screen only the newest shows, with a `+2` button in that row (named `2 earlier deletions and moves`) that opens the rest, so the day's own entries stay in sight. Under its own day a row omits the day; the reason a row has no Undo is one short line, with the full explanation as its tooltip.

Typing parentheses at the end of a title keeps them in the title, before the `~` end; a line that already had them after the end keeps them there. All three are refused for a note with an unclosed code block or front matter, like every other change.

### Change when it starts or ends

Drag either end of a bar. The right end sets the last day; the left end sets the first day and keeps the last, so an entry on the 20th dragged by its left end to the 19th covers the 19th and the 20th. Neither end goes past the other. While you drag, the days it would cover light up and a card shows them; press Escape to cancel. To-dos have no bar, so no ends to drag; a `~` end written on one keeps it listed on every day up to that day. On a touch screen, hold the end for half a second first (see [Mobile and touch](#mobile-and-touch)).

An entry is written in the daily note of its first day, so a new first day moves its line, with the lines indented under it, to that day's note, made from your template when there is none, just as a move does; its last day stays as it was. The calendar then shows the new days, and a notice says where the entry went, except on a phone or tablet while the calendar shows it.

Or right-click an event and choose **Change dates…**, which also works from the keyboard and on a phone. It shows **Starts** and **Ends** as dates, with **Days** and the chips in between. A new start keeps the end, as dragging the left end does, so the number of days follows it. The days, the **−** and **+** buttons and the chips count from the start shown and move the end, and a new end keeps the start. The end is written the way the line had it: `~2026-12-24` stays a full date and `~12-24` a short one, with a year added only when the short form would mean another year. When the start changes, the dialog says which day's note the entry will move to. A start after the end is not accepted until you set the days or the end again, and neither is a date before 1970 or after 2099, such as the year 0019 that typing 19 into the year gives. To put a year right, type its four digits, as in **Move to date…**. Days that would end the entry after 2099 are refused too, and nothing is written until you press **Apply** or Enter. On a phone or tablet it opens with no field focused, so the keyboard stays down until you tap one.

### Select a day, check off and open notes

- Click a day to select it: the list below shows its entries. A click never opens a note, so the editor stays on what you are reading or writing.
- **Open note** next to the day's name in the list opens that day's daily note. For a day without one it reads **Create note** and makes it from your template, as adding an entry would. Ctrl-click (Cmd-click on macOS) opens it in a new tab.
- Click a bar or a row to open the daily note at that line, or choose **Open note** in its menu. With the calendar in the main area, a note that is already open in a tab opens in that tab.
- Click the box next to an event (square) or a to-do (round) in the list to check it, or right-click it (on a bar too) and choose **Mark done** or **Mark not done**. `[x]`, `[X]` and `[-]` (cancelled) read as done and every other mark, such as `[/]` or `[>]`, as open; the calendar writes only `[x]` or `[ ]` when you check or uncheck a line, and leaves every other mark as it is. A done bar has a paler fill and its title struck through; as a **Thin line** it is hollow, with an outline in its category's color.
- A title too long for its row in the list ends in …; point at it for the whole title.
- A dot under a date marks a day with a daily note, and a ring next to it unchecked tasks in that note.
- A bar that runs into the next week has a flat end where it is cut, and its title goes on in the next row where it stopped, so a long title reads across the rows. A word is never split into stray letters: it is cut only where both rows show at least four letters (two Korean syllables) of it. A shorter word goes on whole to a row that holds it, leaving the row before it empty, or, if no row holds it, ends in … in its own row. Otherwise only the last row shown ends in … when the title still does not fit. A title that fits in the first row leaves the rest of the bar plain. Point at any part of a bar for the whole title, its dates and its category. The entry's other rows and its line in the list light up with it, and pointing at the line, or moving to it with the keyboard, lights up its bars.
- The calendar can have a window of its own: run **Move current tab to new window** on it. Notes it opens then open in the main window, so the calendar stays in view.

### Overdue to-dos

When today is selected, **Overdue** lists unchecked to-dos from earlier days, the most recent first, with the year for those from another year. The arrow next to one moves it to today. Only the 10 most recent show at first, so an old backlog stays out of the way; **Show N more** lists the rest. One you check stays in its place, struck through, until you select another day, so a slip is undone by clicking its box again. Moving one with **Move to date…** or **Change category…** keeps today and the list where they were, so you can go on down the list: the row leaves **Overdue**, or shows its new date or category. On desktop a notice also says where it went. On a phone or tablet it is left out while the calendar shows the day the entry is on, since it would cover the calendar's header; a move to a day outside the weeks shown still gets one. To stop listing them, turn off **Show overdue to-dos** in the settings.

### Moving between dates

- The wheel over the calendar scrolls a week at a time. On a trackpad, a flick moves a week or two, and fingers that keep moving go on; a pinch does not scroll it. On a touch screen, swipe sideways over the weeks. The header shows the month of the top row.
- **‹** and **›** jump by month, and **Today** comes back.
- **Whole month** keeps the month whole whenever the pane fits its weeks and the start of the list below them; the list then scrolls. A pane a little short for that, as a laptop window is for a month with six rows, shows fewer bar rows instead (the rest as `+N`). Only a pane too short even with one bar row a day (under about 590 px for a month with six rows, 520 px for five, at the default sizes) shows one week. Scrolling with the wheel or a swipe keeps the rows you see; only stepping into a month that does not fit folds it. **‹** and **›** then step one week, and **Today** shows this week; the whole month comes back as soon as the month you reach fits. The list scrolls on its own under the weeks when there is room for a good part of it; otherwise, as in a phone held sideways, the whole pane scrolls down to it. After you drop an entry into one of the weeks a drag opens, that week stays in view with the drop day selected.
- On a phone or tablet the screen does not grow, so the week rows adapt to it: they show fewer bar rows, down to one, when that keeps the list in view (the rest show as `+N`). A phone upright shows the whole month with one bar row a day and the list below; a tablet shows it with two.
- To always see the same number of weeks, set **Weeks shown** in the settings (see [Settings](#settings)). The calendar then shows that many weeks and never folds to one week; the list below scrolls instead. **‹**, **›** and the wheel step one week, and **Today** shows this week first. With one or two weeks shown, a drag opens the weeks after them as in the one-week view.

| Light | Dark |
| --- | --- |
| <img src="docs/images/calendar-light.png" width="300" alt="Light theme"> | <img src="docs/images/calendar-dark.png" width="300" alt="Dark theme"> |

### Keyboard

- **Tab** reaches the header's buttons, one day of the calendar (the selected one when it is in view), the list's **Open note** and sort buttons, and each row of the list.
- In the calendar, the arrow keys move the selection a day or a week, **Home** and **End** to the ends of the week, and **Page Up** and **Page Down** a month; the list below follows, and so does the calendar into other weeks and months.
- **Enter** opens the selected day's note (or creates it, as **Create note** does), and **Shift+Enter** adds an entry to it.
- In the list, **↑** and **↓** move between rows. **Enter** opens the entry, **Space** checks or unchecks it, and the menu key or **Shift+F10** opens its menu.
- After an edit from a row's menu the focus stays on that entry, wherever in the list it now is.
- After **Undo** the focus goes to the entry that is back, when the selected day lists it. After a dismiss it goes to the next Undo row, or the first entry.
- In a dialog, **Tab** stays inside it, and keys never reach the calendar behind. In the add dialog the categories are one **Tab** stop and the types another; the arrow keys choose within each.
- Commands: **Go to today** (which also moves the keyboard into the calendar), **Show previous month or week**, **Show next month or week**, **Add entry to today**, **Add entry to the selected day**, **Open the selected day's note** and **Close notices**. Give them hotkeys in Settings → Hotkeys.
- A notice that stays until you click it also closes with **Escape** while the keyboard is in the calendar, or with the command **Close notices** from anywhere else. Both close all of them at once and leave the keyboard where it is. At most three stay; a fourth takes the place of the oldest.
- For a screen reader, each row says its category and that it has a menu, and every notice is read out, whether or not the calendar is open. In a high contrast theme of the system, such as Windows', the calendar is drawn in the system's colors.

## Settings

Settings → **Sidebar Calendar** is grouped the same way as below.

- **Language (언어)** [default: Obsidian's language if it is Korean, otherwise English]: English or Korean, for the calendar, the list under it, menus, dialogs, notices, command names, the ribbon button and the settings tab. A change shows in an open calendar at once, and every month, weekday and date the calendar draws follows it too (in Obsidian's own form of the language, such as `en-GB`, when it is one).

**Daily notes**

- **Daily note template**: The template the core **Daily notes** plugin uses, such as `Templates/Daily`. **Open template** opens it in a new tab; **Daily notes settings** jumps to the core plugin's settings to choose another one. When the core plugin is off, or no template is set or found, the row says what to do and offers the matching button (**Core plugins** or **Daily notes settings**).
- Warnings about the core settings appear under it: a missing folder, daily notes in a folder the settings do not name, or left outside the one they name, notes that do not match the date format, or a format with month or weekday names. See [Troubleshooting](#troubleshooting).

**Categories**

Each top-level heading of the template is a category. For each one:

- the switch turns it on or off. A category that is off is not shown on the calendar and is not offered when you add an entry;
- the colored dot picks its color from the theme's colors, and **+** picks any color.

A new category gets the next unused color of blue, orange, green, purple, red, cyan, pink and yellow. Titles on the bars are black or white, whichever reads better on the color.

A heading removed from the template stays in the list with its color, so putting it back restores it. Once the template has been read without it, a trash button deletes it for good. While the template cannot be read (core plugin off, no template set, template not found), nothing is deleted.

**Calendar**

- **Start week on** [default: Monday where Obsidian's language starts the week on Monday, otherwise Sunday]: Sunday or Monday. The default is chosen once, when the plugin is first installed.
- **Weeks shown on desktop and tablet** and **Weeks shown on phone** [default: Whole month]: **Whole month**, or 1 to 6 weeks. A phone has its own setting because its pane is much shorter; both are shown on every device, the one for the device you are on first, so you can set up the phone from the phone. **Whole month** shows the month's weeks, or one week when the pane is too short for them and the start of the list below (see [Moving between dates](#moving-between-dates)). A number always shows that many weeks, and the list below scrolls instead; on a pane too short even for that, the whole pane scrolls down to the list. On a phone or tablet the weeks show fewer bar rows when that keeps the list in view; on a desktop, the whole month does so only rather than fold to one week. On a phone used with one hand, **2** weeks works well: this week and the next, with the list under your thumb.
- **Bar style** [default: Bar with title]: **Bar with title** or **Thin line**. If one-day entries crowd the calendar, **Thin line** or fewer **Bar rows per week** keep it readable.
- **Bar rows per week** [default: 3]: More entries than this show as `+N`. The number next to the slider is the current value. On a phone or tablet fewer may show, so the list stays in view; on a desktop, only when the whole month would otherwise fold to one week.

**Entries and to-dos**

- **Show overdue to-dos** [default: on]: List earlier days' unfinished to-dos on today.
- **To-do sub-heading** [default: To do]: Tasks under a sub-heading (`##` or deeper) with this name are to-dos. The name is not case-sensitive. The section ends at the next heading of the same or a higher level. Items without a checkbox there are ignored. Renaming it does not rename the sub-headings already in your notes: their to-dos would show as events. When you rename it, the setting says how many sub-headings still have the old name, so you can rename them yourself.
- **To-do sub-heading level** [default: `######`]: The level used when adding a to-do writes the sub-heading into a category that has none, unless the template has the sub-heading under that category: then the template's level is used. Moving the last to-do away removes a sub-heading at this level that the template does not have, once nothing else (text, or a deeper heading) is left under it; a sub-heading at another level is yours and stays. An existing sub-heading is used at any level.
- **Show items without a checkbox** [default: off]: Also read plain list items (`- …`) outside the to-do sub-heading as entries.

The button at the right of the list header sorts the list, and can hide completed entries from the list and the calendar.

## FAQ

### My entries don't show up.

Check that:

- the line has a checkbox (`- [ ]`), or **Show items without a checkbox** is on;
- it is a top-level item under a `#` heading of your template;
- that heading is turned on under **Categories** in the settings.

When the selected day has nothing to show but its note has list items that are not read, because they have no checkbox stand outside a top-level heading, or stand under one that differs from a category only in capital letters or spaces (`# work` for `# Work`), a line under the day's hint says which and how to write them.

If the whole calendar is empty, see [Troubleshooting](#troubleshooting).

### I closed the calendar. How do I get it back?

Click **Open sidebar calendar** in the left ribbon, or run **Sidebar Calendar: Open calendar** from the command palette. The core Daily notes plugin has a calendar icon in the ribbon too; that one opens today's note.

A phone has no ribbon: tap **☰** in the toolbar at the bottom and choose **Open sidebar calendar**, near the end of that menu. The calendar opens in the right drawer; swipe left from the right edge of the screen to show it again.

### Can I undo a change?

Changes to a note that is open for editing go through its editor, so Ctrl+Z works there. A note that is closed, or open only in reading view, is changed in its file, where Ctrl+Z does not reach. **Delete…** and every move to another day (a drag, **Move to date…**, the arrow in **Overdue**, a new first day) also leave a row with **Undo** in the day list. All other changes stay in one note, so Ctrl+Z there is their undo.

A move changes two notes, and its **Undo** puts both back:

- **The row is for the move just made.** It leaves when you select another day or move another entry, or when you dismiss it, though never while it has the keyboard focus. Nothing is lost by that: the plugin keeps watching the move, and the command **Undo the last deletion or move** still undoes it. The command takes the newest of all deletions and moves first, with a row or without.
- It works while each note is either exactly as the move left it, or exactly as it was before the move, and writes only to the ones still as the move left them. The result is checked as for a delete.
- **After Ctrl+Z in only one of the two notes** the entry is in neither note, or in both. The row then says `Now in neither note.` or `Now in both notes.`, a notice and a screen reader say it too, and **Undo** finishes the job. A row that had left comes back for this, and stays until it is resolved or you dismiss it, which ends the watch. After Ctrl+Z through several moves into one note, **Undo** still puts an entry back in the note it came from, as long as the plugin is sure that no form of it is in the other.
- **If a note changed in another way**, Undo is off and nothing is written. If the entry is in neither note then, the row says so and stays in sight, and **Copy lines** has its lines as they were.
- Once both notes are back as they were before the move, by Ctrl+Z or by moving the entry back, the row leaves. It returns if Ctrl+Z after an Undo takes the entry out of its note again.
- A daily note made for the move stays, as it was right after it was made: the plugin deletes no note you may be using.
- If the old note cannot be written during a move (locked by a sync or another app), the entry is in both notes. A notice says so, and the row's **Undo** takes it out of the new one.
- Moves and deletes are undone newest first in one note, up to 100 are kept, and all are gone after a reload. The row of a delete stays until you dismiss it. When it waits for a move whose row has left, the command undoes that move.

A daily note created for a move or an add that is then refused is removed again.

### Does it work on mobile?

Experimentally, since 0.2. See [Mobile and touch](#mobile-and-touch).

### Does it sync with Google Calendar or other calendars?

Not yet. It only reads and writes your daily notes for now; syncing with other calendars is planned.

## Mobile and touch

Touch support is new in 0.2 and has not been tested much on real devices yet; please report problems in Issues. Touch differs from the mouse only in how a gesture starts, so a swipe still scrolls the pane.

**Where the calendar is on a phone.** It lives in the right drawer: swipe left from the right edge of the screen. The first time the plugin runs on a device it opens the drawer with the calendar in it, also on a phone whose vault was synced from a desktop that already had it. If it is not there, tap **☰** in the bottom toolbar and choose **Open sidebar calendar**, or run **Sidebar Calendar: Open calendar** from the command palette. A phone has no ribbon.

- **Add an entry:** touch and hold a day for half a second (the phone buzzes where it can), then drag across days and lift. Holding a day and lifting without moving adds an entry for that day (double-tap is not reliable on touch screens). After the add, the list shows the day it went to.
- **Move an entry:** touch and hold its bar for half a second, or its row in the list for a little longer, about 0.8 s (the list is what your thumb scrolls, so a thumb resting there while you read and then scrolling still scrolls). The phone buzzes and the entry lifts into a card above your finger, and every week of its bar and its row in the list are outlined; drag it to another day and lift. A finger lifted while still flicking puts nothing down, so a hold that turns into a scroll moves nothing. The list then shows the day it went to.
- **Open an entry's menu** (**Open note**, **Mark done**, **Change dates…**, **Move to date…**, **Make it a to-do** or **Make it an event**, **Copy to date…**, **Edit title…**, **Delete…**, **Change category…**): touch and hold its bar or row for half a second and lift without moving. A shorter tap on a row opens its note at that line.
- **See an entry as one:** touch any part of its bar, or its row in the list, and every week of its bar and its row light up, until you touch something else in the calendar or the calendar changes (another week, an edit). A touch that turns into a scroll leaves lit what was lit before it. A bar cut at the end of a week has a dotted edge there, and so does its next part in the row below.
- **Change when an entry starts or ends:** touch and hold the left or right end of its bar for half a second, as you hold a bar to move it. The phone buzzes, a card above your finger shows the entry's days, and you drag that end to another day and lift. A swipe or a scroll that starts on an end without the hold swipes or scrolls, and an end held and lifted without moving opens the entry's menu, as the rest of the bar does. Each end takes the bar's first or last 20 px, and on a one-day bar a third of it each, so a hold in the middle still picks the entry up. The menu's **Change dates…** sets both dates and is easier on a narrow bar.
- **Other weeks:** swipe left over the weeks for the next week, right for the one before. So a right swipe that starts on the weeks steps back a week and leaves the drawer open; to close the drawer, swipe right on the list below the weeks, or tap outside the drawer. **‹** and **›** in the header do the same in a view of a few weeks. Tapping a day selects it, as a click does on desktop, and keeps the drawer open; **Open note** in the list opens its note.
- **Weeks shown on phone:** **Whole month** shows the whole month with fewer bar rows, so the list fits below it. With one hand, **2** weeks works well: this week and the next, with the list under your thumb. Held sideways, a phone shows one week and you swipe the pane up to reach the list.
- **Reach another week while dragging:** hold the drag just above or below the weeks; they slide one week at a time, and that edge of the weeks lights up. When the pane shows one or two weeks, a drag under way opens the weeks after them as well, and the list moves down until you let go.
- **Cancel a move:** lift your finger outside the weeks. A range of days or a bar's end lifted there keeps the last day it reached.
- **Add to today with one hand:** put **Sidebar Calendar: Add entry to today** in the mobile toolbar, under **Settings → Toolbar → Manage toolbar options**.

## Troubleshooting

### The calendar is empty after moving my daily notes or the template

The calendar finds your notes and categories through the core **Daily notes** settings only, so they must agree with where the files are now. When something does not, a warning at the top of the calendar says what; click its title to fold it.

1. Check that the core **Daily notes** plugin is on (Settings → **Core plugins**). While it is off, the calendar reads nothing and says so.
2. Open Settings → **Daily notes** and check **New file location**. It must be the folder that holds your daily notes (sub-folders inside it count too). Folder names are case-sensitive: `daily` does not match a folder named `Daily`. The calendar shows a warning when the folder is missing (and where notes named like daily notes are), or when only its case differs; in that case new entries go into the existing folder rather than a second one. Notes outside that folder are never read. Daily notes left at the vault root (or the default location for new notes) when you set the folder are named in a warning when they hold one of your categories as a top-level heading, and their days get no second note in the folder; move them into it. Renaming the folder in Obsidian does not update this option, so the plugin shows a notice when you do. Like the core plugin, the calendar never creates this folder: while it is missing, adding an entry is refused with a notice naming it, so create the folder or fix the option first. Folders a nested format adds inside it (`YYYY/MM/…`) are created as needed, as the core plugin does.
3. With the option left empty, daily notes go where the core plugin puts them: Obsidian's **Default location for new notes** (Settings → Files and links) when that is a folder that exists, otherwise the vault root. Since other notes share that place, only notes at exactly the path the format gives count there, not ones in its sub-folders; a lone `Meetings/2026-12-03.md` is not a daily note then. If you moved your daily notes into a folder without setting **New file location**, the calendar still recognizes them: notes named in the date format that have one of your categories as a top-level heading (`# Work`). It names their folder in a warning, and refuses to add an entry to a day whose note is there (with a notice naming the note), so that day never gets a second note. Set **New file location** to that folder. Notes named by date without a category heading, such as meeting notes in `Meetings/`, are left alone: no warning, and adding to their days works as usual. A folder you archive old daily notes into is named too, and the warning stays; their days then show no note, and still get no second one.
4. Check **Date format**. Each note's file name must match it exactly, for example `2026-12-03` for `YYYY-MM-DD`. If the format contains day or month names (`ddd`, `MMMM`), the names must be in Obsidian's current language. Like the core plugin, the calendar does not read notes named in a previous format or in another language, but it counts them in a warning and refuses to add an entry to their day (with a notice naming the note), so that day never gets a second note. Set the format back, or rename those notes. Swapping `DD-MM-YYYY` and `MM-DD-YYYY` cannot be detected: old notes are then read as other dates, as in the core plugin.
5. Check **Template file location**. If you moved or renamed the template, point this option at it again. While the template cannot be found, the calendar keeps using the categories it last read from it and shows a warning; nothing is deleted. No new daily note is created meanwhile, so adding an entry to a day without a note is refused with a notice.
6. The calendar picks up changes to these settings within a couple of seconds. If it still looks stale, run the command **Reload entries**.

### A warning says a note could not be read

The file is there but cannot be opened: iCloud or OneDrive may not have downloaded it to this device, or another app may be blocking it. The warning names the note. Its entries are left out, and every other note is shown as usual. The calendar tries again every few seconds and shows the entries once it can read the file.

### My settings changed, or were reset

The plugin's settings are in `data.json`, in its folder under `.obsidian/plugins/sidebar-calendar/`. When a sync brings settings from another device while Obsidian is open, the calendar takes them up at once, and never saves its older values over them. If the file is damaged and cannot be read when the plugin starts, the plugin starts with the default settings, keeps a copy of the damaged file beside it (`data-damaged-…json`), and says so in a notice with the path. If it is damaged while Obsidian is open, the settings in use are kept, and the next save makes the copy first. If no copy can be made, the file is left alone and changes to the settings are not saved until you repair or delete it; a notice says that too.

### An entry I added or changed did not appear, or a note was not written

Every edit that cannot be made shows a notice saying why, which stays until you click it or close it [from the keyboard](#keyboard); a notice that only confirms a change goes away by itself. The plugin refuses to edit a note whose structure it cannot read safely, such as one with an unclosed code block (` ``` ` or `~~~`) or unclosed front matter (`---`). A line like ` ```npm test``` failed ` is inline code, not a code block, and does not count. If the note changed since the calendar drew the entry (a sync arrived, or you edited the line), the edit is refused; try again. If a move finds its source changed before it can remove the entry, the entry ends up in both notes and a notice tells you to remove one. If a note for that day already exists in a sub-folder of the daily notes folder, the entry is written there rather than into a new note.

## Development

```bash
npm install      # Node 22 or later
npm run dev      # rebuild main.js on every change
npm run build    # production build
npm test && npm run lint
```

Clone into `<vault>/.obsidian/plugins/sidebar-calendar` to try it in a vault.

## License

[MIT](LICENSE)
