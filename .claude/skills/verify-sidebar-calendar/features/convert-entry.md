# Turn an event into a to-do and back

The entry menu (bar, day-list row, entry line in the editor; touch long press) has **Make it a to-do** on an event and **Make it an event** on a to-do (`할 일로 바꾸기`, `일정으로 바꾸기`), above **Change category…**. It writes in the same daily note and the same `#` section. Event to to-do: the line and its indented lines go under that category's to-do sub-heading, after its last item above any deeper heading; a missing sub-heading is added at the level the template or the setting gives. To-do to event: they go where a new event goes (after the last visible item). The line is kept as written (`~` end, links, tags, done state); only a plain item gets `[ ] ` when it becomes a to-do, because the parser reads only task items under the sub-heading, and keeps it afterwards. A range event stays ranged, shown under To-dos with its dates and no bar. A sub-heading left empty stays. A note with an unclosed code fence or front matter is refused (`Could not change "<title>": <path> has an unclosed code block…`). The selected day stays and the entry shows in its new group; on desktop a notice (`"<title>" is now a to-do.`) says so, on a phone it is left out while the calendar shows the day.

## Driving it with verify.cjs

Preconditions: baseline fixtures. Click D(22): `- [ ] Report` is line 1.

- `node $V rightclick '.sidebar-calendar__bar[data-event="D(22).md:1"]'` lists `Make it a to-do`; click it. `D(22).md` is `# 업무`, `###### To do`, `- [ ] Report`, `- [x] Groceries`… (sub-heading made), the day list shows Report under To-dos and the bar is gone, and D(22) stays selected.
- Right-click that row, `Make it an event`: Report is back after Groceries, and `###### To do` stays.
- Plain items are entries in the fixtures (`plainItems` on): on D(27) `- Zoo` becomes `- [ ] Zoo` under `###### To do` in `# 개인`, and `# 업무` is untouched.
- Proof: before and after note text and a snapshot for each step, then `node $V stop`.
