# A to-do's end on its row

A to-do (under the hidden sub-heading) with a `~` end that names a day has no bar, but it is listed on every day from its start through that day, and its row shows where it ends: `until Sat, Dec 26` in English and `12월 26일 (토)까지` in Korean, in the same form of date as an event's range row (the year is added when it is not this year or not the start's year). A to-do without a `~` end, or with one that names no day (`~02-30`, title text), shows no such line. **Edit title…** and **Copy to date…** keep the end as written (a copy keeps the length).

## Driving it with verify.cjs

Preconditions: baseline fixtures. `D(10).md` has `## To do` under `# 개인`.

- Write `D(10).md` with `- [ ] Pay rent ~MM-12` under `## To do` (current month), wait 1 s. Click D(10) and D(11) and D(12): the row `Pay rent` is in the To-dos group each time, with `until <weekday>, <month> 12`. With the settings language `ko` it reads `<month>월 12일 (<요일>)까지`.
- `~02-30` at the end of a to-do's title: no `until` line, and the title keeps `~02-30`.
- Proof: a snapshot and a screenshot of the list for each language, then `node $V stop`.
