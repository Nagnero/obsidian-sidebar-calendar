# Troubleshooting

[README](../README.md) · **English** · [한국어](ko/troubleshooting.md)

- [An entry does not show up](#an-entry-does-not-show-up)
- [The calendar is empty](#the-calendar-is-empty)
- [The calendar is gone](#the-calendar-is-gone)
- [A change was refused](#a-change-was-refused)
- [A note could not be read](#a-note-could-not-be-read)
- [My settings were reset](#my-settings-were-reset)
- [Report a problem](#report-a-problem)

## An entry does not show up

Check that:

- the line has a checkbox (`- [ ]`), or **Show items without a checkbox** is on in the settings;
- the line is not indented, and is under a `#` heading that your template has too, spelled the same way;
- that category is switched on under **Settings → Sidebar Calendar → Categories**;
- **Show completed** is on in the list's sort button, if the entry is done.

Select the day: if its note has items that are not read, the list often says why. All the rules are in [Writing entries](writing-entries.md#which-lines-are-not-entries).

## The calendar is empty

The calendar finds your notes and categories only through the core **Daily notes** settings, so these must match where your files are. When they do not, a warning above the calendar says what is wrong. Click its title to fold it.

1. **Is Daily notes on?** Check **Settings → Core plugins**. While it is off, nothing is read.
2. **Does the template have a top-level heading?** Without one, such as `# Work`, there are no categories and nothing shows. The warning has a button that opens the template.
3. **Is New file location the folder with your daily notes?** See [the folder](#the-folder).
4. **Does Date format match the names of your notes?** See [the date format](#the-date-format).
5. **Does Template file location point to your template?** See [the template](#the-template).

The calendar takes up a change of these settings within a couple of seconds. If it still looks out of date, run the command **Reload entries**.

### The folder

- The folder's sub-folders count too. Notes outside it are not read.
- Folder names are case-sensitive: `daily` does not match a folder named `Daily`. A warning says so, and until you fix it new entries go into the existing folder rather than a second one.
- **The folder is missing.** Like the core plugin, the calendar never creates it, and refuses to add entries until you create it or fix the setting. The warning says where notes named like daily notes are. Folders that the date format adds inside it (`YYYY/MM/…`) are created as needed.
- **You renamed the folder.** Obsidian does not update the setting. A notice reminds you.
- **You set a folder and left notes behind** at the vault root or in the default location for new notes. If they have one of your categories as a top-level heading, a warning names them. Move them into the folder.
- **The setting is empty.** Daily notes then go where Obsidian puts new notes (**Settings → Files and links → Default location for new notes**), or the vault root if that is not a folder that exists. Other notes share that place, so only a note at exactly the path the date format gives counts: `Meetings/2026-12-03.md` does not.
- **The setting is empty and you moved your daily notes into a folder.** Notes named in the date format that have one of your categories as a top-level heading are recognized, and a warning names their folder. Set **New file location** to it. A folder where you archive old daily notes is named too, and that warning stays. Notes named by date without such a heading, such as meeting notes, are left alone.

**No second note for a day.** When a day seems to have a note that the settings do not reach, the calendar shows none for that day, and refuses to add to it with a notice that names the note. If a day's note is in a sub-folder of the daily notes folder, entries go into that note.

### The date format

- A file name must match the format exactly, for example `2026-12-03` for `YYYY-MM-DD`.
- Month and weekday names in a format (`MMMM`, `ddd`) must be in Obsidian's current language.
- Notes named in an earlier format or another language are not read, as in the core plugin. A warning counts them, and their days get no second note. Set the format back, or rename the notes.
- Swapping `DD-MM-YYYY` and `MM-DD-YYYY` cannot be detected: old notes are then read as other dates, as in the core plugin.

### The template

If you moved or renamed the template, choose it again under **Template file location**. Until then the calendar keeps the categories it last read and deletes nothing, but it creates no new daily notes, so adding to a day without a note is refused.

## The calendar is gone

Click **Open sidebar calendar** in the left ribbon, or run **Sidebar Calendar: Open calendar** from the command palette. The other calendar icon in the ribbon belongs to the core Daily notes plugin and opens today's note. On a phone, see [Find the calendar](mobile.md#find-the-calendar).

## A change was refused

A notice says why, and stays until you click it or [close it from the keyboard](keyboard.md#notices). The usual reasons:

- **The note has an unclosed code block** (` ``` ` or `~~~`) **or unclosed front matter** (`---`). The plugin cannot tell safely where to write, so it does not touch the note. Close the block and try again. A line such as ` ```npm test``` failed ` is inline code and does not count. A template with an unclosed block makes no daily notes.
- **The note changed** since the calendar drew the entry, by a sync or your own edit. Try again.
- **The note is still being saved.** Try again.
- **The entry was copied but not removed.** If the old note changes in the middle of a move, the entry can end up in both notes. The notice asks you to remove one.

## A note could not be read

The file exists but cannot be opened. iCloud or OneDrive may not have downloaded it to this device, or another app may be blocking it. The warning names the note, and only its entries are missing. The calendar tries again every few seconds and shows them once it can.

## My settings were reset

The settings file, `.obsidian/plugins/sidebar-calendar/data.json`, was damaged.

- **Found when the plugin starts:** it starts with the default settings, keeps a copy of the damaged file beside it (`data-damaged-….json`), and a notice gives the path.
- **Found while Obsidian is open:** the settings in use are kept, and the next save makes the copy first.
- **No copy can be made:** the file is left alone, and changes to the settings are not saved until you repair or delete it. A notice says so.

## Report a problem

Open an [issue](https://github.com/Nagnero/obsidian-sidebar-calendar/issues/new/choose). The form asks for what is needed to reproduce it. Leave out private text: a made-up note with the same problem is best.
