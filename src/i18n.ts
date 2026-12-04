import type { DailyNotesIssue, TemplateHeadings } from './data/DailyNotes';
import type { NamedColor } from './kindColor';

/** Languages the settings tab can be shown in. The rest of the plugin is English only. */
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
	languageDesc: 'For this settings tab and the list under the calendar.',
	dailyNotesHeading: 'Daily notes',
	template: 'Daily note template',
	templateOk: (headings: number): Around => ({
		before: 'Using ',
		after: ` (${headings} top-level ${headings === 1 ? 'heading' : 'headings'}).`,
	}),
	templateMissing: {
		before: 'Template ',
		after: ' not found. Categories and colors are kept; set the template again in the Daily notes settings.',
	},
	templateNone: 'No template is set. Choose one in the Daily notes settings.',
	templateOff: 'The core Daily notes plugin is off. Turn it on to use your daily notes.',
	openTemplate: 'Open template',
	openDailyNotesSettings: 'Daily notes settings',
	openCorePlugins: 'Core plugins',
	kinds: 'Categories',
	kindsDesc: 'Each top-level heading (#) in the template is a category, such as Work or Personal. Switch one off to ignore it; click the dot to change its color.',
	noKinds: 'The template has no top-level headings yet. Add one, such as # Work.',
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
	barStyle: 'Bar style',
	barStyleDesc: 'How entries are drawn on the calendar.',
	barStyleTitle: 'Bar with title',
	barStyleLine: 'Thin line',
	maxLanes: 'Bar rows per week',
	maxLanesDesc: 'Entries that do not fit show as +N under the day.',
	showOneDay: 'Show one-day entries',
	showOneDayDesc: 'Turn off to draw only entries that span several days. The list below still shows them all.',
	dailyNotes: 'Mark days with a daily note',
	dailyNotesDesc: 'A dot marks a day with a note, a ring one with unchecked tasks. Click the day to open its note.',
	todos: 'Entries and to-dos',
	showOverdue: 'Show overdue to-dos',
	showOverdueDesc: 'When today is selected, also list unfinished to-dos from earlier days.',
	hiddenSubheading: 'To-do sub-heading',
	hiddenSubheadingDesc: 'Tasks under a sub-heading with this name are to-dos: listed for their day, not drawn on the calendar.',
	subheadingLevel: 'To-do sub-heading level',
	subheadingLevelDesc: 'Used when adding a to-do has to create the sub-heading.',
	plainItems: 'Show items without a checkbox',
	plainItemsDesc: 'Also show plain list items (- …) as entries, not only tasks (- [ ]).',
};

export type SettingsStrings = typeof en;

const ko: SettingsStrings = {
	language: '언어 (Language)',
	languageDesc: '이 설정 화면과 캘린더 아래 목록에 쓰는 언어입니다.',
	dailyNotesHeading: '일일 노트',
	template: '일일 노트 템플릿',
	templateOk: (headings) => ({
		before: '현재 템플릿: ',
		after: ` (최상위 제목 ${headings}개)`,
	}),
	templateMissing: {
		before: '템플릿 ',
		after: '을(를) 찾을 수 없습니다. 분류는 그대로 남아 있으니 일일 노트 설정에서 템플릿을 다시 지정하세요.',
	},
	templateNone: '템플릿이 지정되지 않았습니다. 일일 노트 설정에서 템플릿을 고르세요.',
	templateOff: "코어 플러그인 '일일 노트'가 꺼져 있습니다. 켜야 일일 노트를 쓸 수 있습니다.",
	openTemplate: '템플릿 열기',
	openDailyNotesSettings: '일일 노트 설정',
	openCorePlugins: '코어 플러그인',
	kinds: '일정 분류',
	kindsDesc: '템플릿의 최상위 제목(#) 하나가 일정 분류 하나입니다(예: 업무, 개인). 끄면 그 분류는 쓰지 않고, 색 점을 누르면 색을 바꿀 수 있습니다.',
	noKinds: '템플릿에 아직 최상위 제목이 없습니다. # 업무처럼 하나 추가하세요.',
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
	barStyle: '막대 모양',
	barStyleDesc: '캘린더에 일정을 그리는 방식입니다.',
	barStyleTitle: '제목이 있는 막대',
	barStyleLine: '얇은 선',
	maxLanes: '한 주에 표시할 막대 줄 수',
	maxLanesDesc: '다 들어가지 않는 일정은 날짜 아래에 +N으로 표시됩니다.',
	showOneDay: '하루짜리 일정 표시',
	showOneDayDesc: '끄면 여러 날에 걸친 일정만 막대로 그립니다. 아래 목록에는 모두 나옵니다.',
	dailyNotes: '일일 노트가 있는 날 표시',
	dailyNotesDesc: '노트가 있는 날에는 점을, 끝내지 않은 할 일이 있으면 빈 원을 표시합니다. 날짜를 누르면 노트가 열립니다.',
	todos: '일정과 할 일',
	showOverdue: '지난 할 일 표시',
	showOverdueDesc: '오늘을 선택하면 이전 날짜에 끝내지 못한 할 일도 함께 보여줍니다.',
	hiddenSubheading: '할 일 소제목',
	hiddenSubheadingDesc: '이 이름의 소제목 아래 적은 체크박스 항목은 할 일이 되어, 막대 없이 그날 목록에만 나옵니다.',
	subheadingLevel: '할 일 소제목 수준',
	subheadingLevelDesc: '할 일을 추가하면서 소제목을 새로 만들 때 쓰는 수준입니다.',
	plainItems: '체크박스 없는 항목도 표시',
	plainItemsDesc: '체크박스(- [ ]) 없는 일반 목록 항목도 일정으로 표시합니다.',
};

export const SETTINGS_STRINGS: Record<SettingsLanguage, SettingsStrings> = { en, ko };

/** Warnings about the core Daily notes settings, shown on the calendar and in the settings tab. */
export interface WarningStrings {
	heading: string;
	folderMissing: (folder: string) => string;
	folderCaseVariant: (folder: string, actual: string) => string;
	notesElsewhere: (folder: string) => string;
	templateMissing: (path: string) => string;
	templateNone: string;
	localeFormat: (format: string) => string;
	unrecognizedNotes: (count: number, folder: string, format: string, example: string) => string;
	coreOff: string;
}

/** A folder as the warnings show it; "" is the vault root. */
const shown = (folder: string) => `"${folder || '/'}"`;

export const WARNING_STRINGS: Record<SettingsLanguage, WarningStrings> = {
	en: {
		heading: 'Daily notes settings',
		folderMissing: (folder) =>
			`The daily notes folder ${shown(folder)} does not exist, so no notes are shown. Fix it in Settings → Daily notes.`,
		folderCaseVariant: (folder, actual) =>
			`The daily notes folder is set to ${shown(folder)}, but the vault has ${shown(actual)}. Until you fix the case in Settings → Daily notes, entries you add go into ${shown(actual)}.`,
		notesElsewhere: (folder) => `Notes that look like daily notes are in ${shown(folder)}.`,
		templateMissing: (path) =>
			`The template "${path}" was not found. The calendar keeps its last headings; fix it in Settings → Daily notes.`,
		templateNone: en.templateNone,
		localeFormat: (format) =>
			`The date format "${format}" uses month or weekday names, so notes named in another language are not shown. Use numbers only if you switch Obsidian's language.`,
		unrecognizedNotes: (count, folder, format, example) =>
			`${count === 1 ? '1 note' : `${count} notes`} in ${shown(folder)} (such as "${example}") ${count === 1 ? 'does' : 'do'} not match the date format "${format}", so ${count === 1 ? 'it is' : 'they are'} not shown and no entries are added to ${count === 1 ? 'its day' : 'their days'}. Set the format back in Settings → Daily notes, or rename the notes.`,
		coreOff: 'The core Daily notes plugin is turned off, so nothing can be shown. Turn it on in Settings → Core plugins.',
	},
	ko: {
		heading: '일일 노트 설정',
		folderMissing: (folder) =>
			`일일 노트 폴더 ${shown(folder)}이(가) 없어 노트를 표시하지 못합니다. 설정 → 일일 노트에서 폴더를 고치세요.`,
		folderCaseVariant: (folder, actual) =>
			`일일 노트 폴더가 ${shown(folder)}(으)로 지정되어 있지만 보관소에는 ${shown(actual)}이(가) 있습니다. 설정 → 일일 노트에서 대소문자를 고치기 전까지 새 일정은 ${shown(actual)}에 기록됩니다.`,
		notesElsewhere: (folder) => `일일 노트로 보이는 노트는 ${shown(folder)}에 있습니다.`,
		templateMissing: (path) =>
			`템플릿 "${path}"을(를) 찾을 수 없습니다. 마지막으로 읽은 제목을 그대로 씁니다. 설정 → 일일 노트에서 고치세요.`,
		templateNone: ko.templateNone,
		localeFormat: (format) =>
			`날짜 형식 "${format}"에 월이나 요일 이름이 들어 있어, 다른 언어로 만든 노트는 표시되지 않습니다. Obsidian 언어를 바꿔 가며 쓴다면 숫자로만 된 형식을 고르세요.`,
		unrecognizedNotes: (count, folder, format, example) =>
			`${shown(folder)}에 날짜 형식 "${format}"과(와) 맞지 않는 노트가 ${count}개 있습니다(예: "${example}"). 이 노트는 표시하지 않고, 그 날짜에는 일정도 추가하지 않습니다. 설정 → 일일 노트에서 형식을 되돌리거나 노트 이름을 바꾸세요.`,
		coreOff: "코어 플러그인 '일일 노트'가 꺼져 있어 아무것도 표시하지 못합니다. 설정 → 코어 플러그인에서 켜세요.",
	},
};

/** Words of the list under the calendar that follow the language setting. */
export interface DayListStrings {
	events: string;
	none: string;
	overdue: string;
	moveToToday: string;
}

export const DAY_LIST_STRINGS: Record<SettingsLanguage, DayListStrings> = {
	en: { events: 'Events', none: 'None', overdue: 'Overdue', moveToToday: 'Move to today' },
	ko: { events: '일정', none: '없음', overdue: '지난 할 일', moveToToday: '오늘로 옮기기' },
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
		} else if (show.localeFormat) {
			warnings.push(t.localeFormat(issue.format));
		}
	}
	if (show.template && template.status === 'missing') warnings.push(t.templateMissing(template.path));
	// Every add fails until a template is set, and a new vault starts this way.
	if (show.template && template.status === 'no-template') warnings.push(t.templateNone);
	return warnings;
}

/** The header buttons' labels for one way of stepping through the calendar. */
export interface NavStrings {
	previous: string;
	current: string;
	next: string;
}

/**
 * Words of the calendar itself, its menus and its dialogs. English only for now: another
 * language adds an entry of the same shape.
 */
export const CALENDAR_STRINGS = {
	en: {
		month: { previous: 'Previous month', current: 'Current month', next: 'Next month' } satisfies NavStrings,
		week: { previous: 'Previous week', current: 'This week', next: 'Next week' } satisfies NavStrings,
		add: 'Add',
	},
};

/** The settings language to start with: Obsidian's own when the plugin has it, else English. */
export function defaultSettingsLanguage(appLocale: string): SettingsLanguage {
	const language = appLocale.toLowerCase().split(/[-_]/)[0];
	return isSettingsLanguage(language) ? language : 'en';
}
