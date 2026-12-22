# Settings language

The first row of **Settings → Sidebar Calendar** is **Language (언어)** with a dropdown of `English` (the default) and `한국어`. Choosing one saves `settingsLanguage` and redraws the tab at once in that language: section names, descriptions, the template status line, tooltips and the week start options. Category names and the template path are user content and never change. Every word the plugin shows follows it: the settings tab, the calendar's warnings and header button labels (`이전 달`, `이번 달`, `다음 달`; `이전 주`, `이번 주`, `다음 주` in the one-week view), the day list (`일정`, `할 일`, `지난 할 일`, `오늘로 옮기기`, `N개 더 보기` and the empty-day hint) and its sort menu (`정렬과 필터`: `시작일순`, `노트 순서`, `끝내지 않은 항목 먼저`, `분류순`, `끝낸 항목 표시`), the entry menu (`노트 열기`, `완료로 표시` / `완료 표시 해제`, `날짜 바꾸기…`, `다른 날짜로 옮기기…`), the add, duration and move dialogs, every notice, the view's title (`사이드바 캘린더`), the ribbon tooltip (`사이드바 캘린더 열기`) and the command names (`캘린더 열기`, `일정 다시 읽기`). Dates in the list, tooltips, dialogs and the drag preview, the weekday row and the today button are written in that language too (in Obsidian's own form of it, such as `en-GB`, when Obsidian runs in it). A switch applies at once: open calendar views redraw, the commands are registered again under the new names (same ids, so hotkeys stay), and the ribbon tooltip changes. The month name in the header is short English (`Dec`) in both languages, by design. With no `data.json` yet, the language starts as Obsidian's (`ko` gives `한국어`).

## Sub-features

- `j-switch` redraws the tab in Korean as soon as `한국어` is chosen, and saves it to `data.json`.
- `j-persist` keeps the tab Korean when it is opened again.
- `j-status` shows the Korean template status for each state (linked, template missing, core Daily notes off) and the Korean stale-category row.
- `j-back` switches back to English the same way.
- `j-runtime` switches with the calendar open: its header labels, list, sort menu, entry menu, dialogs, notices, command palette names and ribbon tooltip change without a reload.
- `j-outside` takes up a `data.json` replaced from outside, as a sync does, while the plugin runs: language, week start and colors change in the open calendar and the open settings tab, nothing is written back, and the next save keeps the new values.
- `j-damaged` starts with a `data.json` cut short: a copy with the same bytes, `data-damaged-<time>.json`, is beside it, a notice that stays names it, and `data.json` is sound again. A file damaged while the plugin runs is copied by the next save, which keeps the settings in use.

## How to get to it (user POV)

- Open **Settings** → **Sidebar Calendar** and pick a language in the first row.

## Driving it with verify.cjs

Preconditions:

- Baseline. Open the tab with `node $V click '.clickable-icon:has(svg.lucide-settings)'` and `node $V --settings click '.vertical-tab-nav-item:has-text("Sidebar Calendar")'`, then `node $V --settings screenshot j-lang/en`.

- **Switch.** Run `node $V --settings select '.setting-item:has(.setting-item-name:has-text("언어")) select' ko` and `node $V --settings screenshot j-lang/ko`. List the rows with `node $V --settings eval 'return [...document.querySelectorAll(".vertical-tab-content .setting-item-name")].map(n => n.textContent)'`; they read `언어 (Language)`, `일일 노트`, `일일 노트 템플릿`, `일정 분류`, `업무`, `개인`, `Journaling`, `캘린더`, `주 시작 요일`, `데스크톱·태블릿에서 표시할 주 수`, `휴대폰에서 표시할 주 수`, `막대 모양`, `한 주에 표시할 막대 줄 수`, `일정과 할 일`, `지난 할 일 표시`, `할 일 소제목`, `할 일 소제목 수준`, `체크박스 없는 항목도 표시`. The status line is `Templates/Daily`, with the buttons `템플릿 열기` and `일일 노트 설정`. Hovering `.sidebar-calendar-kind-setting[data-kind="업무"] .checkbox-container` shows `이 분류 사용`.
- **Saved.** `node $V eval 'return app.vault.adapter.read(".obsidian/plugins/sidebar-calendar/data.json").then(j => JSON.parse(j).settingsLanguage)'` prints `"ko"`.
- **Reopen.** Click the `Editor` tab and `Sidebar Calendar` again; the rows are still Korean.
- **Other statuses.** Add and remove an H1 in the template as in [kind-colors](./kind-colors.md) for the stale row (`템플릿에 이 제목이 없어 쓰지 않습니다. …`, delete tooltip `이 분류 지우기`). Rename `<vault>/Templates/Daily.md` and reopen the tab for `템플릿 Templates/Daily을(를) 찾을 수 없습니다. …` with the button `일일 노트 설정`. Turn off **Daily notes** under **Core plugins** and reopen for `코어 플러그인 '일일 노트'가 꺼져 있습니다. …` with the button `코어 플러그인`; the category rows are replaced by one line saying they are kept.
- **Back.** Run `node $V --settings select '.setting-item:has(.setting-item-name:has-text("Language")) select' en`; the rows are English again and `data.json` has `"en"`.
- **Runtime.** With `ko` set and the calendar open, check `[aria-label="이전 달"]` exists, `node $V click '[aria-label="정렬과 필터"]'` gives the Korean menu, right-clicking a task's bar gives `노트 열기`, `완료로 표시`, `날짜 바꾸기…` and `다른 날짜로 옮기기…`, `node $V eval 'return app.commands.commands["sidebar-calendar:open-view"].name'` ends in `캘린더 열기`, and `document.querySelector(".side-dock-ribbon-action[aria-label*=캘린더]")` exists. Run `node $V eval 'app.commands.executeCommandById("sidebar-calendar:reload-events")'` for the Korean notice `Sidebar Calendar: 일일 노트 N개에서 일정 M개를 읽었습니다(…)`. Switch back to `en` and the same checks read `Previous month`, `Sort and filter`, `Open note`, `Mark done`, `Change dates…`, `Open calendar`.
- **Proof.** Keep `j-lang/en.png` and `j-lang/ko.png`, then run `node $V stop`.

## Gotchas

- Obsidian 1.14 renders a hidden `select.dropdown.is-measuring` after each dropdown. `select` acts on the first match, which is the real one; scope selectors to the row as above.
- The **Language (언어)** name contains both words, so `has-text("언어")` and `has-text("Language")` match the row in either language.
