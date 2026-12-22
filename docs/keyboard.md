# Keyboard and screen readers

[README](../README.md) · **English** · [한국어](ko/keyboard.md)

**Tab** reaches the header's buttons, one day of the calendar (the selected one when it is in view), the list's **Open note** and sort buttons, and each row of the list.

| Where | Keys | What they do |
| --- | --- | --- |
| Calendar | Arrow keys | Move the selection by a day or a week |
| | **Home**, **End** | Go to the first or last day of the week |
| | **Page Up**, **Page Down** | Move by a month |
| | **Enter** | Open the day's note, or create it |
| | **Shift+Enter** | Add an entry to the day |
| List | **↑**, **↓** | Move between rows |
| | **Enter** | Open the entry in its note |
| | **Space** | Check or uncheck it |
| | Menu key or **Shift+F10** | Open its menu |

The list follows the selected day, and the calendar follows into other weeks and months.

## Commands

Give these hotkeys under **Settings → Hotkeys**. None has one by default.

- **Open calendar**
- **Go to today** (also moves the keyboard into the calendar)
- **Show previous month or week**, **Show next month or week**
- **Add entry to today**, **Add entry to the selected day**
- **Open the selected day's note**
- **Undo the last deletion or move** (listed while there is one to undo)
- **Close notices** (listed while one stays on screen)
- **Reload entries** (reads all daily notes again)

## Where the focus goes

- After an edit from a row's menu, it stays on that entry, wherever in the list the entry now is.
- After **Undo**, it goes to the entry that is back, if the selected day lists it. After you dismiss an Undo row, it goes to the next Undo row, or else the first entry.
- In a dialog, **Tab** stays inside, and no key reaches the calendar behind. In the add dialog the categories are one **Tab** stop and the types another; the arrow keys choose within each.

## Notices

A notice that only confirms a change goes away by itself. One that tells you something was refused, or needs you to act, stays until you click it. To close those from the keyboard, press **Escape** while the focus is in the calendar, or run **Close notices** from anywhere else. Both close all of them and leave the focus where it is. At most three stay; a fourth replaces the oldest.

## Screen readers and high contrast

- Each day is read with its date, whether it has a daily note and unchecked tasks, and how many events it has.
- Each row is read with its state, its category and that it has a menu.
- Every notice is read out, whether or not the calendar is open.
- In a high contrast theme of the system, such as Windows', the calendar uses the system's colors.

This was checked in the app's accessibility information, not yet with a real screen reader's speech.
