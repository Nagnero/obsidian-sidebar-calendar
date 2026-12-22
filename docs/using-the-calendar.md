# Using the calendar

[README](../README.md) · **English** · [한국어](ko/using-the-calendar.md)

This page describes the mouse. Every change can also be made from the [keyboard](keyboard.md) and by [touch](mobile.md).

- [Select a day and open its note](#select-a-day-and-open-its-note)
- [Add an entry](#add-an-entry)
- [Move an entry](#move-an-entry)
- [Change when an entry starts or ends](#change-when-an-entry-starts-or-ends)
- [The entry menu](#the-entry-menu)
- [Check entries off](#check-entries-off)
- [Overdue to-dos](#overdue-to-dos)
- [Sort the list and hide completed entries](#sort-the-list-and-hide-completed-entries)
- [Reading the calendar](#reading-the-calendar)
- [Move through the weeks](#move-through-the-weeks)
- [How many weeks fit](#how-many-weeks-fit)
- [Typing a date in a dialog](#typing-a-date-in-a-dialog)

## Select a day and open its note

- Click a day to select it. The list below shows its entries. A click never opens a note, so the editor stays on what you are reading or writing.
- **Open note**, next to the day's name in the list, opens its daily note. For a day without one the button says **Create note** and makes it from your template. Ctrl-click (Cmd-click on macOS) opens it in a new tab.
- Click a bar or a row in the list to open the daily note at that line.
- With the calendar in the main area, a note that is already open in a tab opens in that tab.
- The calendar can have its own window: run Obsidian's command **Move current tab to new window** on it. Notes you open from it then open in the main window, so the calendar stays in view.

## Add an entry

Drag across days, or double-click one day. Pick a category, pick **Event** or **To do**, type a title, and press Enter or **Add**.

<img src="images/add.png" width="560" alt="The dialog that adds an entry">

- A range of days can only be an event.
- For a single day, a title that ends in `~12-27` makes the entry last until December 27. The dialog shows how under the title.
- That end must be a real day from 1970 to 2099, and one written with its year must not be before the day you add to. Until it is right, the dialog says what is wrong and adds nothing.
- For a range you dragged, a `~` date typed in the title is not read as an end; it stays in the title.
- The day is then selected, so the list shows the new entry, even a to-do, which has no bar.
- If the day has no daily note, it is made from your template. If the add is then refused, that new note is removed again.

## Move an entry

Drag a bar, or a row from the list, onto another day. The entry keeps its length, and its indented lines go with it to that day's note, which is made from your template if there is none.

<img src="images/move.png" width="320" alt="Moving an entry by dragging it">

- To reach other weeks while you drag, turn the wheel over the calendar, or hold the drag just above or below the weeks. They then slide one week at a time, and that edge lights up.
- Press Escape, or let go outside the weeks, to cancel.
- Afterwards the day it went to is selected and in view, a notice says where it went, and the list has a row with [**Undo**](undo.md#undo-a-move).

**Move to date…** in the entry's menu does the same without dragging. The dialog previews the new range, with the year of any date outside this year or the entry's own, and of an end in another year than its start. Nothing moves until you press **Move** or Enter.

<img src="images/move-dialog.png" width="400" alt="The Move to date dialog">

## Change when an entry starts or ends

Drag either end of a bar.

- The right end sets the last day. The left end sets the first day and keeps the last: dragging the left end of an entry on the 20th to the 19th makes it cover both days.
- Neither end goes past the other. While you drag, the days it would cover light up and a card shows them. Escape cancels.
- An entry is written in the note of its first day, so a new first day moves its line and indented lines to that day's note, as a move does. A new last day changes only the line.

**Change dates…** in the menu of an event sets both dates at once.

<img src="images/change-dates.png" width="400" alt="The Change dates dialog">

- A new **Starts** keeps the end, so the number of days follows. When the start changes, the dialog says which day's note the entry moves to.
- **Days**, the **−** and **+** buttons and the quick choices count from the start and move the end.
- A new **Ends** keeps the start.
- A start after the end is not accepted until you set the days or the end again.
- The end is written the way the line had it: `~2026-12-24` stays a full date, and `~12-24` stays short unless the short form would mean another year.
- Nothing is written until you press **Apply** or Enter.

A to-do has no bar and no **Change dates…**. Write its `~` end in the note.

## The entry menu

Right-click a bar or a row in the list. In a daily note, right-clicking an entry's line adds the same items, except **Open note**, to the editor's menu.

<img src="images/menu.png" width="190" alt="The entry menu">

| Item | What it does |
| --- | --- |
| **Open note** | Opens the daily note at the entry's line |
| **Mark done** / **Mark not done** | Checks or unchecks its box |
| **Change dates…** | Sets the first and last day of an event ([above](#change-when-an-entry-starts-or-ends)) |
| **Move to date…** | Moves the entry to another day ([above](#move-an-entry)) |
| **Copy to date…** | Copies it to another day ([below](#copy-to-date)) |
| **Edit title…** | Changes the title only ([below](#edit-title)) |
| **Make it a to-do** / **Make it an event** | Changes its type ([below](#make-it-a-to-do-or-an-event)) |
| **Change category…** | Puts it under another `#` heading ([below](#change-category)). Shown when there is another category |
| **Delete…** | Asks, then removes it ([below](#delete)) |

### Copy to date

Works like **Move to date…**, but the original stays.

- The copy goes under the same category, as the same type, in that day's note, which is made from your template if there is none.
- A range keeps its length. A checkbox starts open, an item without one stays without, and indented lines are copied as written.
- Copying to the entry's own day adds a second line.
- The selected day stays, and a notice says where the copy went.

### Edit title

Opens the title as it is written in the note, with its links, tags and formatting. The title is everything after the checkbox except a `~` date that ends the line, so a time such as `10:00` is part of it.

- The checkbox, the `~` end, parentheses after the end and the indented lines stay as they were. Parentheses you add at the end of a title become part of the title, before the `~` end.
- An empty title is refused, and so is one that would change the entry's dates or checkbox, such as a title ending in `~12-24` on an entry without an end.

### Make it a to-do, or an event

The line and its indented lines stay in the same note and category. A to-do goes under the category's `To do` sub-heading, which is made if there is none; an event goes after the category's other events.

- The line stays as written, `~` end included. An event with a range is then listed on its days without a bar, and a to-do with a `~` end gets a bar when it becomes an event.
- An item without a checkbox gets one when it becomes a to-do, because only items with a checkbox count under the sub-heading. It keeps the checkbox if you turn it back.
- The sub-heading stays, even when it is left empty.

### Change category

The entry and its indented lines go under the other `#` heading of the same note. Its dates stay, and a to-do stays a to-do. If you move a to-do's line by hand, put it under a `To do` sub-heading there too, or it becomes an event.

### Delete

The dialog names the entry and its days, and the focus starts on **Cancel**. Deleting removes the line and the lines indented under it, never a note or a heading, so a note can be left with only its template. An indented line set apart by a blank line stays, as it does in a move. The list then has a row with [**Undo**](undo.md#undo-a-deletion).

## Check entries off

Click the box of an event (square) or a to-do (round) in the list, or choose **Mark done** in the menu. You can do it from any day the entry covers. A done bar is paler, with its title struck through; as a **Thin line** it is hollow, with an outline in the category's color.

## Overdue to-dos

When today is selected, **Overdue** lists the unchecked to-dos whose last day has passed, the latest to end first, with the year of those from another year.

- The arrow next to one moves it to today. One that ran for several days then starts today and runs for as many.
- The first 10 are shown. **Show N more** lists the rest.
- One you check stays in place, struck through, until you select another day, so you can take back a slip.
- Moving one with **Move to date…** or **Change category…** keeps today selected, so you can go on down the list. The row leaves **Overdue**, or shows its new date or category, and a notice says where it went.
- What counts is the last day of a to-do. One with a `~` end is listed under **To-dos** through that day, and under **Overdue** from the day after.

To hide the group, turn off **Show overdue to-dos** in the [settings](settings.md#entries-and-to-dos).

## Sort the list and hide completed entries

The button at the right of the list's header sorts by **Start date**, **Note order**, **Unchecked first** or **Category**. Turning off **Show completed** hides done entries from the list and the calendar.

## Reading the calendar

- A dot under a date means the day has a daily note. A ring next to it means the note has an unchecked entry.
- `+2` under a day means two more entries than fit. Select the day to see them all in the list.
- Point at any part of a bar for its whole title, dates and category. The entry's other bars and its row in the list light up too, and pointing at a row, or moving to it with the keyboard, lights up its bars.
- A bar that goes on in the next week has a flat end there, and its title reads on in the next row. A title that fits in the first row leaves the rest of the bar plain.
- A word is cut between two rows only where both show at least four letters of it (two syllables in Korean). A shorter word goes on whole to a row that holds it, even if that leaves the row before it empty, or ends in … if no row holds it. Otherwise only the last row ends in …, when the title still does not fit.
- A title too long for its row in the list ends in …. Point at it for all of it.

| Light | Dark |
| --- | --- |
| <img src="images/calendar-light.png" width="300" alt="The calendar in the light theme"> | <img src="images/calendar-dark.png" width="300" alt="The calendar in the dark theme"> |

## Move through the weeks

- The wheel over the calendar moves a week at a time. On a trackpad a flick moves a week or two, and fingers that keep moving go on. A pinch does not move it.
- **‹** and **›** move a month, and **Today** comes back. In a view of one week or a set number of weeks, they move a week, and **Today** shows this week first.
- The header names the month of the top row.

## How many weeks fit

By default the calendar shows the **whole month**, as long as its weeks and the start of the list below fit in the pane.

- In a pane a little too short, the weeks show fewer bars and count the rest as `+N`.
- In a pane too short even for one bar a day, the calendar shows one week. At the default sizes that is below about 590 px for a month of six rows, and 520 px for five.
- The wheel keeps the number of rows you see. Only stepping into a month that does not fit folds it, and the whole month comes back when you reach one that does.
- With enough room under the weeks the list scrolls on its own. Otherwise the whole pane scrolls down to it.
- While you drag in a view of one or two weeks, the calendar opens to three. If you drop the entry in one of the weeks that opened, that week stays in view.

To always see the same number of weeks, use **Weeks shown** in the [settings](settings.md#calendar).

## Typing a date in a dialog

The dialogs take dates from 1970 to 2099. A start or a number of days that would make the entry end after 2099 is refused too. Until the dates are right, the dialog says what is wrong and writes nothing.

- **A year came out wrong, such as 0019?** Type its four digits again. A digit that cannot continue the year starts it over, so typing 19 and then 2026 gives 2026, at any speed, and with or without a click or Enter in between. A year half typed keeps its digits through a click or Enter.
- **Where the year comes first in the field** (as in Korean), 0020 and 0197 to 0209 can still become a valid year, so the next digits continue it: 20 and then 2026 gives 2020-02-06. Press Backspace first, or click the year and type all eight digits of the date. On an entry dated February 29, press Backspace first.
- **Where the year comes last** (as in US or UK English), a year typed after a 0 can be refused. Type the year again.

An entry in a note dated outside those years still shows on the calendar, and can be dragged, resized, checked off and given another category. Its date dialogs open with the same message, and accept it once you choose a day within the years.
