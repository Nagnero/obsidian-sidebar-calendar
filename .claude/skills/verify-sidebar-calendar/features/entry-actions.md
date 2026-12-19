# Edit title, copy to date, delete

The entry menu (bar, day-list row, entry line in the editor; touch long press) ends with **Copy to date…**, **Edit title…** (after Move to date…) and **Delete…** (last), in Korean `다른 날짜로 복사…`, `제목 고치기…`, `지우기…`.

- **Edit title…** (`TitleModal`): one field with the title as written, selected. The title is the text after the marker and box up to a `~` end that names a day, plus parentheses after that end; a time is part of it. Only that part of the line changes (box, `~` end, trailing spaces, indented lines stay). Empty, or a title that would change the line's end or box (`x ~12-24` on an entry without a `~` end, `[x] b` on a plain item), keeps Save off with a word under the field. Enter saves.
- **Copy to date…** (`MoveModal` with a Copy button): the Move dialog's date field, preview and 1970 to 2099 limits; the entry's own day is allowed. The copy goes under the same `#` section of the target note as the same kind (a to-do under the sub-heading, made at the setting's level), the note made from the template if missing; a task box starts open (a plain item stays plain), a range keeps its length, indented lines are copied. The selected day stays; a notice `Copied "<title>" to <range>.` on desktop and in a note's menu, none on a phone whose calendar shows those days.
- **Delete…** (`DeleteModal`): names the entry and its days; the focus starts on Cancel (Enter closes it, Escape closes it, Tab then Enter on Delete deletes). It removes the line and its indented lines, never a note or heading. A row `Deleted "<title>"` with **Undo** (and a dismiss ×) appears under the day's name in the list, so on a phone it never covers the header; a delete from the editor's menu also shows a notice with Undo. Undo puts the text back where it was when the text around its place is still there once; otherwise it writes nothing and says `"<title>" was not put back: the note changed around it since. Nothing was written.`
- All three refuse a note with an unclosed code fence or front matter: `Could not delete|change|copy "<title>": <path> has an unclosed code block (```); close it and try again`. Copy checks the target note.

## Driving it with verify.cjs

Preconditions: baseline fixtures (`plainItems` on). D(22).md has `- [ ] Report` (line 1) and `- [x] Groceries` (line 2).

- Right-click `.sidebar-calendar__bar[data-event="D(22).md:1"]`, click `Edit title…`, the field holds `Report` selected, `fill` it with `Report v2` and `press Enter`: line 1 is `- [ ] Report v2`, nothing else changed.
- Right-click the row of `D(22).md:2`, `Copy to date…`, `fill '.modal-container input[type=date]' <D(29)>`, Enter: `D(22).md` is unchanged, `D(29).md` has `- [ ] Groceries` under `# 업무` (the box open).
- Right-click `D(22).md:1`, `Delete…`: the dialog's focus is `Cancel`; click `.modal-container button.mod-warning`. The line is gone, `.sidebar-calendar__day-list-undo` shows `Deleted "Report v2"`, D(22) stays selected. Click `.sidebar-calendar__day-list-undo-button`: the note is as before, byte for byte. Edit `D(22).md` by hand after a delete and the undo refuses with a notice.
- Proof: before and after note text and a snapshot for each step, then `node $V stop`.
