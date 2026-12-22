# Settings

[README](../README.md) · **English** · [한국어](ko/settings.md)

Open **Settings → Sidebar Calendar**. Where your daily notes live is not set here: the calendar uses the folder, date format and template of the core **Daily notes** plugin.

<img src="images/settings.png" width="640" alt="The Sidebar Calendar settings">

## Language

English or Korean, for the calendar, its list, menus, dialogs, notices, command names, the ribbon button and this settings tab. Dates follow it too, in Obsidian's own form of the language when there is one, such as `en-GB`. A change shows at once.

Default: Korean if Obsidian is in Korean, otherwise English.

## Daily notes

**Daily note template** shows the template the core plugin uses, such as `Templates/Daily`. **Open template** opens it in a new tab, and **Daily notes settings** goes to the core plugin's settings. When the core plugin is off, or the template is not set or not found, the row says what to do and has the button for it.

Below it are warnings about the core settings: a missing folder, daily notes outside the folder that is set, notes that do not match the date format, or a format with month or weekday names. [Troubleshooting](troubleshooting.md#the-calendar-is-empty) explains each.

## Categories

Each top-level heading of the template is a category.

- The switch turns it on or off. A category that is off is not shown on the calendar and not offered when you add an entry.
- The colored dot chooses from the theme's accent and colors. **+** chooses any other color.
- A new category gets the first color not yet used of blue, orange, green, purple, red, cyan, pink and yellow. Titles on bars are black or white, whichever is easier to read.
- A heading you remove from the template stays here with its color, so putting it back restores it. The trash button deletes it for good. It appears once the template has been read without the heading, never while the template cannot be read.

## Calendar

| Setting | Default | What it does |
| --- | --- | --- |
| **Start week on** | Monday if Obsidian's language starts the week then, otherwise Sunday. Chosen once, at the first install | Sunday or Monday |
| **Weeks shown on desktop and tablet** | Whole month | **Whole month**, or 1 to 6 weeks |
| **Weeks shown on phone** | Whole month | The same for phones, whose pane is much shorter |
| **Bar style** | Bar with title | **Bar with title** or **Thin line** |
| **Bar rows per week** | 3 | 1 to 6. Further entries are counted as `+N` |

- **Whole month** shows one week when the pane is too short; see [How many weeks fit](using-the-calendar.md#how-many-weeks-fit). A number always shows that many weeks. The list scrolls instead, or the whole pane when even that does not fit.
- Both **Weeks shown** settings appear on every device, the one in use first, so you can set up a phone on the phone.
- Fewer bar rows than you chose may show: on a phone or tablet to keep the list in view, on a desktop only when the whole month would otherwise fold to one week.
- If many one-day entries crowd the calendar, try **Thin line** or fewer bar rows.

## Entries and to-dos

| Setting | Default | What it does |
| --- | --- | --- |
| **Show overdue to-dos** | On | Lists unfinished to-dos whose last day has passed when today is selected |
| **To-do sub-heading** | `To do` | Items with a checkbox under a sub-heading of this name are to-dos |
| **To-do sub-heading level** | `######` | The level used when the calendar has to create the sub-heading |
| **Show items without a checkbox** | Off | Reads plain items (`- …`) outside the to-do sub-heading as events |

**The sub-heading's name.** Capital letters do not matter. The to-do section ends at the next heading of the same or a higher level, and items without a checkbox in it are ignored. Renaming it here does not change your notes: to-dos under the old name show as events until you rename those sub-headings yourself. The setting tells you how many there are.

**The sub-heading's level.** An existing sub-heading is used at any level. If the template has the sub-heading under a category, the template's level is used there. When the last to-do under a sub-heading moves to another day or category, the sub-heading is removed if it is at this level, the template does not have it there, and nothing else is left under it. One at another level counts as yours and stays.

## Where the settings are kept

In `data.json`, in `.obsidian/plugins/sidebar-calendar/` of your vault, so they sync with the vault if you sync that folder. When another device's settings arrive, the calendar takes them up at once and does not save its older values over them. If the file is damaged, see [My settings were reset](troubleshooting.md#my-settings-were-reset).
