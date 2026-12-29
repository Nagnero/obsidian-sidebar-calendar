# Checkbox marks

A task's mark is read as written: `[x]`, `[X]` and `[-]` (cancelled) are done (a checked box in the list, a struck-through title, a faded bar); every other mark, such as `[/]` or `[>]`, is an open task and counts for the ring on its day. The calendar writes only `[x]` or `[ ]` and only on the line it acts on: **Mark done** writes `[x]`, **Mark not done** writes `[ ]`. A line nobody acts on keeps its mark through a move, a change of dates or category, a conversion to an event or to-do and a title edit. A copy starts open: `[ ]`.

## Driving it with verify.cjs

Preconditions: baseline fixtures. Write `D(22).md` as `# 업무`, `- [/] Half`, `- [-] Dropped`, `- [X] Done`, `- [>] Later` (use `eval` with `app.vault.adapter.write`), wait 1 s and click D(22).

- The list shows `Dropped` and `Done` checked (`is-done`) and `Half` and `Later` open. The ring on D(22) is on while `Half` or `Later` is open.
- Right-click `Half`: the menu has `Mark done`. Click it: the line is `- [x] Half`, and `Dropped`, `Done` and `Later` are unchanged. Right-click `Dropped`: `Mark not done` writes `- [ ] Dropped`.
- Right-click `Later`, `Move to date…`, D(24), Move: the line in `D(24).md` is `- [>] Later`. `Copy to date…` of `Half` writes `- [ ] Half` in the target.
- Proof: before and after note text, then `node $V stop`.
