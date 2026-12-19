# Month title language

The month and year in the calendar's header follow the plugin's language setting, not the app's: `Dec 2026` in English, `2026년 12월` in Korean (the year first, by `.is-year-first` on the title), and in Obsidian's own form of the language (`en-GB`) when the app uses one. A change of the setting redraws an open calendar at once, so the header never speaks a different language from the weekdays, the list and the dates.

## Driving it with verify.cjs

Preconditions: baseline fixtures, settings language unset (`en`).

- `node $V snapshot t-month/en`: the title text is `Dec 2026`-style (the current month's short name, then the year). Run `node $V --settings select '.setting-item:has(.setting-item-name:has-text("Language")) select' ko`: after a moment the header reads `2026년 12월` (the current year and month in Korean), the title has `is-year-first`, and the weekdays and `오늘` are Korean too.
- Switch back to `en`: `Dec 2026`, no `is-year-first`.
- Proof: a screenshot of the sidebar for each language, then `node $V stop`.
