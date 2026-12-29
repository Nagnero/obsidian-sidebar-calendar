# Contributing

Bug reports, translations and pull requests are welcome. For a bug, use the [bug report form](https://github.com/Nagnero/obsidian-sidebar-calendar/issues/new/choose).

## Set up

You need Node 22 or later.

```bash
npm install
npm run dev      # rebuilds main.js on every change
npm run build    # type check and production build
npm test         # unit tests
npm run lint     # ESLint with Obsidian's plugin rules; no warnings allowed
```

To try the plugin, clone the repository into `<vault>/.obsidian/plugins/sidebar-calendar`, build, and enable it. Use a vault made for testing: the plugin writes to daily notes. Reload the plugin or Obsidian after a build.

Pull requests are built, linted and tested on Node 22 and 24. Files use LF line endings and tabs (`.editorconfig`).

## Where the code lives

| Path | What is in it |
| --- | --- |
| `src/main.ts` | The plugin: commands, menus, refreshing, and every edit an entry can get |
| `src/data/parseSchedule.ts` | Reading entries from a note's text and rewriting that text. Pure functions |
| `src/data/DailyNotes.ts`, `dailyNotePath.ts` | Finding and creating daily notes from the core plugin's settings, and the warnings about them |
| `src/data/noteWrites.ts` | The only way to write to an existing note, open or closed |
| `src/data/EventStore.ts` | The entries of all daily notes, kept up to date |
| `src/data/deletions.ts` | The record of deletions and moves behind Undo |
| `src/ui/CalendarView.ts` | The calendar view. `renderMonth.ts` draws the weeks, `renderDayList.ts` the list |
| `src/ui/dayDrag.ts`, `longPress.ts` | Dragging with a mouse and by touch |
| `src/ui/*Modal.ts` | The dialogs |
| `src/date/`, `src/layout/` | Dates, which weeks to show, and laying out bars. Pure functions |
| `src/settings.ts`, `settingsData.ts` | The settings tab; loading, checking and merging settings |
| `src/i18n.ts` | All text the plugin shows, in every language |
| `styles.css` | The styles, with classes that start with `sidebar-calendar` |
| `tests/` | Unit tests. `tests/helpers/` stands in for Obsidian |

A few rules the code depends on:

- **Write to notes through `rewriteNote` or `rewriteLine`.** They use the editor when a note is open for editing, the file otherwise, and refuse a note with an unclosed code block or front matter. `tests/writePaths.test.ts` looks for writes that go around them.
- **Only the core Daily notes settings say where notes live**, and a day never gets a second note.
- **The plugin deletes no note you may be using.** The one exception is a note it has just made for an add or a move that was then refused.
- **Text goes in `src/i18n.ts`**, never in the code that shows it.

When you change behavior, update both languages in `docs/`: `docs/*.md` and `docs/ko/*.md` say the same things.

## Check in the real app

The unit tests do not run Obsidian. `.claude/skills/verify-sidebar-calendar/` has a script that starts the real app with a throwaway vault and drives it, and a recipe for each feature. You do not need Claude for it:

```bash
npm i --no-save playwright-core
V=.claude/skills/verify-sidebar-calendar/scripts/verify.cjs
node $V launch
node $V doctor
node $V stop
```

[SKILL.md](.claude/skills/verify-sidebar-calendar/SKILL.md) lists the requirements and commands, and [features/](.claude/skills/verify-sidebar-calendar/features/README.md) the recipes.

**The launcher is for Linux** (it uses `xvfb-run` and downloads Obsidian's Linux build). On Windows or macOS, start Obsidian yourself:

1. Make an empty folder for the app's data. Put an `obsidian.json` in it that names your test vault: `{"vaults":{"0123456789abcdef":{"path":"<vault>","ts":1,"open":true}}}`.
2. Start Obsidian with `--user-data-dir=<that folder>` and `--remote-debugging-port=<port>`. Without your own `--user-data-dir`, it uses your real vaults.
3. Follow a feature's recipe by hand, or connect Playwright to the port with `chromium.connectOverCDP`.

## Retake the pictures

When the interface changes, retake the pictures in `docs/images/`. This script makes all 20, in English and Korean, from made-up notes:

```bash
npm i --no-save playwright-core
node .claude/skills/verify-sidebar-calendar/scripts/readme-shots.cjs            # makes them in .verify-artifacts/readme-shots and compares
node .claude/skills/verify-sidebar-calendar/scripts/readme-shots.cjs --update   # also replaces the ones in docs/images
```

It has been run only on Windows 11 with Obsidian 1.15.1. Elsewhere, set `OBSIDIAN_BIN` to the Obsidian executable; fonts and date formats will look a little different. If your installed Obsidian is older inside than the version it shows, set `OBSIDIAN_ASAR` as the top of the script explains.

## Add a language

All text is in `src/i18n.ts`. For a new language:

1. Add its code to `SETTINGS_LANGUAGES` and its own name to `LANGUAGE_NAMES`.
2. Add its text to the five tables: `SETTINGS_STRINGS`, `WARNING_STRINGS`, `DAY_LIST_STRINGS`, `CALENDAR_STRINGS` and `MESSAGE_STRINGS`. TypeScript reports every missing key. Text with values in it is a function, so word order and plurals are up to you.
3. Run `npm test`. `tests/i18n.test.ts` compares the languages.

Dates, month names and weekdays come from the browser's `Intl`, so they need no translation.

What is in the way:

- **Times in titles.** `TIME_RE` in `src/data/sortEntries.ts` knows `10:00` and the English and Korean forms. Others, such as `18h` or `18時`, do not sort as times until you add them.
- **Regional variants.** `defaultSettingsLanguage` chooses by the first part of the code only, so two forms of Chinese could not both be chosen automatically.

## The rest of `.claude/`

Apart from `verify-sidebar-calendar`, `.claude/` is the owner's setup for AI agents. The plugin does not use it, and you can ignore it. If you use Claude Code in this repository, note that it loads `.claude/rules/` by itself; `pstack-models.md` there asks for costly models at high effort for many tasks.

## Release checklist

For the maintainer.

**Before the release**

- [ ] `npm run build`, `npm run lint` and `npm test` pass.
- [ ] The behavior below is retested in the newest Obsidian version, and in the oldest one the README names.
- [ ] `docs/` and `docs/ko/` match the behavior, and the pictures in `docs/images/` match the interface.
- [ ] The version is the same in `manifest.json` and `package.json`, and `versions.json` maps it to `minAppVersion`. `npm version <version>` does all three. The tag must be the version alone, without a `v`.
- [ ] The beta note in both READMEs names the version and what was tested.
- [ ] `main` has the new `manifest.json`: the community directory reads it from the default branch.

**Release**

- [ ] Push the tag. The workflow checks it, builds, tests and makes a **draft** release with `main.js`, `manifest.json` and `styles.css`.
- [ ] Write the release notes and publish the draft by hand.

**Retest on each new Obsidian version**

These lean on parts of the app that are not in its public API. If one changes, nothing fails to compile, so try them in the app.

| In the code | What to try |
| --- | --- |
| `view.saving` and `view.data` in `src/data/noteWrites.ts` | **The most important one: if it breaks, an edit can be lost silently.** Type in a daily note, switch it to reading view, and at once add, check off and move an entry from the calendar. Each change must be in the file, and what you typed must still be there. Do the same right after opening a note, while it still loads |
| `internalPlugins` in `src/data/DailyNotes.ts` | Change the folder, date format and template of Daily notes, and turn it off and on. The calendar follows within a few seconds |
| `app.setting` in `src/settingsNav.ts` | The buttons in the calendar's warning and in the settings tab open **Daily notes**, **Core plugins** and the template |
| `leaf.updateHeader` in `src/ui/CalendarView.ts` | Change the plugin's language. The name of the calendar's tab changes at once |
| `dom` of menus and menu items in `src/ui/openDialog.ts` | With the plugin in another language than Obsidian, menu items have the plugin's `lang` attribute, which screen readers use |
