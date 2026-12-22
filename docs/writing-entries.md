# Writing entries

[README](../README.md) · **English** · [한국어](ko/writing-entries.md)

The calendar shows lines of your daily notes. You can type them by hand or add them from the calendar; the result is the same Markdown.

- [Categories](#categories)
- [Events and to-dos](#events-and-to-dos)
- [Entries that last several days](#entries-that-last-several-days)
- [Times](#times)
- [Checkbox marks](#checkbox-marks)
- [Which lines are not entries](#which-lines-are-not-entries)
- [The template](#the-template)

## Categories

Each top-level heading of your Daily notes template (an H1, one `#`) is a **category**. In a daily note, the list items under a heading with the same name are that category's entries, and they start on the note's date.

```markdown
# Work
- [ ] 10:00 Design review
- [ ] Conference trip ~10-23
  - Hotel booked
## To do
- [ ] Review pull requests
```

- The heading in the note has to match the one in the template, capital letters and spaces included: `# work` is not `# Work`.
- A category runs to the next `#` heading. Entries under a deeper heading inside it, such as `### Morning`, count too.
- A heading made of a template variable, such as `# {{date}}`, is not a category, since it is different in every note.

## Events and to-dos

| You write | You get |
| --- | --- |
| `- [ ] Title` under `# Work` | An **event**: a bar on the calendar, and a row in the day's list |
| `- [ ] Title` under a `To do` sub-heading of `# Work` | A **to-do**: a row in the day's list, and no bar |
| An indented line under either | A note about that entry, which goes along when the entry moves |

The sub-heading can be at any level from `##` to `######`, and capital letters do not matter in it. You do not have to write it: adding a to-do from the calendar makes it. Its name and level are [settings](settings.md#entries-and-to-dos).

## Entries that last several days

End the line with `~` and the last day.

| You write | The entry lasts until |
| --- | --- |
| `Conference trip ~10-23` or `~10/23` | October 23 |
| `Conference trip ~2026-10-23` | October 23, 2026 |

- An event becomes one bar over all its days. A to-do has no bar: it is listed on every day through its end, with "until Sat, Dec 26" on its row.
- A month and day earlier in the year than the note's date are the next year's. `~01-02` in the note of December 26 lasts into January, and `~02-29` in the note of December 20, 2027 lasts until February 29, 2028.
- Parentheses may follow the end: `Conference trip ~10-23 (Berlin)`.
- A date that does not exist, such as `~02-30`, stays in the title as written. It also stays when you move the entry, check it off or change its category, and a new end is written after it.
- An end with a year that is before the note's date is ignored: the entry lasts one day.

## Times

A time at the start of a title puts the day's list in time order: `10:00`, `9:30`, `3pm`, `18시`, `오후 3시`. A range such as `09:00 - 10:30` works too. The bar shows the title without the time, because a narrow bar would have room for nothing else.

## Checkbox marks

`[x]`, `[X]` and `[-]` (cancelled) are done. Every other mark, such as `[/]` or `[>]`, is open. The calendar writes only `[x]` or `[ ]`, when you check or uncheck a line, and leaves every other mark as it is.

## Which lines are not entries

- Items under no top-level heading, or under one that is not a category or is switched off.
- Items without a checkbox (`- Title`), unless **Show items without a checkbox** is on in the [settings](settings.md#entries-and-to-dos). Under the to-do sub-heading they never count.
- Numbered lists, indented items, code blocks and front matter.

When you select a day with nothing to show and its note has items that are not read, a line in the list says why and how to write them. It covers a missing checkbox, items above every top-level heading, and a heading that differs from a category only in capital letters or spaces.

## The template

New daily notes are made from the template of the core Daily notes plugin, also when you add an entry to a day that has no note yet. In it, `{{date}}` and `{{date:FORMAT}}` give the date of the note being made, `{{title}}` its name in the date format, and `{{time}}` the current time. (The core plugin gives the current date. It only creates today's note, so for that note the two are the same.)
