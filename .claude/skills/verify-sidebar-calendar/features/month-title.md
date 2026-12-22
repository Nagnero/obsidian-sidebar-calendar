# Month title language

The month and year in the calendar's header follow the plugin's language setting, not the app's: `Dec 2026` in English, `2026년 12월` in Korean (the year first, by `.is-year-first` on the title), and in Obsidian's own form of the language (`en-GB`) when the app uses one. A change of the setting redraws an open calendar at once, so the header never speaks a different language from the weekdays, the list and the dates.

The title keeps its size and place at every width of the pane. The year shows while it fits beside the buttons and wraps out of sight when it does not (at the default font, below about 260 px in English and 280 px in Korean); nothing in the header or under it moves up or down as the width changes. Narrow panes also use one-letter weekday names in English.

## Driving it with verify.cjs

Preconditions: baseline fixtures, settings language unset (`en`).

- `node $V snapshot t-month/en`: the title text is `Dec 2026`-style (the current month's short name, then the year). Run `node $V --settings select '.setting-item:has(.setting-item-name:has-text("Language")) select' ko`: after a moment the header reads `2026년 12월` (the current year and month in Korean), the title has `is-year-first`, and the weekdays and `오늘` are Korean too.
- Switch back to `en`: `Dec 2026`, no `is-year-first`.
- For widths from 400 to 200 px (`app.workspace.rightSplit.setSize(px)` through `eval`), the tops of the title, the buttons, the weekday row and the weeks, measured from the header's top, are the same, and the title's font size too.
- Proof: a screenshot of the sidebar for each language, then `node $V stop`.
