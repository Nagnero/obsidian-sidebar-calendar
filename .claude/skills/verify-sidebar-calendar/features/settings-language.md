# Settings language

The first row of **Settings → Sidebar Calendar** is **Language (언어)** with a dropdown of `English` (the default) and `한국어`. Choosing one saves `settingsLanguage` and redraws the tab at once in that language: section names, descriptions, the template status line, tooltips and the week start options. Category names and the template path are user content and never change. The settings tab, the day list's group names (`일정`, `없음`, `지난 할 일`, `오늘로 옮기기`) and the calendar's warnings follow it; the day list's sort menu, the entry menus, the dialogs, the header button labels and notices stay English. With no `data.json` yet, the language starts as Obsidian's (`ko` gives `한국어`).

## Sub-features

- `j-switch` redraws the tab in Korean as soon as `한국어` is chosen, and saves it to `data.json`.
- `j-persist` keeps the tab Korean when it is opened again.
- `j-status` shows the Korean template status for each state (linked, template missing, core Daily notes off) and the Korean stale-category row.
- `j-back` switches back to English the same way.

## How to get to it (user POV)

- Open **Settings** → **Sidebar Calendar** and pick a language in the first row.

## Driving it with verify.cjs

Preconditions:

- Baseline. Open the tab with `node $V click '.clickable-icon:has(svg.lucide-settings)'` and `node $V --settings click '.vertical-tab-nav-item:has-text("Sidebar Calendar")'`, then `node $V --settings screenshot j-lang/en`.

- **Switch.** Run `node $V --settings select '.setting-item:has(.setting-item-name:has-text("언어")) select' ko` and `node $V --settings screenshot j-lang/ko`. List the rows with `node $V --settings eval 'return [...document.querySelectorAll(".vertical-tab-content .setting-item-name")].map(n => n.textContent)'`; they read `언어 (Language)`, `일일 노트`, `일일 노트 템플릿`, `일정 분류`, `업무`, `개인`, `Journaling`, `캘린더`, `주 시작 요일`, `막대 모양`, `한 주에 표시할 막대 줄 수`, `하루짜리 일정 표시`, `일일 노트가 있는 날 표시`, `일정과 할 일`, `지난 할 일 표시`, `할 일 소제목`, `할 일 소제목 수준`, `체크박스 없는 항목도 표시`. The status line is `현재 템플릿: Templates/Daily.md (최상위 제목 3개)`, with the buttons `템플릿 열기` and `일일 노트 설정`. Hovering `.sidebar-calendar-kind-setting[data-kind="업무"] .checkbox-container` shows `이 분류 사용`.
- **Saved.** `node $V eval 'return app.vault.adapter.read(".obsidian/plugins/sidebar-calendar/data.json").then(j => JSON.parse(j).settingsLanguage)'` prints `"ko"`.
- **Reopen.** Click the `Editor` tab and `Sidebar Calendar` again; the rows are still Korean.
- **Other statuses.** Add and remove an H1 in the template as in [kind-colors](./kind-colors.md) for the stale row (`템플릿에 이 제목이 없어 쓰지 않습니다. …`, delete tooltip `이 분류 지우기`). Rename `<vault>/Templates/Daily.md` and reopen the tab for `템플릿 Templates/Daily을(를) 찾을 수 없습니다. …` with the button `일일 노트 설정`. Turn off **Daily notes** under **Core plugins** and reopen for `코어 플러그인 '일일 노트'가 꺼져 있습니다. …` with the button `코어 플러그인`; the category rows are replaced by one line saying they are kept.
- **Back.** Run `node $V --settings select '.setting-item:has(.setting-item-name:has-text("Language")) select' en`; the rows are English again and `data.json` has `"en"`.
- **Proof.** Keep `j-lang/en.png` and `j-lang/ko.png`, then run `node $V stop`.

## Gotchas

- Obsidian 1.14 renders a hidden `select.dropdown.is-measuring` after each dropdown. `select` acts on the first match, which is the real one; scope selectors to the row as above.
- The **Language (언어)** name contains both words, so `has-text("언어")` and `has-text("Language")` match the row in either language.
