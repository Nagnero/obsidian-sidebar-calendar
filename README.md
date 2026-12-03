# Sidebar Calendar

A monthly calendar for the Obsidian sidebar. Your schedule lives in your daily notes, and entries that span several days are drawn as colored bars across the date cells. Requires the core **Daily notes** plugin with a template.

## Requirements

- Obsidian 1.7.2 or later, desktop or mobile.
- The core **Daily notes** plugin turned on (Settings → Core plugins), with a **Template file location** set to a note that has at least one H1 heading. The calendar uses that plugin's **Date format**, **New file location** and **Template file location**; it has no folder or format settings of its own.

The plugin reads those three options from the core plugin's own settings, which Obsidian does not expose as public API. Nothing else is read or changed outside your daily notes, and the plugin makes no network requests.

## Installation

### Manual

1. Open the [latest release](https://github.com/Nagnero/obsidian-sidebar-calendar/releases/latest) and download `main.js`, `manifest.json` and `styles.css`.
2. In your vault, create the folder `.obsidian/plugins/sidebar-calendar/` and put the three files in it. (`.obsidian` is hidden on macOS and Linux; on mobile, use a file manager or a sync app that shows it.)
3. Restart Obsidian, or reload the plugin list, then turn on **Sidebar Calendar** under Settings → Community plugins.

To update, replace the three files with the ones from a newer release.

### BRAT

1. Install and turn on **BRAT** from Settings → Community plugins → Browse.
2. Run the command **BRAT: Add a beta plugin for testing**, enter `https://github.com/Nagnero/obsidian-sidebar-calendar`, and pick the latest version.
3. Turn on **Sidebar Calendar** under Settings → Community plugins. BRAT keeps it updated.

The calendar opens in the right sidebar. Use the calendar icon in the ribbon, or the command **Open calendar**, to bring it back after closing it.

## Schedule in daily notes

The calendar reads the H1 headings of your core **Daily notes** template as kinds of entries. For example, with this template:

```markdown
# 업무

# 개인

# Journaling
오늘은…
```

`업무`, `개인` and `Journaling` are kinds. In a daily note, each top-level list item under a kind's H1 is one entry starting on that note's date:

```markdown
# 업무
- [ ] 보고서 제출
- [x] 부산 출장 ~10-23
  - 숙소 예약 완료
## 오후
- 14:00 회의

# 개인
- 14:00 치과

# Journaling
오늘은 바빴다.
```

- A section runs from the H1 to the next H1. Deeper headings inside it, like `## 오후`, do not end it.
- `[ ]` and `[x]` make an entry a task. Done entries are struck through in the list under the calendar.
- `~10-23`, `~10/23` or `~2026-10-23` at the end sets the last day. A month and day earlier than the note's date means next year. Parentheses are part of the title, and a range just before trailing parentheses (`출장 ~10-23 (회의)`) still counts.
- Indented items are notes about the entry and do not show on the calendar.
- Items under a `## To do` sub-heading inside a kind are listed for their day but get no bar. The region runs to the next heading of the same or a higher level, so `### Later` inside it is hidden too and a following `## 저녁` is not. Unchecked ones still count for the ring. Change the name under **Sub-heading hidden from the calendar** in the settings; it is not case-sensitive.

With **Daily notes** on in the settings, a dot under a date means that day has a daily note, and a hollow ring next to it means the note has at least one unchecked task (`- [ ]`) under an enabled kind. The ring belongs to the note's date, not to the other days a multi-day task covers. Clicking a date with a note opens it.

In **Settings → Sidebar Calendar**, each kind has a switch and a color. Turn off a heading that is not a schedule, like `Journaling` here, and its list items are not read or offered. Click the color dot to choose the theme's accent color or one of Obsidian's named colors, which follow the light or dark theme; the dashed `+` opens your system's color picker for any other color. The settings tab also shows whether the plugin found the template. When you add an H1 to the template, it becomes a kind; when you remove one, its settings are kept until you delete them.

The first row of the settings tab, **Language (언어)**, shows the tab in English (the default) or Korean. Only the settings tab changes language.

Each bar shows the entry's title inside it, cut with `…` when the day is too narrow, and a done task's title is struck through. Set **Bar style** to **Line** for thin bars without text.

Turn off **Show one-day entries** to draw only entries that span several days on the calendar. The list under the calendar still shows every entry of the selected day.

To add an entry from the calendar, drag across days or double-click a day, pick a kind, type a title, and press Enter. The entry is written as an open task, `- [ ] <title>` (with `~MM-DD` for a range), under that kind's H1 in the first day's daily note, after its last item outside the `## To do` region. A missing note is created from your template first, so the entry lands inside its structure. In the template, `{{title}}` is the formatted date as the core plugin fills it, and `{{date}}` (as `YYYY-MM-DD`, like core) / `{{date:FORMAT}}` give that note's own date. The core plugin gives the current date there, which is the same for the only note it creates, today's; the calendar also creates notes for other days. The kind you picked last is preselected next time. Clicking a bar or a list entry opens its daily note at that line.

To make an entry last several days, drag the right edge of its bar (where the entry ends) to another day; Escape cancels. Or right-click its bar, its entry in the list, or its line in the daily note, choose **Change duration…**, and set the number of days with the field or `−` and `+`, a chip (**1 day** to **1 week**), or the end date, then click **Apply** or press Enter. The `~MM-DD` at the end of the line is written, changed or removed for you. In a note that is open, the change goes through the editor, so you can undo it there.

The sort and filter button at the right of the list header orders the selected day's entries by **Start date** (the default: earlier start first, longer entries first, then title), **Note order** (as written in the daily notes), **Unchecked first** (open tasks, then plain items, then done tasks), or **Kind** (the template's heading order). The choice is saved and affects only the list, not the bars. Uncheck **Show completed** in the same menu to hide done tasks from both the list and the calendar; the choice is saved.

## Mobile and touch

Everything works on Obsidian for iOS, iPadOS and Android. Touch differs from the mouse only in how a gesture starts, so a swipe still scrolls the pane:

- **Add an entry:** touch and hold a day for half a second, then drag across days and lift. Holding a day and lifting without moving adds an entry for that day (double-tap is not reliable on touch screens).
- **Move an entry:** touch and hold its bar or its row in the list, then drag it to another day.
- **Open an entry's menu** (**Change duration…**, **Move to date…**): touch and hold its bar or row and lift without moving.
- **Change how long an entry lasts:** drag the right end of its bar; it moves at once, without a hold. The menu's **Change duration…** is easier on a narrow bar.
- Tapping a day or an entry works as a click does on desktop. Week-by-week scrolling with the mouse wheel has no touch gesture; use the arrows in the header.

## Troubleshooting

### The calendar is empty after moving my daily notes or the template

The calendar finds your notes and kinds through the core **Daily notes** settings only, so they must agree with where the files are now. When something does not, a warning at the top of the calendar says what; click its title to fold it.

1. Check that the core **Daily notes** plugin is on (Settings → **Core plugins**). While it is off, the calendar reads nothing and says so.
2. Open Settings → **Daily notes** and check **New file location**. It must be the folder that holds your daily notes (sub-folders inside it count too). Folder names are case-sensitive: `daily` does not match a folder named `Daily`. The calendar shows a warning when the folder is missing (and where notes named like daily notes are), or when only its case differs; in that case new entries go into the existing folder rather than a second one. Notes outside that folder are never read. Renaming the folder in Obsidian does not update this option, so the plugin shows a notice when you do. Like the core plugin, the calendar never creates this folder: while it is missing, adding an entry is refused with a notice naming it, so create the folder or fix the option first. Folders a nested format adds inside it (`YYYY/MM/…`) are created as needed, as the core plugin does.
3. With the option left empty, daily notes go where the core plugin puts them: Obsidian's **Default location for new notes** (Settings → Files and links) when that is a folder that exists, otherwise the vault root. Since other notes share that place, only notes at exactly the path the format gives count there, not ones in its sub-folders; `Meetings/2026-12-03.md` is not a daily note then.
4. Check **Date format**. Each note's file name must match it exactly, for example `2026-12-03` for `YYYY-MM-DD`. If the format contains day or month names (`ddd`, `MMMM`), the names must be in Obsidian's current language. Like the core plugin, the calendar does not read notes named in a previous format or in another language, but it counts them in a warning and refuses to add an entry to their day (with a notice naming the note), so that day never gets a second note. Set the format back, or rename those notes. Swapping `DD-MM-YYYY` and `MM-DD-YYYY` cannot be detected: old notes are then read as other dates, as in the core plugin.
5. Check **Template file location**. If you moved or renamed the template, point this option at it again. While the template cannot be found, the calendar keeps using the kinds it last read from it and shows a warning; nothing is deleted.
6. The calendar picks up changes to these settings within a couple of seconds. If it still looks stale, run the command **Reload events**.

### An entry I added or changed did not appear, or a note was not written

Every edit that cannot be made shows a notice saying why. The plugin refuses to edit a note whose structure it cannot read safely, such as one with an unclosed code block (` ``` ` or `~~~`) or unclosed front matter (`---`). A line like ` ```npm test``` failed ` is inline code, not a code block, and does not count. If the note changed since the calendar drew the entry (a sync arrived, or you edited the line), the edit is refused; try again. If a move finds its source changed before it can remove the entry, the entry ends up in both notes and a notice tells you to remove one. If a note for that day already exists in a sub-folder, the entry is written there rather than into a new note.

## Development

1. Clone this repository into `<your vault>/.obsidian/plugins/sidebar-calendar`.
2. `npm install` (Node 18+).
3. `npm run dev` to rebuild `main.js` on every change, or `npm run build` for a production build.
4. In Obsidian, reload (or restart), then enable **Sidebar Calendar** under Settings → Community plugins.
