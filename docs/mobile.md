# Phones and tablets

[README](../README.md) · **English** · [한국어](ko/mobile.md)

> [!NOTE]
> Touch support is experimental. It has been tried in Obsidian's mobile emulation on a desktop, not yet on real phones and tablets. Please report problems in [Issues](https://github.com/Nagnero/obsidian-sidebar-calendar/issues).

## Find the calendar

The calendar is in the right drawer: swipe left from the right edge of the screen. The first time the plugin runs on a device, it opens the drawer for you, also when the vault was synced from a desktop.

If the calendar is not there, tap **☰** in the bottom toolbar and choose **Open sidebar calendar**, near the end of the menu. Or run **Sidebar Calendar: Open calendar** from the command palette. A phone has no ribbon.

## Gestures

A swipe scrolls as usual. A gesture that changes something starts with a hold, and the device buzzes when it has picked something up, where it can.

| To do this | Do this |
| --- | --- |
| Select a day | Tap it. The drawer stays open. **Open note** in the list opens its note |
| Open an entry's note | Tap its bar or its row |
| Add an entry | Hold a day for half a second, drag to the last day and lift. For one day, lift without moving |
| Move an entry | Hold its bar for half a second, or its row in the list for about 0.8 seconds. Drag it to another day and lift |
| Change its first or last day | Hold the left or right end of its bar for half a second, drag to another day and lift |
| Open its menu | Hold its bar or row for half a second and lift without moving |
| See other weeks | Swipe left over the weeks for the next one, right for the one before |
| Close the drawer | Swipe right on the list below the weeks, or tap outside the drawer |

The menu has the same items as [on a desktop](using-the-calendar.md#the-entry-menu).

## Good to know

- **Holding.** The entry lifts into a card above your finger, and all its bars and its row are outlined. When you hold an end, the card shows the entry's days.
- **Rows take a longer hold**, because the list is what your thumb scrolls. A thumb that rests there and then swipes still scrolls.
- **Flicking puts nothing down.** If your finger lifts while it is still moving fast, nothing moves or is added.
- **The ends of a bar** are its first and last 20 px. On a one-day bar each takes a third, so hold the middle to pick the entry up. **Change dates…** in the menu is easier on a narrow bar.
- **Cancel** a move by lifting outside the weeks. A range or the end of a bar lifted there keeps the last day it reached.
- **Other weeks while dragging.** Hold the drag just above or below the weeks. They slide one week at a time, and that edge lights up. In a view of one or two weeks, a drag opens it to three until you let go.
- **One entry at a glance.** Touch any part of a bar, or a row, and all its bars and its row light up, until you touch something else in the calendar or the calendar changes. A touch that becomes a scroll keeps what was lit before. A bar cut at the end of a week has a dotted edge there, and so does its next part.
- **Fewer notices.** A notice would cover the calendar's header, so after a move, a copy or a change of first day, category or type, it is left out while the calendar shows the entry's new days. You still get one when they are out of view, or when you made the change from a note's own menu.
- **Dialogs** for changing dates open without the keyboard. It comes up when you tap a field.

## Choose how many weeks to show

The weeks show fewer bars, down to one a day, to keep the list in view; the rest are counted as `+N`. Upright, a phone shows the whole month with one bar a day and the list below, and a tablet shows two. Sideways, a phone shows one week, and you swipe the pane up to reach the list.

For one-handed use, set **Weeks shown on phone** to **2** in the [settings](settings.md#calendar): this week and the next, with the list under your thumb. **‹** and **›** then move a week.

## Add to today with one tap

Put the command **Sidebar Calendar: Add entry to today** in the mobile toolbar, under **Settings → Toolbar → Manage toolbar options**.
