import type { DailyNotesIssue, TemplateHeadings } from './data/DailyNotes';
import type { ListSort } from './data/sortEntries';
import type { UntilDate } from './date/formatDay';
import type { NamedColor } from './kindColor';

/**
 * Languages the plugin speaks: its settings tab, the calendar, the list, menus, dialogs and
 * notices. Kept under the name `settingsLanguage` in the saved settings, where it started.
 */
export const SETTINGS_LANGUAGES = ['en', 'ko'] as const;
export type SettingsLanguage = (typeof SETTINGS_LANGUAGES)[number];

/** Each language's name in itself, for the language dropdown. */
export const LANGUAGE_NAMES: Record<SettingsLanguage, string> = { en: 'English', ko: '한국어' };

export function isSettingsLanguage(value: unknown): value is SettingsLanguage {
	return SETTINGS_LANGUAGES.some((language) => language === value);
}

/** Text around a value that is shown as code, such as the template path. */
export interface Around {
	before: string;
	after: string;
}

const en = {
	language: 'Language (언어)',
	languageDesc: 'For the calendar, the list under it, menus, dialogs, notices and this settings tab.',
	dailyNotesHeading: 'Daily notes',
	template: 'Daily note template',
	templateMissing: {
		before: 'Template ',
		after: ' not found. Categories and colors are kept; set the template again in the Daily notes settings.',
	},
	templateNone: 'No template is set, so there are no categories to add entries to. Make a note with a top-level heading for each category, such as "# Work" and "# Personal", each on a line of its own, and choose it as the template in the Daily notes settings.',
	templateOff: 'The core Daily notes plugin is off. Turn it on to use your daily notes.',
	openTemplate: 'Open template',
	openDailyNotesSettings: 'Daily notes settings',
	openCorePlugins: 'Core plugins',
	kinds: 'Categories',
	kindsDesc: 'Each top-level heading (#) in the template is a category, such as Work or Personal. Switch one off to ignore it; click the dot to change its color.',
	noKinds: 'The template has no top-level headings yet. Add one, such as # Work.',
	noKindsVariable: 'A heading made of a template variable, such as # {{date}}, does not count as a category. Add one with a name, such as # Work.',
	kindsWaiting: 'Your categories and colors are kept and come back once the template can be read.',
	kindOff: 'Not shown on the calendar or offered when adding.',
	staleKind: 'No longer in the template, so not used. Add the heading back to use it again.',
	deleteKind: 'Delete this category',
	useAsKind: 'Use this category',
	color: 'Change color',
	customColor: 'Custom color',
	colorNames: {
		'': 'Theme accent',
		red: 'Red',
		orange: 'Orange',
		yellow: 'Yellow',
		green: 'Green',
		cyan: 'Cyan',
		blue: 'Blue',
		purple: 'Purple',
		pink: 'Pink',
	} satisfies Record<'' | NamedColor, string>,
	calendar: 'Calendar',
	weekStart: 'Start week on',
	sunday: 'Sunday',
	monday: 'Monday',
	weeksDesktop: 'Weeks shown on desktop and tablet',
	weeksPhone: 'Weeks shown on phone',
	weeksThisDevice: 'Used on this device.',
	weeksDesc: "Whole month shows the month's weeks, or one week when the pane is too short for them and a few rows of the list below. A number always shows that many weeks; the list below scrolls instead. On a phone or tablet the weeks show fewer bar rows when that keeps the list in view.",
	weeksOnPhone: 'Used when Obsidian runs on a phone.',
	weeksPhoneTip: 'For one hand, 2 weeks works well: this week and the next, with the list under your thumb.',
	weeksOnDesktop: 'Used when Obsidian runs on a desktop or a tablet.',
	weeksMonth: 'Whole month',
	weeksCount: (weeks: number) => (weeks === 1 ? '1 week' : `${weeks} weeks`),
	barStyle: 'Bar style',
	barStyleDesc: 'How entries are drawn on the calendar.',
	barStyleTitle: 'Bar with title',
	barStyleLine: 'Thin line',
	maxLanes: 'Bar rows per week',
	maxLanesDesc: 'Entries that do not fit show as +N under the day.',
	todos: 'Entries and to-dos',
	showOverdue: 'Show overdue to-dos',
	showOverdueDesc: 'When today is selected, also list unfinished to-dos whose last day has passed.',
	hiddenSubheading: 'To-do sub-heading',
	hiddenSubheadingDesc: 'Tasks under a sub-heading with this name are to-dos: listed for their day, not drawn on the calendar. Renaming it here does not rename the sub-headings already in your notes.',
	subheadingRenamed: (count: number, old: string, name: string) =>
		`${count === 1 ? '1 sub-heading' : `${count} sub-headings`} in your daily notes ${count === 1 ? 'is' : 'are'} still named "${old}". The to-dos under ${count === 1 ? 'it' : 'them'} show as events until you rename ${count === 1 ? 'it' : 'them'} "${name}" in the notes; the calendar does not change your notes.`,
	subheadingLevel: 'To-do sub-heading level',
	subheadingLevelDesc: 'Used when adding a to-do has to create the sub-heading.',
	plainItems: 'Show items without a checkbox',
	plainItemsDesc: 'Also show plain list items (- …) as entries, not only tasks (- [ ]).',
};

export type SettingsStrings = typeof en;

const ko: SettingsStrings = {
	language: '언어 (Language)',
	languageDesc: '캘린더와 아래 목록, 메뉴, 대화 상자, 알림, 이 설정 화면에 쓰는 언어입니다.',
	dailyNotesHeading: '일일 노트',
	template: '일일 노트 템플릿',
	templateMissing: {
		before: '템플릿 ',
		after: ' 파일을 찾을 수 없습니다. 분류는 그대로 남아 있으니 일일 노트 설정에서 템플릿을 다시 지정하세요.',
	},
	templateNone: '템플릿이 지정되지 않아 일정을 추가할 분류가 없습니다. "# 업무", "# 개인"처럼 분류마다 최상위 제목을 한 줄씩 적은 노트를 만들고, 일일 노트 설정에서 그 노트를 템플릿으로 고르세요.',
	templateOff: "코어 플러그인 '일일 노트'가 꺼져 있습니다. 켜야 일일 노트를 쓸 수 있습니다.",
	openTemplate: '템플릿 열기',
	openDailyNotesSettings: '일일 노트 설정',
	openCorePlugins: '코어 플러그인',
	kinds: '일정 분류',
	kindsDesc: '템플릿의 최상위 제목(#) 하나가 일정 분류 하나입니다(예: 업무, 개인). 끄면 그 분류는 쓰지 않고, 색 점을 누르면 색을 바꿀 수 있습니다.',
	noKinds: '템플릿에 아직 최상위 제목이 없습니다. # 업무처럼 하나 추가하세요.',
	noKindsVariable: '# {{date}}처럼 템플릿 변수로 된 제목은 분류로 치지 않습니다. # 업무처럼 이름이 있는 제목을 추가하세요.',
	kindsWaiting: '분류와 색 설정은 그대로 남아 있고, 템플릿을 다시 읽으면 돌아옵니다.',
	kindOff: '캘린더에 표시하지 않고, 일정을 추가할 때도 고를 수 없습니다.',
	staleKind: '템플릿에 이 제목이 없어 쓰지 않습니다. 제목을 다시 넣으면 그대로 돌아옵니다.',
	deleteKind: '이 분류 지우기',
	useAsKind: '이 분류 사용',
	color: '색 바꾸기',
	customColor: '사용자 지정 색',
	colorNames: {
		'': '테마 강조색',
		red: '빨강',
		orange: '주황',
		yellow: '노랑',
		green: '초록',
		cyan: '청록',
		blue: '파랑',
		purple: '보라',
		pink: '분홍',
	},
	calendar: '캘린더',
	weekStart: '주 시작 요일',
	sunday: '일요일',
	monday: '월요일',
	weeksDesktop: '데스크톱·태블릿에서 표시할 주 수',
	weeksPhone: '휴대폰에서 표시할 주 수',
	weeksThisDevice: '이 기기에 적용됩니다.',
	weeksDesc: "'한 달 전체'는 그 달의 주를 모두 보여 주고, 아래 목록 몇 줄과 함께 들어갈 자리가 없을 때만 한 주를 보여 줍니다. 숫자를 고르면 늘 그만큼의 주를 보여 주고, 대신 아래 목록이 스크롤됩니다. 휴대폰과 태블릿에서는 목록이 보이도록 막대 줄을 줄여서 보여 줄 수 있습니다.",
	weeksOnPhone: '휴대폰에서 Obsidian을 쓸 때 적용됩니다.',
	weeksPhoneTip: '한 손으로 쓸 때는 2주가 편합니다. 이번 주와 다음 주가 보이고, 목록이 엄지 가까이에 옵니다.',
	weeksOnDesktop: '데스크톱이나 태블릿에서 Obsidian을 쓸 때 적용됩니다.',
	weeksMonth: '한 달 전체',
	weeksCount: (weeks) => `${weeks}주`,
	barStyle: '막대 모양',
	barStyleDesc: '캘린더에 일정을 그리는 방식입니다.',
	barStyleTitle: '제목이 있는 막대',
	barStyleLine: '얇은 선',
	maxLanes: '한 주에 표시할 막대 줄 수',
	maxLanesDesc: '다 들어가지 않는 일정은 날짜 아래에 +N으로 표시됩니다.',
	todos: '일정과 할 일',
	showOverdue: '지난 할 일 표시',
	showOverdueDesc: '오늘을 선택하면 마지막 날이 지나도록 끝내지 못한 할 일도 함께 보여줍니다.',
	hiddenSubheading: '할 일 소제목',
	hiddenSubheadingDesc: '이 이름의 소제목 아래 적은 체크박스 항목은 할 일이 되어, 막대 없이 그날 목록에만 나옵니다. 여기서 이름을 바꿔도 노트에 이미 있는 소제목은 바뀌지 않습니다.',
	subheadingRenamed: (count, old, name) =>
		`일일 노트에 "${old}" 소제목이 아직 ${count}개 있습니다. 노트에서 이 소제목을 "${name}"에 맞게 직접 고치기 전까지 그 아래 할 일은 캘린더에 일정으로 나옵니다. 캘린더는 노트를 고치지 않습니다.`,
	subheadingLevel: '할 일 소제목 수준',
	subheadingLevelDesc: '할 일을 추가하면서 소제목을 새로 만들 때 쓰는 수준입니다.',
	plainItems: '체크박스 없는 항목도 표시',
	plainItemsDesc: '체크박스(- [ ]) 없는 일반 목록 항목도 일정으로 표시합니다.',
};

export const SETTINGS_STRINGS: Record<SettingsLanguage, SettingsStrings> = { en, ko };

/** Warnings about the core Daily notes settings, shown on the calendar and in the settings tab. */
export interface WarningStrings {
	heading: string;
	/** The heading when the only warnings are about notes that could not be read, which no setting fixes. */
	notesHeading: string;
	folderMissing: (folder: string) => string;
	folderCaseVariant: (folder: string, actual: string) => string;
	notesElsewhere: (folder: string) => string;
	/** Notes that look like daily notes (named by date, with a category's H1) in `folders`, with no daily notes folder set. */
	movedNotes: (count: number, folders: readonly string[]) => string;
	/** Notes that look like daily notes in `places` (the root or the location for new notes), outside the daily notes `folder`. */
	notesOutside: (count: number, places: readonly string[], folder: string) => string;
	templateMissing: (path: string) => string;
	templateNone: string;
	/** The template was read and has no top-level heading, so it gives no category. */
	templateNoHeading: (path: string) => string;
	/** The same when it has some, all made of a template variable. */
	templateVariableHeading: (path: string) => string;
	localeFormat: (format: string) => string;
	unrecognizedNotes: (count: number, folder: string, format: string, example: string) => string;
	/** Daily notes whose file could not be read: the paths to name, and how many `more` there are. */
	unreadableNotes: (paths: readonly string[], more: number) => string;
	coreOff: string;
}

/** A folder as the warnings show it; "" is the vault root. */
const shown = (folder: string) => `"${folder || '/'}"`;

/** Folders as the English warnings list them: `"A"`, `"A" and "B"`, `"A", "B", and "C"`. */
const shownEn = (folders: readonly string[]) => new Intl.ListFormat('en', { type: 'conjunction' }).format(folders.map(shown));

/** Folders as the Korean warnings list them, before 폴더: `"A", "B"`. */
const shownKo = (folders: readonly string[]) => folders.map(shown).join(', ');

export const WARNING_STRINGS: Record<SettingsLanguage, WarningStrings> = {
	en: {
		heading: 'Daily notes settings',
		notesHeading: 'Daily notes',
		folderMissing: (folder) =>
			`The daily notes folder ${shown(folder)} does not exist, so no notes are shown. Fix it in Settings → Daily notes.`,
		folderCaseVariant: (folder, actual) =>
			`The daily notes folder is set to ${shown(folder)}, but the vault has ${shown(actual)}. Until you fix the case in Settings → Daily notes, entries you add go into ${shown(actual)}.`,
		notesElsewhere: (folder) => `Notes that look like daily notes are in ${shown(folder)}.`,
		movedNotes: (count, folders) =>
			`${count === 1 ? '1 note' : `${count} notes`} in ${shownEn(folders)} ${count === 1 ? 'looks like a daily note' : 'look like daily notes'}: named by date, with your template's headings. No daily notes folder is set, so the calendar does not show ${count === 1 ? 'it' : 'them'} and makes no second note for ${count === 1 ? 'its day' : 'their days'}. If they are daily notes, set New file location to ${folders.length === 1 ? shown(folders[0] ?? '') : 'their folder'} in Settings → Daily notes.`,
		notesOutside: (count, places, folder) =>
			`${count === 1 ? '1 note' : `${count} notes`} in ${shownEn(places)} ${count === 1 ? 'looks like a daily note' : 'look like daily notes'} (named by date, with your template's headings) but ${count === 1 ? 'is' : 'are'} outside the daily notes folder ${shown(folder)}: the calendar does not show ${count === 1 ? 'it' : 'them'} and makes no second note for ${count === 1 ? 'its day' : 'their days'}. Move ${count === 1 ? 'it' : 'them'} into ${shown(folder)}.`,
		templateMissing: (path) =>
			`The template "${path}" was not found. The calendar keeps its last headings; fix it in Settings → Daily notes.`,
		templateNone: en.templateNone,
		templateNoHeading: (path) =>
			`The template "${path}" has no top-level heading, so there are no categories to show or add entries under. Add one for each category, each on a line of its own, such as "# Work". Only headings with a single # count, not ## ones.`,
		templateVariableHeading: (path) =>
			`The template "${path}" has no top-level heading with a name, so there are no categories to show or add entries under. A heading made of a template variable, such as "# {{date}}" or "# {{title}}", does not count, since it is different in every note. Add one with a name for each category, each on a line of its own, such as "# Work".`,
		localeFormat: (format) =>
			`The date format "${format}" uses month or weekday names, so notes named in another language are not shown. Use numbers only if you switch Obsidian's language.`,
		unrecognizedNotes: (count, folder, format, example) =>
			`${count === 1 ? '1 note' : `${count} notes`} in ${shown(folder)} (such as "${example}") ${count === 1 ? 'does' : 'do'} not match the date format "${format}", so ${count === 1 ? 'it is' : 'they are'} not shown and no entries are added to ${count === 1 ? 'its day' : 'their days'}. Set the format back in Settings → Daily notes, or rename the notes.`,
		unreadableNotes: (paths, more) =>
			`${paths.length + more === 1 ? 'This note' : 'These notes'} could not be read, so ${paths.length + more === 1 ? 'its' : 'their'} entries are not shown: ${paths.map(shown).join(', ')}${more > 0 ? ` and ${more} more` : ''}. The file may not be downloaded to this device yet, or another app may be blocking it. The calendar keeps trying, and shows the entries once it can read them.`,
		coreOff: 'The core Daily notes plugin is turned off, so nothing can be shown. Turn it on in Settings → Core plugins.',
	},
	ko: {
		heading: '일일 노트 설정',
		notesHeading: '일일 노트',
		folderMissing: (folder) =>
			`일일 노트 폴더로 지정된 ${shown(folder)} 폴더가 없어 노트를 표시하지 못합니다. 설정 → 일일 노트에서 폴더를 고치세요.`,
		folderCaseVariant: (folder, actual) =>
			`일일 노트 폴더는 ${shown(folder)} 폴더로 지정되어 있지만, 보관소에 있는 폴더는 ${shown(actual)} 폴더입니다. 설정 → 일일 노트에서 대소문자를 고치기 전까지 새 일정은 ${shown(actual)} 폴더에 기록됩니다.`,
		notesElsewhere: (folder) => `일일 노트로 보이는 노트는 ${shown(folder)} 폴더에 있습니다.`,
		movedNotes: (count, folders) =>
			`${shownKo(folders)} 폴더의 노트 ${count}개는 이름이 날짜이고 템플릿의 제목이 들어 있어 일일 노트로 보입니다. 일일 노트 폴더가 지정되지 않아 캘린더는 이 노트를 표시하지 않고, 그 날짜에 노트를 하나 더 만들지도 않습니다. 일일 노트가 맞다면 설정 → 일일 노트에서 '새 파일 위치'를 ${folders.length === 1 ? `${shown(folders[0] ?? '')} 폴더` : '그 폴더'}로 지정하세요.`,
		notesOutside: (count, places, folder) =>
			`${shownKo(places)} 폴더의 노트 ${count}개는 이름이 날짜이고 템플릿의 제목이 들어 있어 일일 노트로 보이지만, 일일 노트 폴더 ${shown(folder)} 밖에 있어 캘린더는 이 노트를 표시하지 않고, 그 날짜에 노트를 하나 더 만들지도 않습니다. 이 노트를 ${shown(folder)} 폴더로 옮기세요.`,
		templateMissing: (path) =>
			`템플릿 "${path}" 파일을 찾을 수 없습니다. 마지막으로 읽은 제목을 그대로 씁니다. 설정 → 일일 노트에서 고치세요.`,
		templateNone: ko.templateNone,
		templateNoHeading: (path) =>
			`템플릿 "${path}"에 최상위 제목이 없어 일정을 표시하거나 추가할 분류가 없습니다. "# 업무"처럼 분류마다 제목을 한 줄씩 추가하세요. #이 하나인 제목만 분류가 되고, ## 제목은 분류가 되지 않습니다.`,
		templateVariableHeading: (path) =>
			`템플릿 "${path}"에 이름이 있는 최상위 제목이 없어 일정을 표시하거나 추가할 분류가 없습니다. "# {{date}}"나 "# {{title}}"처럼 템플릿 변수로 된 제목은 노트마다 달라지므로 분류로 치지 않습니다. "# 업무"처럼 이름이 있는 제목을 분류마다 한 줄씩 추가하세요.`,
		localeFormat: (format) =>
			`날짜 형식 "${format}"에 월이나 요일 이름이 들어 있어, 다른 언어로 만든 노트는 표시되지 않습니다. Obsidian 언어를 바꿔 가며 쓴다면 숫자로만 된 형식을 고르세요.`,
		unrecognizedNotes: (count, folder, format, example) =>
			`${shown(folder)} 폴더에 날짜 형식 "${format}"에 맞지 않는 노트가 ${count}개 있습니다(예: "${example}"). 이 노트는 표시하지 않고, 그 날짜에는 일정도 추가하지 않습니다. 설정 → 일일 노트에서 형식을 되돌리거나 노트 이름을 바꾸세요.`,
		unreadableNotes: (paths, more) =>
			`읽을 수 없어 항목을 표시하지 못한 노트가 있습니다: ${shownKo(paths)}${more > 0 ? ` 외 ${more}개` : ''}. 파일이 아직 이 기기에 다운로드되지 않았거나 다른 앱이 막고 있을 수 있습니다. 캘린더가 계속 다시 시도하며, 읽을 수 있게 되면 항목을 표시합니다.`,
		coreOff: "코어 플러그인 '일일 노트'가 꺼져 있어 아무것도 표시하지 못합니다. 설정 → 코어 플러그인에서 켜세요.",
	},
};

/** Words of the list under the calendar and its sort and filter menu. */
export interface DayListStrings {
	events: string;
	todos: string;
	/** Shown instead of the groups for a day with nothing in them: how to add to it. */
	addHint: string;
	addHintTouch: string;
	/** Under that hint, when the day's note has list items without a checkbox, which `setting` would show. */
	unreadPlain: (setting: string) => string;
	/** Under that hint, when the day's note has list items above every top-level heading; `boxes` when an entry also needs a checkbox. */
	unreadOutside: (heading: string, boxes: boolean) => string;
	/** The same when they are under a heading that differs from the category `kind` only in letter case or spaces. */
	unreadHeading: (heading: string, kind: string) => string;
	overdue: string;
	moveToToday: string;
	moreOverdue: (count: number) => string;
	/** A to-do that runs to a later day says so on its row. */
	until: (end: UntilDate) => string;
	/** A task's state, read out with its row. */
	done: string;
	notDone: string;
	sortAndFilter: string;
	sorts: Record<ListSort, string>;
	showCompleted: string;
	/** The button beside the day's name: its daily note, opened, or made when it has none. */
	openNote: string;
	createNote: string;
	/** The row that says what was deleted, with its Undo and dismiss buttons. */
	deleted: (title: string, day: string) => string;
	/** The same without the day, for a row under that very day, where it is no news. */
	deletedHere: (title: string) => string;
	/** A move in one sentence, as its row is named and read out. */
	movedRow: (title: string, from: string, to: string) => string;
	/** The row of a move: its title, cut short where it has no room, and on a line of its own the days, without the one the row is under. */
	movedTitle: (title: string) => string;
	movedTo: (to: string) => string;
	movedHere: (from: string) => string;
	movedDays: (from: string, to: string) => string;
	undo: string;
	/** What each of that row's buttons is called to a screen reader. */
	undoLabel: (title: string) => string;
	undoMoveLabel: (title: string) => string;
	dismissLabel: (title: string) => string;
	/** Under a row whose Undo could not put the lines back, and the button that copies them instead. */
	notPutBack: string;
	/** Under a row whose Undo waits for a newer deletion or move in the same note. */
	undoNewerFirst: (first: string) => string;
	/** Under a row whose note was not found. */
	noteMissing: string;
	/** The longer explanation of each of those three, shown as the note's tooltip and read by a screen reader. */
	whyChanged: string;
	whyNewerFirst: string;
	whyMissing: string;
	/** The same for a move, whose lines are in the other note or were never lost. */
	whyMoveMissing: string;
	/** The same for a move, one of whose notes changed. */
	moveChanged: string;
	whyMoveChanged: string;
	/** Under the row of a move whose entry is in neither note, or in both: with its Undo, waiting for a newer record, or with only its lines left. */
	inNeither: string;
	whyNeither: string;
	inNeitherWaits: (first: string) => string;
	inNeitherOff: string;
	whyNeitherOff: string;
	inBoth: string;
	whyBoth: string;
	inBothOff: string;
	whyBothOff: string;
	/** In full when the one to undo first is a move whose own row has left. */
	whyMoveFirst: (first: string) => string;
	copyLines: string;
	copyLinesLabel: (title: string) => string;
	/** On a phone only the newest Undo row shows at first; this opens, and then closes, the rest. */
	earlierDeletions: (count: number) => string;
	hideEarlierDeletions: string;
}

export const DAY_LIST_STRINGS: Record<SettingsLanguage, DayListStrings> = {
	en: {
		events: 'Events',
		todos: 'To-dos',
		addHint: 'Double-click a day, drag across days, or press Shift+Enter on a day to add an entry.',
		addHintTouch: 'Touch and hold a day to add an entry.',
		unreadPlain: (setting) => `This note has items without a checkbox, which are not shown. Write them as "- [ ]", or turn on "${setting}" in the settings.`,
		unreadOutside: (heading, boxes) =>
			`This note has items outside a top-level heading, which are not shown. Write entries under one, such as "${heading}"${boxes ? ', each with a checkbox (- [ ])' : ''}.`,
		unreadHeading: (heading, kind) => `The items under "# ${heading}" are not shown, because the category is "# ${kind}": capital letters and spaces have to match. Write the heading in this note the same way.`,
		overdue: 'Overdue',
		moveToToday: 'Move to today',
		moreOverdue: (count) => `Show ${count} more`,
		until: (end) => `until ${end.text}`,
		done: 'done',
		notDone: 'not done',
		sortAndFilter: 'Sort and filter',
		sorts: { start: 'Start date', note: 'Note order', unchecked: 'Unchecked first', kind: 'Category' },
		showCompleted: 'Show completed',
		openNote: 'Open note',
		createNote: 'Create note',
		deleted: (title, day) => `Deleted "${title}" (${day})`,
		deletedHere: (title) => `Deleted "${title}"`,
		movedRow: (title, from, to) => `Moved "${title}" from ${from} to ${to}`,
		movedTitle: (title) => `Moved "${title}"`,
		movedTo: (to) => `to ${to}`,
		movedHere: (from) => `from ${from}`,
		movedDays: (from, to) => `${from} → ${to}`,
		undo: 'Undo',
		undoLabel: (title) => `Undo deleting "${title}"`,
		undoMoveLabel: (title) => `Undo moving "${title}"`,
		dismissLabel: (title) => `Dismiss the Undo for "${title}"`,
		notPutBack: 'The note changed since the delete.',
		noteMissing: 'The note was not found.',
		whyChanged: 'The note changed since the delete, so Undo would not be safe and is off. Copy the lines, or dismiss this row. Undo returns if the note is exactly as the delete left it.',
		whyNewerFirst: 'In one note the newest deletion or move is undone first. Undo the newer one, then this one. Dismissing a newer deletion turns this one off for good.',
		whyMissing: 'The note was not found: it was renamed or deleted outside Obsidian. Copy the lines, or dismiss this row.',
		whyMoveMissing: 'One of the two notes was not found: it was renamed or deleted outside Obsidian. Undo needs both. You can dismiss this row.',
		moveChanged: 'A note changed since the move.',
		whyMoveChanged: 'One of the two notes changed since the move, so Undo would not be safe and is off. Move the entry back yourself, or dismiss this row. Undo returns if the note is exactly as the move left it.',
		inNeither: 'Now in neither note.',
		whyNeither: 'The entry was taken back out of the note it was moved to (as Ctrl+Z does there), but is not back in the note it came from. Undo puts it back there.',
		inNeitherWaits: (first) => `In neither note. First undo "${first}".`,
		inNeitherOff: 'In neither note. Copy its lines.',
		whyNeitherOff: 'The entry is in neither of the two notes, and one of them changed since the move, so Undo would not be safe and is off. Copy the lines and paste them where they belong.',
		inBoth: 'Now in both notes.',
		whyBoth: 'The entry is back in the note it came from (as Ctrl+Z does there), and still in the note it was moved to. Undo takes it out of the second.',
		inBothOff: 'In both notes. Remove one.',
		whyBothOff: 'The entry is back in the note it came from, and still in the note it was moved to. One of them changed since the move, so Undo would not be safe and is off. Remove the one you do not want.',
		whyMoveFirst: (first) => `"${first}" was moved out of this note, or into it, after this. The row of that move has left, but the command "Undo the last deletion or move" still undoes it, the newest first. Then this row has its Undo again.`,
		undoNewerFirst: (first) => `First undo "${first}".`,
		copyLines: 'Copy lines',
		copyLinesLabel: (title) => `Copy the lines of "${title}"`,
		earlierDeletions: (count) => `${count} earlier ${count === 1 ? 'deletion or move' : 'deletions and moves'}`,
		hideEarlierDeletions: 'Hide earlier deletions and moves',
	},
	ko: {
		events: '일정',
		todos: '할 일',
		addHint: '날짜를 두 번 클릭하거나, 여러 날짜에 걸쳐 끌거나, 날짜에서 Shift+Enter를 누르면 일정을 추가할 수 있습니다.',
		addHintTouch: '날짜를 길게 누르면 일정을 추가할 수 있습니다.',
		unreadPlain: (setting) => `이 노트의 체크박스 없는 항목은 표시되지 않습니다. "- [ ]"로 적거나, 설정에서 "${setting}" 옵션을 켜세요.`,
		unreadOutside: (heading, boxes) =>
			`이 노트에서 최상위 제목 밖에 적은 항목은 표시되지 않습니다. "${heading}" 같은 제목 아래에 ${boxes ? '체크박스(- [ ])로 ' : ''}적으세요.`,
		unreadHeading: (heading, kind) => `"# ${heading}" 아래 항목은 표시되지 않습니다. 분류 이름은 "# ${kind}"이고, 대소문자와 띄어쓰기까지 같아야 합니다. 이 노트의 제목을 똑같이 고치세요.`,
		overdue: '지난 할 일',
		moveToToday: '오늘로 옮기기',
		moreOverdue: (count) => `${count}개 더 보기`,
		until: (end) => `${end.text}까지`,
		done: '완료',
		notDone: '미완료',
		sortAndFilter: '정렬과 필터',
		sorts: { start: '시작일순', note: '노트 순서', unchecked: '끝내지 않은 항목 먼저', kind: '분류순' },
		showCompleted: '끝낸 항목 표시',
		openNote: '노트 열기',
		createNote: '노트 만들기',
		deleted: (title, day) => `"${title}" 항목을 지웠습니다 (${day})`,
		deletedHere: (title) => `"${title}" 지움`,
		movedRow: (title, from, to) => `"${title}" 항목을 옮겼습니다 (${from} → ${to})`,
		movedTitle: (title) => `옮김: "${title}"`,
		movedTo: (to) => `${to}로`,
		movedHere: (from) => `${from}에서`,
		movedDays: (from, to) => `${from} → ${to}`,
		undo: '되돌리기',
		undoLabel: (title) => `"${title}" 항목 삭제 되돌리기`,
		undoMoveLabel: (title) => `"${title}" 항목 이동 되돌리기`,
		dismissLabel: (title) => `"${title}" 항목의 되돌리기 닫기`,
		notPutBack: '지운 뒤 노트가 바뀌었습니다.',
		noteMissing: '노트를 찾을 수 없습니다.',
		whyChanged: '지운 뒤에 노트가 바뀌어 되돌리기를 끕니다. 줄을 복사하거나 이 줄을 닫으세요. 노트가 지운 직후 모습과 똑같아지면 되돌리기가 다시 켜집니다.',
		whyNewerFirst: '한 노트에서는 더 나중에 지우거나 옮긴 것부터 되돌립니다. 더 나중 것을 먼저 되돌린 뒤 이 항목을 되돌리세요. 더 나중에 지운 것의 줄을 닫으면 이 항목은 되돌릴 수 없게 됩니다.',
		whyMissing: '노트를 찾을 수 없습니다. Obsidian 밖에서 이름이 바뀌었거나 지워졌습니다. 줄을 복사하거나 이 줄을 닫으세요.',
		whyMoveMissing: '두 노트 중 하나를 찾을 수 없습니다. Obsidian 밖에서 이름이 바뀌었거나 지워졌습니다. 되돌리려면 두 노트가 모두 있어야 합니다. 이 줄은 닫아도 됩니다.',
		moveChanged: '옮긴 뒤 노트가 바뀌었습니다.',
		whyMoveChanged: '옮긴 뒤에 두 노트 중 하나가 바뀌어 되돌리기를 끕니다. 항목을 직접 다시 옮기거나 이 줄을 닫으세요. 노트가 옮긴 직후 모습과 똑같아지면 되돌리기가 다시 켜집니다.',
		inNeither: '지금 두 노트 어디에도 없습니다.',
		whyNeither: '옮겨 간 노트에서는 다시 빠졌지만(그 노트에서 Ctrl+Z를 한 경우 등) 원래 노트에는 돌아오지 않았습니다. 되돌리기를 누르면 원래 노트에 다시 넣습니다.',
		inNeitherWaits: (first) => `어디에도 없음. 먼저 되돌리기: "${first}"`,
		inNeitherOff: '어디에도 없음. 줄을 복사하세요.',
		whyNeitherOff: '항목이 두 노트 어디에도 없고, 옮긴 뒤에 노트가 바뀌어 되돌리기를 끕니다. 줄을 복사해 알맞은 곳에 붙여 넣으세요.',
		inBoth: '지금 두 노트에 모두 있습니다.',
		whyBoth: '원래 노트에 돌아왔지만(그 노트에서 Ctrl+Z를 한 경우 등) 옮겨 간 노트에도 그대로 있습니다. 되돌리기를 누르면 옮겨 간 노트에서 뺍니다.',
		inBothOff: '두 노트에 모두 있음. 하나를 지우세요.',
		whyBothOff: '항목이 원래 노트에 돌아왔지만 옮겨 간 노트에도 그대로 있고, 옮긴 뒤에 노트가 바뀌어 되돌리기를 끕니다. 필요 없는 쪽을 지우세요.',
		whyMoveFirst: (first) => `이보다 나중에 "${first}" 항목을 이 노트에서, 또는 이 노트로 옮겼습니다. 그 이동의 줄은 사라졌지만 명령 "마지막 삭제나 이동 되돌리기"로 더 나중 것부터 되돌릴 수 있습니다. 그러면 이 줄의 되돌리기가 다시 켜집니다.`,
		undoNewerFirst: (first) => `먼저 되돌리기: "${first}"`,
		copyLines: '줄 복사',
		copyLinesLabel: (title) => `"${title}" 항목의 줄 복사`,
		earlierDeletions: (count) => `이전에 지우거나 옮긴 항목 ${count}개`,
		hideEarlierDeletions: '이전에 지우거나 옮긴 항목 숨기기',
	},
};

/**
 * The warnings to show for the template's state and the daily notes `issues`. The calendar shows
 * what stops it from working (core plugin off, folder, template, notes it cannot read); the
 * settings tab shows the core plugin and the template in its own row, and also the format caveat,
 * which only matters to someone choosing a format.
 */
export function dailyNotesWarnings(
	template: TemplateHeadings,
	issues: readonly DailyNotesIssue[],
	t: WarningStrings,
	show: { template: boolean; localeFormat: boolean },
): string[] {
	const warnings: string[] = [];
	if (show.template && template.status === 'off') warnings.push(t.coreOff);
	for (const issue of issues) {
		if (issue.kind === 'folder-missing') {
			if (issue.caseVariant !== null) {
				warnings.push(t.folderCaseVariant(issue.folder, issue.caseVariant));
			} else {
				const elsewhere = issue.elsewhere === null ? '' : ` ${t.notesElsewhere(issue.elsewhere)}`;
				warnings.push(t.folderMissing(issue.folder) + elsewhere);
			}
		} else if (issue.kind === 'unrecognized-notes') {
			warnings.push(t.unrecognizedNotes(issue.count, issue.folder, issue.format, issue.example));
		} else if (issue.kind === 'moved-notes') {
			warnings.push(t.movedNotes(issue.count, issue.folders));
		} else if (issue.kind === 'notes-outside') {
			warnings.push(t.notesOutside(issue.count, issue.places, issue.folder));
		} else if (show.localeFormat) {
			warnings.push(t.localeFormat(issue.format));
		}
	}
	if (show.template && template.status === 'missing') warnings.push(t.templateMissing(template.path));
	// Every add fails until a template is set, and a new vault starts this way.
	if (show.template && template.status === 'no-template') warnings.push(t.templateNone);
	if (show.template && lacksHeadings(template)) warnings.push(template.variableH1 ? t.templateVariableHeading(template.path) : t.templateNoHeading(template.path));
	return warnings;
}

/** How many of the notes that could not be read the warning names. */
const UNREADABLE_NAMED = 3;

/** The warning about the daily notes at `paths`, which could not be read; null when there are none. */
export function unreadableWarning(paths: readonly string[], t: WarningStrings): string | null {
	if (paths.length === 0) return null;
	const named = paths.slice(0, UNREADABLE_NAMED);
	return t.unreadableNotes(named, paths.length - named.length);
}

/** Whether the template was read and has no top-level heading that gives a category, as one written with `##` headings has none. */
export function lacksHeadings(template: TemplateHeadings): template is Extract<TemplateHeadings, { path: string }> {
	return template.status === 'ok' && template.h1s.length === 0;
}

/** Why there is no category to add an entry to, and what to do about it. */
export function noKindsMessage(template: TemplateHeadings, m: MessageStrings): string {
	switch (template.status) {
		case 'off':
			return m.coreOffAdd;
		case 'no-template':
			return m.noKindsNoTemplate;
		case 'missing':
			return m.noKindsTemplateMissing(template.path);
		case 'ok':
			return lacksHeadings(template) ? (template.variableH1 ? m.noKindsVariable : m.noKindsNoHeading) : m.noKindsAllOff;
	}
}

/** The header buttons' labels for one way of stepping through the calendar. */
export interface NavStrings {
	previous: string;
	current: string;
	next: string;
}

/** Words of the calendar itself, its menus, its dialogs, its commands and its ribbon button. */
export interface CalendarStrings {
	viewTitle: string;
	ribbon: string;
	commandOpen: string;
	commandReload: string;
	commandToday: string;
	commandPrevious: string;
	commandNext: string;
	commandAddToday: string;
	commandAddSelected: string;
	commandOpenSelected: string;
	commandUndoDelete: string;
	commandCloseNotices: string;
	/** The copy dialog's heading, before the entry's title. */
	copyHeading: string;
	month: NavStrings;
	week: NavStrings;
	/** What a day of the calendar holds, read out with its date: its daily note, its unchecked tasks, its events. */
	dayNote: string;
	dayOpenTasks: string;
	dayEvents: (count: number) => string;
	openNote: string;
	markDone: string;
	markNotDone: string;
	changeDuration: string;
	moveToDate: string;
	changeCategory: string;
	/** The entry menu's item that turns an event into a to-do, and a to-do into an event. */
	makeTodo: string;
	makeEvent: string;
	/** The entry menu's other items: edit the title, copy to another day, delete. */
	editTitle: string;
	copyToDate: string;
	deleteEntry: string;
	/** The edit-title dialog: its heading, its Save button, and why a title is refused. */
	editTitleHeading: string;
	save: string;
	titleEmpty: string;
	titleReadsDifferently: string;
	/** The copy dialog's button. */
	copy: string;
	/** The delete dialog: its heading, what it asks naming the entry and its days, and its button. */
	deleteHeading: string;
	deleteMessage: (title: string, range: string) => string;
	delete: string;
	/** The prompt of the list of categories an entry can be moved to. */
	chooseCategory: string;
	titlePlaceholder: string;
	/** Under the title of a one-day entry: `token` (`~12-10`) at the end makes it last until `until`. */
	rangeHint: (token: string, until: string) => string;
	category: string;
	type: string;
	event: string;
	todo: string;
	add: string;
	days: string;
	oneDayShorter: string;
	oneDayLonger: string;
	/** A preset chip's label: 1, 2 and 3 days, and 7 as a week. */
	presetDays: (days: number) => string;
	ends: string;
	invalidDuration: string;
	/** Under the duration dialog's preview when the start changed: the entry goes to the note of `day`. */
	startMoves: (day: string) => string;
	starts: string;
	chooseDate: string;
	/** A date dialog's word for a date before the year `first` or after `last`, which it does not take. */
	datesOutOfRange: (first: number, last: number) => string;
	/** The add dialog's word for a title ending in a date, its year written out, before the day the entry starts. */
	titleEndBeforeStart: string;
	/** The add dialog's word for a title ending in a `~` date that is no day, such as `~02-30`. */
	titleEndNoDay: string;
	/** A date dialog's word for an end that its start and days, or a move, would put after the year `last`. */
	endsAfter: (last: number) => string;
	cancel: string;
	apply: string;
	move: string;
}

export const CALENDAR_STRINGS: Record<SettingsLanguage, CalendarStrings> = {
	en: {
		viewTitle: 'Sidebar calendar',
		ribbon: 'Open sidebar calendar',
		commandOpen: 'Open calendar',
		commandReload: 'Reload entries',
		commandToday: 'Go to today',
		commandPrevious: 'Show previous month or week',
		commandNext: 'Show next month or week',
		commandAddToday: 'Add entry to today',
		commandAddSelected: 'Add entry to the selected day',
		commandOpenSelected: "Open the selected day's note",
		commandUndoDelete: 'Undo the last deletion or move',
		commandCloseNotices: 'Close notices',
		copyHeading: 'Copy to date',
		month: { previous: 'Previous month', current: 'Current month', next: 'Next month' },
		week: { previous: 'Previous week', current: 'This week', next: 'Next week' },
		dayNote: 'daily note',
		dayOpenTasks: 'unchecked tasks',
		dayEvents: (count) => (count === 1 ? '1 event' : `${count} events`),
		openNote: 'Open note',
		markDone: 'Mark done',
		markNotDone: 'Mark not done',
		changeDuration: 'Change dates…',
		moveToDate: 'Move to date…',
		changeCategory: 'Change category…',
		makeTodo: 'Make it a to-do',
		makeEvent: 'Make it an event',
		editTitle: 'Edit title…',
		copyToDate: 'Copy to date…',
		deleteEntry: 'Delete…',
		editTitleHeading: 'Edit title',
		save: 'Save',
		titleEmpty: 'Write a title.',
		titleReadsDifferently: 'Written like this, the line would be read with other dates or another checkbox. Take the ~ date or [x] out of the title.',
		copy: 'Copy',
		deleteHeading: 'Delete entry',
		deleteMessage: (title, range) => `Delete "${title}" (${range})? Its line and the lines indented under it are removed from the note. The note and its headings stay.`,
		delete: 'Delete',
		chooseCategory: 'Move to which category?',
		titlePlaceholder: 'Title, e.g. 10:00 Standup',
		rangeHint: (token, until) => `End the title with ${token} to make it last until ${until}.`,
		category: 'Category',
		type: 'Type',
		event: 'Event',
		todo: 'To do',
		add: 'Add',
		days: 'Days',
		oneDayShorter: 'One day shorter',
		oneDayLonger: 'One day longer',
		presetDays: (days) => (days === 7 ? '1 week' : days === 1 ? '1 day' : `${days} days`),
		ends: 'Ends',
		invalidDuration: 'Enter a whole number of days, 1 or more, or an end date on or after the start.',
		startMoves: (day) => `The entry moves to the daily note of ${day}, its new first day.`,
		starts: 'Starts',
		chooseDate: 'Choose a date.',
		datesOutOfRange: (first, last) => `Dates go from ${first} to ${last}. Check the year.`,
		titleEndBeforeStart: 'The date after ~ is before the start. Check the year.',
		titleEndNoDay: 'The date after ~ is not a day on the calendar. Check it.',
		endsAfter: (last) => `The entry would then end after ${last}.`,
		cancel: 'Cancel',
		apply: 'Apply',
		move: 'Move',
	},
	ko: {
		viewTitle: '사이드바 캘린더',
		ribbon: '사이드바 캘린더 열기',
		commandOpen: '캘린더 열기',
		commandReload: '일정 다시 읽기',
		commandToday: '오늘로 이동',
		commandPrevious: '이전 달이나 주 보기',
		commandNext: '다음 달이나 주 보기',
		commandAddToday: '오늘에 일정 추가',
		commandAddSelected: '선택한 날짜에 일정 추가',
		commandOpenSelected: '선택한 날짜의 노트 열기',
		commandUndoDelete: '마지막 삭제나 이동 되돌리기',
		commandCloseNotices: '알림 닫기',
		copyHeading: '다른 날짜로 복사',
		month: { previous: '이전 달', current: '이번 달', next: '다음 달' },
		week: { previous: '이전 주', current: '이번 주', next: '다음 주' },
		dayNote: '일일 노트 있음',
		dayOpenTasks: '끝내지 않은 항목 있음',
		dayEvents: (count) => `일정 ${count}개`,
		openNote: '노트 열기',
		markDone: '완료로 표시',
		markNotDone: '완료 표시 해제',
		changeDuration: '날짜 바꾸기…',
		moveToDate: '다른 날짜로 옮기기…',
		changeCategory: '분류 바꾸기…',
		makeTodo: '할 일로 바꾸기',
		makeEvent: '일정으로 바꾸기',
		editTitle: '제목 고치기…',
		copyToDate: '다른 날짜로 복사…',
		deleteEntry: '지우기…',
		editTitleHeading: '제목 고치기',
		save: '저장',
		titleEmpty: '제목을 입력하세요.',
		titleReadsDifferently: '이렇게 쓰면 줄이 다른 날짜나 다른 체크박스로 읽힙니다. 제목에서 ~ 날짜나 [x]를 빼세요.',
		copy: '복사',
		deleteHeading: '항목 지우기',
		deleteMessage: (title, range) => `"${title}" 항목(${range})을 지울까요? 노트에서 그 줄과 아래에 들여쓴 줄이 지워집니다. 노트와 제목은 그대로 남습니다.`,
		delete: '지우기',
		chooseCategory: '어느 분류로 옮길까요?',
		titlePlaceholder: '제목 (예: 10:00 회의)',
		rangeHint: (token, until) => `제목 끝에 ${token}처럼 적으면 ${until}까지 이어지는 일정이 됩니다.`,
		category: '분류',
		type: '종류',
		event: '일정',
		todo: '할 일',
		add: '추가',
		days: '일수',
		oneDayShorter: '하루 줄이기',
		oneDayLonger: '하루 늘리기',
		presetDays: (days) => (days === 7 ? '1주' : `${days}일`),
		ends: '종료일',
		invalidDuration: '1 이상의 일수를 입력하거나, 시작일과 같거나 그 뒤인 종료일을 고르세요.',
		startMoves: (day) => `항목은 새 첫날인 ${day} 일일 노트로 옮겨집니다.`,
		starts: '시작일',
		chooseDate: '날짜를 고르세요.',
		datesOutOfRange: (first, last) => `날짜는 ${first}년부터 ${last}년까지만 쓸 수 있습니다. 연도를 확인하세요.`,
		titleEndBeforeStart: '~ 뒤의 날짜가 시작일보다 앞섭니다. 연도를 확인하세요.',
		titleEndNoDay: '~ 뒤의 날짜는 달력에 없는 날짜입니다. 날짜를 확인하세요.',
		endsAfter: (last) => `그러면 일정이 ${last}년보다 뒤에 끝납니다.`,
		cancel: '취소',
		apply: '적용',
		move: '옮기기',
	},
};

/** Text of the notices, and of the errors that end an edit and are shown in one. */
export interface MessageStrings {
	/** The "Reload entries" command's notice, after the plugin's name. */
	summary: (entries: number, notes: number, kinds: readonly string[]) => string;
	summaryCoreOff: string;
	summaryNoKinds: string;
	/** An edit that failed: `failure` says which, `reason` why. */
	failed: (failure: string, reason: string) => string;
	couldNotAdd: (title: string) => string;
	couldNotMove: (title: string) => string;
	couldNotChange: (title: string) => string;
	changedBeforeMove: (title: string) => string;
	/** An event or to-do that is no longer in the note as it was when its menu opened. */
	changedBeforeConvert: (title: string) => string;
	/** A move that went through; `range` is where the entry is now. */
	moved: (title: string, range: string) => string;
	/** A new start that went through, which moved the entry to that day's note; `range` is its days now. */
	datesChanged: (title: string, range: string) => string;
	/** A change of category that went through; `kind` is the H1 the entry is under now. */
	kindChanged: (title: string, kind: string) => string;
	/** An event made a to-do, or a to-do an event, in the same category. */
	madeTodo: (title: string) => string;
	madeEvent: (title: string) => string;
	couldNotDelete: (title: string) => string;
	couldNotCopy: (title: string) => string;
	couldNotRestore: (title: string) => string;
	/** A deletion that cannot be undone because the note is no longer as the delete left it. */
	cannotUndo: (title: string) => string;
	/** The same three for a move: its Undo failed, a note is no longer as it was, or both are back already. */
	couldNotUndoMove: (title: string) => string;
	/** `way` is what is left: to copy the lines from the row, to remove one of two, or nothing amiss. */
	cannotUndoMove: (title: string, way: 'copy' | 'both' | 'none') => string;
	moveAlreadyBack: (title: string) => string;
	/** Said once when a moved entry turns out to be in neither note, with its Undo or without, or in both. */
	nowInNeither: (title: string) => string;
	nowInNeitherOff: (title: string) => string;
	nowInBoth: (title: string) => string;
	nowInBothOff: (title: string) => string;
	/** Undo of a deletion or move that has a newer one in the same note to be undone first. */
	undoNewerFirst: (title: string, first: string) => string;
	/** Spoken when an overdue to-do is ticked, or unticked again, in today's list, where it stays. */
	tickedOverdue: (title: string) => string;
	untickedOverdue: (title: string) => string;
	/** Read out when the keyboard closed the notices that stay. */
	noticesClosed: (count: number) => string;
	/** Spoken after an Undo that went through; `day` is the entry's first day. */
	restored: (title: string, day: string) => string;
	movedBack: (title: string, day: string) => string;
	/** The note is exactly as it was before the delete (Ctrl+Z): the row leaves, nothing was written. */
	alreadyBack: (title: string) => string;
	/** Spoken when a row loses its Undo because the note changed, and when it gets it back. */
	undoOff: (title: string) => string;
	undoOn: (title: string) => string;
	/** A record pushed out to make room, whose lines the notice offers to copy. */
	undoDropped: (title: string) => string;
	copiedLines: (title: string) => string;
	/** An entry copied; `range` is the days of the copy. */
	copied: (title: string, range: string) => string;
	/** The notice after a delete from a note's own menu, with its Undo button. */
	undo: string;
	couldNotCreateNote: (day: string) => string;
	coreOffOpen: string;
	coreOffMove: string;
	coreOffAdd: string;
	sameNote: (title: string) => string;
	copiedTwice: (title: string, target: string, source: string) => string;
	folderMoved: (path: string) => string;
	templateMoved: (path: string) => string;
	noKindsNoTemplate: string;
	noKindsTemplateMissing: (path: string) => string;
	/** The template has no top-level heading, so no category could be turned on either. */
	noKindsNoHeading: string;
	/** It has some, all made of a template variable. */
	noKindsVariable: string;
	noKindsAllOff: string;
	strayNote: (path: string, day: string, format: string) => string;
	movedNote: (path: string, day: string, folder: string) => string;
	outsideNote: (path: string, day: string, folder: string) => string;
	folderMissing: (folder: string, elsewhere: string | null) => string;
	createFailed: (path: string, error: string) => string;
	createFolderFailed: (path: string, error: string) => string;
	folderIsFile: (path: string) => string;
	templateNotFound: (path: string, day: string) => string;
	templateUnreadable: (path: string, error: string, day: string) => string;
	/** The template leaves a code block (`mark` ```) or frontmatter (`---`) open, so a note made from it cannot be written to. */
	templateNotEditable: (path: string, mark: string, day: string) => string;
	noteNotFound: (path: string) => string;
	noteChanged: (path: string) => string;
	/** A note whose own save has not finished after a while, so an edit of it was not made. */
	noteBusy: (path: string) => string;
	unclosedCodeBlock: (path: string) => string;
	unclosedFrontmatter: (path: string) => string;
	/** data.json was damaged when the plugin started; `copy` is where the damaged file was kept. */
	settingsDamaged: (copy: string) => string;
	/** data.json was found damaged while the plugin ran, just before saving over it. */
	settingsDamagedLater: (copy: string) => string;
	/** The damaged data.json at `path` could not be copied (`reason`), so nothing is saved over it. */
	settingsNotKept: (path: string, reason: string) => string;
}

export const MESSAGE_STRINGS: Record<SettingsLanguage, MessageStrings> = {
	en: {
		summary: (entries, notes, kinds) =>
			`${entries} ${entries === 1 ? 'entry' : 'entries'} in ${notes} daily ${notes === 1 ? 'note' : 'notes'} under ${kinds.map((k) => `"# ${k}"`).join(', ')}.`,
		summaryCoreOff: 'Turn on the core Daily notes plugin to read entries.',
		summaryNoKinds: 'No categories. Add a top-level heading (# …) to the daily note template.',
		failed: (failure, reason) => `${failure}: ${reason}`,
		couldNotAdd: (title) => `Could not add "${title}"`,
		couldNotMove: (title) => `Could not move "${title}"`,
		couldNotChange: (title) => `Could not change "${title}"`,
		changedBeforeMove: (title) => `"${title}" changed before it could be moved. Try again.`,
		changedBeforeConvert: (title) => `"${title}" changed in the note first. Try again.`,
		moved: (title, range) => `Moved "${title}" to ${range}.`,
		datesChanged: (title, range) => `"${title}" now runs ${range}. It moved to the daily note of its first day.`,
		kindChanged: (title, kind) => `Moved "${title}" to the ${kind} category.`,
		madeTodo: (title) => `"${title}" is now a to-do.`,
		madeEvent: (title) => `"${title}" is now an event.`,
		couldNotDelete: (title) => `Could not delete "${title}"`,
		couldNotCopy: (title) => `Could not copy "${title}"`,
		couldNotRestore: (title) => `Could not undo the deletion of "${title}"`,
		cannotUndo: (title) => `"${title}" was not put back: the note changed since it was deleted (Ctrl+Z in the note counts), so nothing was written. Its row stays, with a button to copy the lines.`,
		undoNewerFirst: (title, first) => `Undo "${first}" first, which is newer and touches the same note, then "${title}".`,
		tickedOverdue: (title) => `"${title}" is done. It stays in the list until another day is selected.`,
		untickedOverdue: (title) => `"${title}" is not done.`,
		noticesClosed: (count) => (count === 1 ? 'Closed the notice.' : `Closed ${count} notices.`),
		restored: (title, day) => `Restored "${title}" (${day}).`,
		movedBack: (title, day) => `Moved "${title}" back to ${day}.`,
		alreadyBack: (title) => `"${title}" is already back in the note (as after Ctrl+Z). Nothing was written.`,
		couldNotUndoMove: (title) => `Could not undo the move of "${title}"`,
		cannotUndoMove: (title, way) =>
			`The move of "${title}" was not undone: a note changed since, so nothing was written.${{ copy: ' It is in neither note; its row has a button to copy the lines.', both: ' It is in both notes; remove the one you do not want.', none: ' To take it back, move it yourself.' }[way]}`,
		moveAlreadyBack: (title) => `The move of "${title}" is already undone in both notes. Nothing was written.`,
		nowInNeither: (title) => `"${title}" is in neither note now. Undo in the calendar's list puts it back where it came from. If you removed it yourself, dismiss its row there.`,
		nowInNeitherOff: (title) => `"${title}" is in neither note now, and Undo is off because a note changed since the move. Its row in the calendar's list still has its lines to copy. If you removed it yourself, dismiss that row.`,
		nowInBoth: (title) => `"${title}" is in both notes now. Undo in the calendar's list takes it out of the one it was moved to.`,
		nowInBothOff: (title) => `"${title}" is in both notes now, and Undo is off because a note changed since the move. Remove the one you do not want.`,
		undoOff: (title) => `Undo for "${title}" is off: the note changed.`,
		undoOn: (title) => `Undo for "${title}" is available again.`,
		undoDropped: (title) => `Undo for "${title}" is no longer kept (too many deletions and moves).`,
		copiedLines: (title) => `Copied the lines of "${title}" to the clipboard.`,
		copied: (title, range) => `Copied "${title}" to ${range}.`,
		undo: 'Undo',
		couldNotCreateNote: (day) => `Could not create the note for ${day}`,
		coreOffOpen: 'Turn on the core Daily notes plugin to open daily notes.',
		coreOffMove: 'Turn on the core Daily notes plugin to move entries.',
		coreOffAdd: 'Turn on the core Daily notes plugin to add entries.',
		sameNote: (title) => `"${title}" stays where it is: with this daily note format, one note holds both dates.`,
		copiedTwice: (title, target, source) =>
			`"${title}" was copied to ${target}, but ${source} changed meanwhile, so it is still there too. Remove one of them.`,
		folderMoved: (path) => `The daily notes folder moved to "${path}". Update the folder in Settings → Daily notes so the calendar finds the notes there.`,
		templateMoved: (path) => `The daily notes template moved to "${path}". Update the template in Settings → Daily notes.`,
		noKindsNoTemplate: 'Set a template in Settings → Daily notes. Its top-level headings (# …) are the categories you add entries to.',
		noKindsTemplateMissing: (path) => `The daily notes template "${path}" was not found. Fix it in Settings → Daily notes.`,
		noKindsNoHeading: 'There are no categories yet. Add a top-level heading, such as "# Work", to the daily note template.',
		noKindsVariable: 'There are no categories yet. A heading made of a template variable, such as "# {{date}}", does not count: add a top-level heading with a name, such as "# Work", to the daily note template.',
		noKindsAllOff: 'Add a top-level heading (# …) to the daily note template, or turn a category on in the Sidebar Calendar settings.',
		strayNote: (path, day, format) =>
			`${path} seems to be the daily note of ${day}, but its name does not match the date format "${format}" in the language Obsidian uses now, so no second note was made. Rename it, or set the format back in Settings → Daily notes.`,
		movedNote: (path, day, folder) =>
			`${path} seems to be the daily note of ${day} (it has your template's headings), but no daily notes folder is set, so the calendar does not read it and made no second note. If your daily notes are kept in "${folder || '/'}", set New file location to it in Settings → Daily notes.`,
		outsideNote: (path, day, folder) =>
			`${path} seems to be the daily note of ${day} (it has your template's headings), but it is outside the daily notes folder "${folder}", so the calendar does not read it and made no second note. Move it into "${folder}".`,
		folderMissing: (folder, elsewhere) =>
			`the daily notes folder "${folder}" does not exist, so no note was made.${elsewhere === null ? '' : ` Notes named like daily notes are in "${elsewhere || '/'}".`} Fix the folder in Settings → Daily notes, or create "${folder}".`,
		createFailed: (path, error) => `Could not create ${path}: ${error}`,
		createFolderFailed: (path, error) => `Could not create the folder ${path}: ${error}`,
		folderIsFile: (path) => `Could not create the folder ${path}: a file has that name`,
		templateNotFound: (path, day) =>
			`the daily notes template "${path}" was not found, so no daily note was made for ${day}. Fix the template in Settings → Daily notes.`,
		templateUnreadable: (path, error, day) =>
			`the daily notes template "${path}" could not be read (${error}), so no daily note was made for ${day}. Fix the template in Settings → Daily notes.`,
		templateNotEditable: (path, mark, day) =>
			`the daily notes template "${path}" leaves a ${mark === '---' ? 'frontmatter' : 'code block'} (${mark}) unclosed, so no daily note was made for ${day}: entries could not be added to it. Close it in the template and try again.`,
		settingsDamaged: (copy) =>
			`Sidebar Calendar's settings file was damaged and could not be read, so it started with the default settings; set your category colors and other settings again. A copy of the damaged file is at ${copy}.`,
		settingsDamagedLater: (copy) =>
			`Sidebar Calendar's settings file was damaged by a sync or another app, so the settings in use were saved again. A copy of the damaged file is at ${copy}.`,
		settingsNotKept: (path, reason) =>
			`Sidebar Calendar's settings file ${path} could not be read, and no copy of it could be made (${reason}). So as not to overwrite it, changes to the settings are not saved until you repair or delete the file.`,
		noteNotFound: (path) => `${path} was not found`,
		noteChanged: (path) => `${path} changed since the calendar showed it. Try again.`,
		noteBusy: (path) => `${path} is still being saved; try again`,
		unclosedCodeBlock: (path) => `${path} has an unclosed code block (\`\`\`); close it and try again`,
		unclosedFrontmatter: (path) => `${path} has unclosed frontmatter (---); close it and try again`,
	},
	ko: {
		summary: (entries, notes, kinds) =>
			`일일 노트 ${notes}개에서 일정 ${entries}개를 읽었습니다(분류: ${kinds.map((k) => `"# ${k}"`).join(', ')}).`,
		summaryCoreOff: "일정을 읽으려면 코어 플러그인 '일일 노트'를 켜세요.",
		summaryNoKinds: '분류가 없습니다. 일일 노트 템플릿에 최상위 제목(# …)을 추가하세요.',
		failed: (failure, reason) => `${failure}: ${reason}`,
		couldNotAdd: (title) => `"${title}" 항목을 추가하지 못했습니다`,
		couldNotMove: (title) => `"${title}" 항목을 옮기지 못했습니다`,
		couldNotChange: (title) => `"${title}" 항목을 바꾸지 못했습니다`,
		changedBeforeMove: (title) => `옮기기 전에 "${title}" 항목이 바뀌었습니다. 다시 시도하세요.`,
		changedBeforeConvert: (title) => `그 사이 노트에서 "${title}" 항목이 바뀌었습니다. 다시 시도하세요.`,
		moved: (title, range) => `"${title}" 항목을 ${range}에 옮겼습니다.`,
		datesChanged: (title, range) => `"${title}" 항목의 기간을 바꿨습니다(${range}). 항목은 첫날 일일 노트로 옮겼습니다.`,
		kindChanged: (title, kind) => `"${title}" 항목을 ${kind} 분류에 옮겼습니다.`,
		madeTodo: (title) => `"${title}" 항목을 할 일로 바꿨습니다.`,
		madeEvent: (title) => `"${title}" 항목을 일정으로 바꿨습니다.`,
		couldNotDelete: (title) => `"${title}" 항목을 지우지 못했습니다`,
		couldNotCopy: (title) => `"${title}" 항목을 복사하지 못했습니다`,
		couldNotRestore: (title) => `"${title}" 항목을 되돌리지 못했습니다`,
		cannotUndo: (title) => `"${title}" 항목을 되돌리지 않았습니다. 지운 뒤에 노트가 바뀌었습니다(노트에서 Ctrl+Z를 한 경우도 포함). 아무것도 쓰지 않았고, 그 줄은 남아 있으며 줄을 복사할 수 있습니다.`,
		undoNewerFirst: (title, first) => `같은 노트에서 더 나중에 지우거나 옮긴 "${first}" 항목을 먼저 되돌린 뒤 "${title}" 항목을 되돌리세요.`,
		tickedOverdue: (title) => `"${title}" 완료. 다른 날짜를 선택할 때까지 목록에 남아 있습니다.`,
		untickedOverdue: (title) => `"${title}" 미완료.`,
		noticesClosed: (count) => (count === 1 ? '알림을 닫았습니다.' : `알림 ${count}개를 닫았습니다.`),
		restored: (title, day) => `"${title}" 항목을 되돌렸습니다 (${day}).`,
		movedBack: (title, day) => `"${title}" 항목을 ${day}로 다시 옮겼습니다.`,
		alreadyBack: (title) => `"${title}" 항목은 이미 노트에 돌아와 있습니다(Ctrl+Z로 되돌린 경우 등). 아무것도 쓰지 않았습니다.`,
		couldNotUndoMove: (title) => `"${title}" 항목의 이동을 되돌리지 못했습니다`,
		cannotUndoMove: (title, way) =>
			`"${title}" 항목의 이동을 되돌리지 않았습니다. 옮긴 뒤에 노트가 바뀌어 아무것도 쓰지 않았습니다.${{ copy: ' 항목이 두 노트 어디에도 없습니다. 캘린더 목록의 그 줄에서 줄을 복사할 수 있습니다.', both: ' 항목이 두 노트에 모두 있습니다. 필요 없는 쪽을 지우세요.', none: ' 원래 날짜로 돌리려면 직접 옮기세요.' }[way]}`,
		moveAlreadyBack: (title) => `"${title}" 항목의 이동은 두 노트에서 이미 되돌려져 있습니다. 아무것도 쓰지 않았습니다.`,
		nowInNeither: (title) => `"${title}" 항목이 지금 두 노트 어디에도 없습니다. 캘린더 목록에서 되돌리기를 누르면 원래 노트에 다시 넣습니다. 직접 지웠다면 목록의 그 줄을 닫으세요.`,
		nowInNeitherOff: (title) => `"${title}" 항목이 지금 두 노트 어디에도 없고, 옮긴 뒤에 노트가 바뀌어 되돌릴 수 없습니다. 캘린더 목록의 그 줄에서 항목의 줄을 복사할 수 있습니다. 직접 지웠다면 그 줄을 닫으세요.`,
		nowInBoth: (title) => `"${title}" 항목이 지금 두 노트에 모두 있습니다. 캘린더 목록에서 되돌리기를 누르면 옮겨 간 노트에서 뺍니다.`,
		nowInBothOff: (title) => `"${title}" 항목이 지금 두 노트에 모두 있고, 옮긴 뒤에 노트가 바뀌어 되돌릴 수 없습니다. 필요 없는 쪽을 지우세요.`,
		undoOff: (title) => `"${title}" 항목의 되돌리기가 꺼졌습니다. 노트가 바뀌었습니다.`,
		undoOn: (title) => `"${title}" 항목을 다시 되돌릴 수 있습니다.`,
		undoDropped: (title) => `"${title}" 항목의 되돌리기는 더 이상 보관하지 않습니다(지우거나 옮긴 항목이 너무 많음).`,
		copiedLines: (title) => `"${title}" 항목의 줄을 클립보드에 복사했습니다.`,
		copied: (title, range) => `"${title}" 항목을 ${range}에 복사했습니다.`,
		undo: '되돌리기',
		couldNotCreateNote: (day) => `${day} 노트를 만들지 못했습니다`,
		coreOffOpen: "일일 노트를 열려면 코어 플러그인 '일일 노트'를 켜세요.",
		coreOffMove: "일정을 옮기려면 코어 플러그인 '일일 노트'를 켜세요.",
		coreOffAdd: "일정을 추가하려면 코어 플러그인 '일일 노트'를 켜세요.",
		sameNote: (title) => `"${title}" 항목은 그대로 둡니다. 지금 날짜 형식에서는 두 날짜가 같은 노트에 들어갑니다.`,
		copiedTwice: (title, target, source) =>
			`"${title}" 항목을 ${target} 노트에 복사했지만, 그사이 ${source} 노트가 바뀌어 원래 자리에도 남아 있습니다. 둘 중 하나를 지우세요.`,
		folderMoved: (path) => `일일 노트 폴더가 옮겨졌습니다(새 위치: "${path}"). 캘린더가 노트를 찾을 수 있도록 설정 → 일일 노트에서 폴더를 바꾸세요.`,
		templateMoved: (path) => `일일 노트 템플릿이 옮겨졌습니다(새 위치: "${path}"). 설정 → 일일 노트에서 템플릿을 바꾸세요.`,
		noKindsNoTemplate: '설정 → 일일 노트에서 템플릿을 지정하세요. 템플릿의 최상위 제목(# …)이 일정을 추가할 분류가 됩니다.',
		noKindsTemplateMissing: (path) => `일일 노트 템플릿 "${path}" 파일을 찾을 수 없습니다. 설정 → 일일 노트에서 고치세요.`,
		noKindsNoHeading: '아직 분류가 없습니다. 일일 노트 템플릿에 "# 업무"처럼 최상위 제목을 추가하세요.',
		noKindsVariable: '아직 분류가 없습니다. "# {{date}}"처럼 템플릿 변수로 된 제목은 분류로 치지 않습니다. 일일 노트 템플릿에 "# 업무"처럼 이름이 있는 최상위 제목을 추가하세요.',
		noKindsAllOff: '일일 노트 템플릿에 최상위 제목(# …)을 추가하거나, Sidebar Calendar 설정에서 분류를 켜세요.',
		strayNote: (path, day, format) =>
			`${path} 노트는 ${day} 일일 노트로 보이지만, 이름이 지금 Obsidian 언어의 날짜 형식 "${format}"에 맞지 않아 노트를 새로 만들지 않았습니다. 노트 이름을 바꾸거나, 설정 → 일일 노트에서 형식을 되돌리세요.`,
		movedNote: (path, day, folder) =>
			`${path} 노트는 템플릿의 제목이 들어 있어 ${day} 일일 노트로 보이지만, 일일 노트 폴더가 지정되지 않아 캘린더가 읽지 않으므로 노트를 하나 더 만들지 않았습니다. 일일 노트를 "${folder || '/'}" 폴더에 두고 있다면 설정 → 일일 노트에서 '새 파일 위치'를 그 폴더로 지정하세요.`,
		outsideNote: (path, day, folder) =>
			`${path} 노트는 템플릿의 제목이 들어 있어 ${day} 일일 노트로 보이지만, 일일 노트 폴더 "${folder}" 밖에 있어 캘린더가 읽지 않으므로 노트를 하나 더 만들지 않았습니다. 이 노트를 "${folder}" 폴더로 옮기세요.`,
		folderMissing: (folder, elsewhere) =>
			`일일 노트 폴더로 지정된 "${folder}" 폴더가 없어 노트를 만들지 않았습니다.${elsewhere === null ? '' : ` 일일 노트 이름의 노트는 "${elsewhere || '/'}" 폴더에 있습니다.`} 설정 → 일일 노트에서 폴더를 고치거나 "${folder}" 폴더를 만드세요.`,
		createFailed: (path, error) => `${path} 파일을 만들지 못했습니다: ${error}`,
		createFolderFailed: (path, error) => `${path} 폴더를 만들지 못했습니다: ${error}`,
		folderIsFile: (path) => `${path} 폴더를 만들지 못했습니다: 같은 이름의 파일이 있습니다`,
		templateNotFound: (path, day) =>
			`일일 노트 템플릿 "${path}" 파일을 찾을 수 없어 ${day} 일일 노트를 만들지 않았습니다. 설정 → 일일 노트에서 템플릿을 고치세요.`,
		templateUnreadable: (path, error, day) =>
			`일일 노트 템플릿 "${path}" 파일을 읽지 못해(${error}) ${day} 일일 노트를 만들지 않았습니다. 설정 → 일일 노트에서 템플릿을 고치세요.`,
		templateNotEditable: (path, mark, day) =>
			`일일 노트 템플릿 "${path}"에 닫히지 않은 ${mark === '---' ? '프런트매터' : '코드 블록'}(${mark}) 부분이 있어, 일정을 넣을 수 없으므로 ${day} 일일 노트를 만들지 않았습니다. 템플릿에서 닫은 뒤 다시 시도하세요.`,
		settingsDamaged: (copy) =>
			`Sidebar Calendar 설정 파일이 손상되어 읽을 수 없어 기본 설정으로 시작했습니다. 분류 색상을 비롯한 설정을 다시 지정해야 합니다. 손상된 파일의 사본은 ${copy}에 있습니다.`,
		settingsDamagedLater: (copy) =>
			`Sidebar Calendar 설정 파일이 동기화나 다른 앱 때문에 손상되어, 지금 쓰는 설정으로 다시 저장했습니다. 손상된 파일의 사본은 ${copy}에 있습니다.`,
		settingsNotKept: (path, reason) =>
			`Sidebar Calendar 설정 파일(${path})을 읽을 수 없고 사본도 만들지 못했습니다(${reason}). 파일을 덮어쓰지 않도록, 파일을 고치거나 지울 때까지 설정 변경은 저장되지 않습니다.`,
		noteNotFound: (path) => `${path} 파일을 찾을 수 없습니다`,
		noteChanged: (path) => `캘린더에 표시된 뒤 ${path} 노트가 바뀌었습니다. 다시 시도하세요.`,
		noteBusy: (path) => `${path} 노트를 아직 저장하는 중입니다. 다시 시도하세요`,
		unclosedCodeBlock: (path) => `${path}에 닫히지 않은 코드 블록(\`\`\`)이 있습니다. 닫은 뒤 다시 시도하세요`,
		unclosedFrontmatter: (path) => `${path}에 닫히지 않은 프런트매터(---)가 있습니다. 닫은 뒤 다시 시도하세요`,
	},
};

/** Text in some language, picked when it is shown: a notice says it in the language set then. */
export type Say = (m: MessageStrings) => string;

/**
 * An error whose message is said in the language of whoever shows it. `message` is the English,
 * for the console and for code that does not translate.
 */
export class LocalizedError extends Error {
	constructor(readonly say: Say) {
		super(say(MESSAGE_STRINGS.en));
	}
}

/** `err`'s message in `m`'s language when it has one, else as it came (an error from Obsidian or the OS). */
export function errorText(err: unknown, m: MessageStrings = MESSAGE_STRINGS.en): string {
	if (err instanceof LocalizedError) return err.say(m);
	return err instanceof Error ? err.message : String(err);
}

/**
 * The locale dates are written in next to text in `language`: Obsidian's own when it is a form of
 * that language (keeping `en-GB` day-month order), else the language itself, so a Korean list
 * never shows English weekdays or the other way round.
 */
export function dateLocale(language: SettingsLanguage, appLocale: string): string {
	return appLocale.toLowerCase().split(/[-_]/)[0] === language ? appLocale : language;
}

/** The settings language to start with: Obsidian's own when the plugin has it, else English. */
export function defaultSettingsLanguage(appLocale: string): SettingsLanguage {
	const language = appLocale.toLowerCase().split(/[-_]/)[0];
	return isSettingsLanguage(language) ? language : 'en';
}
