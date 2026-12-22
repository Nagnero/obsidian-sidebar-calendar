# Sidebar Calendar

See the schedule in your [Obsidian](https://obsidian.md) daily notes on a monthly calendar in the sidebar, and add or move entries by dragging. Everything stays plain Markdown in your notes.

**English** · [한국어](README.ko.md)

<img src="docs/images/overview.png" width="640" alt="A daily note beside the calendar that shows its entries">

> [!NOTE]
> **Beta (0.5).** Tested on desktop Windows with Obsidian 1.12.7 and 1.15.1. Not yet tested on phones, tablets, macOS or Linux. Please report problems in [Issues](https://github.com/Nagnero/obsidian-sidebar-calendar/issues).

## Install

The plugin is not in Obsidian's community plugins list yet; it will be submitted after the beta. It needs Obsidian 1.8.7 or later. In a new vault, first allow community plugins: under **Settings → Community plugins**, press **Exit Restricted mode** (**Turn on community plugins** in older versions).

**With BRAT**, which also installs updates:

1. Under **Settings → Community plugins → Browse**, install and enable [BRAT](https://github.com/TfTHacker/obsidian42-brat).
2. Run the command **BRAT: Plugins: Add a beta plugin for testing** and enter `Nagnero/obsidian-sidebar-calendar`.
3. Enable **Sidebar Calendar** under **Settings → Community plugins**.

**By hand:**

1. Download `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/Nagnero/obsidian-sidebar-calendar/releases/latest).
2. Under **Settings → Community plugins**, press the folder button (**Open plugins folder**). Make a folder named `sidebar-calendar` there and put the three files in it.
3. Press the refresh button (**Reload plugins**) and enable **Sidebar Calendar**.

The calendar opens in the right sidebar.

## Quick start

**Nothing shows until the template of your daily notes has top-level headings, such as `# Work`.** Each one is a category of entries.

1. Make a note, for example `Templates/Daily`, with a heading for each category:

   ```markdown
   # Work

   # Personal
   ```

2. Choose it under **Settings → Daily notes → Template file location**. (Daily notes is a core plugin, on by default.)
3. In the calendar, double-click a day, type a title and press Enter. The entry is written into that day's daily note, which is made if there is none.

You can also write entries in the note yourself:

```markdown
# Work
- [ ] 10:00 Design review
- [ ] Conference trip ~10-23
## To do
- [ ] Review pull requests
```

- An item with a checkbox under `# Work` is an **event**, with a bar on the calendar.
- `~10-23` at the end makes it last until October 23.
- An item under a `To do` sub-heading is a **to-do**: listed for its day, without a bar.

More in [Writing entries](docs/writing-entries.md).

## If you already have daily notes

The calendar uses the folder and date format you have set for Daily notes, but it reads only items with a checkbox under a top-level heading of your template. Notes written another way show only a dot under their date.

| Before: not shown | After: shown |
| --- | --- |
| <pre>## Work<br>- Dentist 3pm<br>- [ ] Send invoice</pre> | <pre># Work<br>- [ ] 3pm Dentist<br>- [ ] Send invoice</pre> |

1. Add `# Work`, or any headings you like, to your template. New notes then work.
2. In the old notes you want on the calendar, change the headings to match. The rest can stay as they are; the plugin does not rewrite them. A `#` heading takes everything below it, `##` sections included, up to the next `#` heading. If other sections follow, make their headings `#` too, or move the calendar's section to the end of the note. Otherwise their tasks show as entries. The same goes for your template.
3. If you write plain bullets, turn on **Show items without a checkbox** in the plugin's settings instead of adding checkboxes.

When a day's note has items that are not read, the list under the calendar often says why.

## What you can do

- **Add:** double-click a day, or drag across several.
- **Move:** drag a bar, or a row in the list, to another day.
- **Change dates:** drag either end of a bar.
- **Check off:** click the box next to an entry in the list. To-dos left unfinished after their last day show under **Overdue** on today.
- **Everything else:** right-click an entry to edit its title, copy it, change its category, turn it into a to-do or delete it.
- **Undo:** after a move or a delete, press **Undo** in the list. Undo other changes with Ctrl+Z in the note, if it is open for editing.
- **Open a day's note:** click the day, then **Open note**. A click alone only selects the day.

Closed the calendar? Click **Open sidebar calendar** in the left ribbon.

## Learn more

- [Writing entries](docs/writing-entries.md): the note format in full
- [Using the calendar](docs/using-the-calendar.md): every action, what the marks under a date mean, and how the calendar fits its pane
- [Undo](docs/undo.md): what can be undone, and when
- [Keyboard and screen readers](docs/keyboard.md)
- [Phones and tablets](docs/mobile.md)
- [Settings](docs/settings.md)
- [Troubleshooting](docs/troubleshooting.md): an empty calendar, refused changes, warnings

It does not sync with Google Calendar or other calendars. That is planned; for now it only reads and writes your daily notes.

To work on the plugin, see [CONTRIBUTING](CONTRIBUTING.md). License: [MIT](LICENSE).
