import type { Weekday } from './date/dayKey';
import { namesDay } from './data/dailyNotePath';
import { sameSubheading, TemplateSubheading } from './data/parseSchedule';
import { isListSort, ListSort } from './data/sortEntries';
import { isSettingsLanguage, SettingsLanguage, SettingsStrings } from './i18n';
import { KindColor, NamedColor, NEW_KIND_COLORS, parseKindColor } from './kindColor';

/** How the grid draws an entry: a filled bar with its title, or a thin line. */
export const BAR_STYLES = ['title', 'line'] as const;
export type BarStyle = (typeof BAR_STYLES)[number];

export function isBarStyle(value: unknown): value is BarStyle {
	return BAR_STYLES.some((style) => style === value);
}

/**
 * How many weeks the calendar shows: the month's own rows (one row when the pane is too short for
 * them and the list), or that many weeks from the selected day's, whatever the pane's height.
 */
export type WeeksShown = 'month' | number;

export const MAX_WEEKS = 6;

/** 'month' or a whole number of weeks from 1 to `MAX_WEEKS`; anything else gives the whole month. */
export function sanitizeWeeks(raw: unknown): WeeksShown {
	const weeks = typeof raw === 'string' && raw !== 'month' ? Number(raw) : raw;
	return typeof weeks === 'number' && Number.isInteger(weeks) && weeks >= 1 && weeks <= MAX_WEEKS ? weeks : 'month';
}

/** An H1 of the daily note template, used as a kind of schedule entry. */
export interface Kind {
	/** The H1 text, trimmed. Unique within the settings. */
	name: string;
	/** Whether entries under this H1 are read and offered when adding. */
	enabled: boolean;
	color: KindColor;
}

export interface SidebarCalendarSettings {
	/** Language of the settings tab. The calendar itself is English only. */
	settingsLanguage: SettingsLanguage;
	weekStart: Weekday;
	maxLanes: number;
	barStyle: BarStyle;
	/** Weeks the calendar shows on a desktop or a tablet. */
	weeksShown: WeeksShown;
	/** Weeks the calendar shows on a phone, set apart because a phone's pane is so much shorter. */
	phoneWeeksShown: WeeksShown;
	/** Show done tasks on the grid and in the day list. Chosen from the day list's sort menu. */
	showDone: boolean;
	/** Every H1 seen in the template, in template order; ones no longer there come last. */
	kinds: Kind[];
	/** Name of the kind chosen last when adding an entry. */
	lastKind: string;
	/** Order of the selected day's list. */
	listSort: ListSort;
	/** Sub-heading inside a kind whose items are listed for their day but not drawn on the grid. */
	hiddenSubheading: string;
	/** How many `#`s that sub-heading gets when adding a to-do writes it, 2 to 6. */
	subheadingLevel: number;
	/** Read list items without a task box outside the hidden sub-heading as entries too. */
	plainItems: boolean;
	/** On today, list the open to-dos of earlier days. */
	showOverdue: boolean;
	/**
	 * The template's H1s when it was last read. While the template cannot be found (moved, renamed,
	 * not synced yet) these stand in for it, so the calendar keeps showing entries.
	 */
	templateH1s: string[];
	/**
	 * The template's sub-headings when it was last read, standing in for them like `templateH1s`.
	 * A to-do sub-heading the template has is never removed from a note, and is written at its level.
	 */
	templateSubheadings: TemplateSubheading[];
	/**
	 * The last core Daily notes date format that named a day and recognized at least one note, or
	 * "" before one did (see `confirmFormat`).
	 */
	dailyNoteFormat: string;
	/**
	 * The confirmed format before `dailyNoteFormat`, or "". Notes still named in it are not read
	 * (as in the core plugin), but the calendar warns about them and never makes a second note for
	 * their dates.
	 */
	previousDailyNoteFormat: string;
}

export const DEFAULT_SETTINGS: SidebarCalendarSettings = {
	settingsLanguage: 'en',
	weekStart: 0,
	maxLanes: 3,
	barStyle: 'title',
	weeksShown: 'month',
	phoneWeeksShown: 'month',
	showDone: true,
	kinds: [],
	lastKind: '',
	listSort: 'start',
	hiddenSubheading: 'To do',
	subheadingLevel: 6,
	plainItems: false,
	showOverdue: true,
	templateH1s: [],
	templateSubheadings: [],
	dailyNoteFormat: '',
	previousDailyNoteFormat: '',
};

/** The first day of the week for a first run, from the locale's (0 is Sunday, 6 Saturday): Monday, or else Sunday, the two there are to choose from. */
export function defaultWeekStart(firstDay: number): Weekday {
	return firstDay === 1 ? 1 : 0;
}

export const MIN_LANES = 1;
export const MAX_LANES = 6;

/**
 * Turns whatever was saved in data.json (possibly hand-edited or from an older version) into
 * valid settings. Unknown fields are dropped and malformed values fall back to the defaults.
 * Always returns fresh objects, so editing the result never mutates DEFAULT_SETTINGS.
 */
export function sanitizeSettings(raw: unknown): SidebarCalendarSettings {
	const data = isRecord(raw) ? raw : {};
	const d = DEFAULT_SETTINGS;

	const lanes = typeof data.maxLanes === 'number' && Number.isFinite(data.maxLanes)
		? Math.min(MAX_LANES, Math.max(MIN_LANES, Math.round(data.maxLanes)))
		: d.maxLanes;

	const kinds: Kind[] = [];
	for (const k of Array.isArray(data.kinds) ? data.kinds : []) {
		const name = isRecord(k) && typeof k.name === 'string' ? kindName(k.name) : '';
		if (!isRecord(k) || name === '' || kinds.some((kind) => kind.name === name)) continue;
		kinds.push({
			name,
			enabled: typeof k.enabled === 'boolean' ? k.enabled : true,
			color: parseKindColor(k.color),
		});
	}

	return {
		settingsLanguage: isSettingsLanguage(data.settingsLanguage) ? data.settingsLanguage : d.settingsLanguage,
		weekStart: data.weekStart === 1 || data.weekStart === '1' ? 1 : 0,
		maxLanes: lanes,
		barStyle: isBarStyle(data.barStyle) ? data.barStyle : d.barStyle,
		weeksShown: sanitizeWeeks(data.weeksShown),
		phoneWeeksShown: sanitizeWeeks(data.phoneWeeksShown),
		showDone: typeof data.showDone === 'boolean' ? data.showDone : d.showDone,
		kinds,
		lastKind: typeof data.lastKind === 'string' ? data.lastKind : d.lastKind,
		listSort: isListSort(data.listSort) ? data.listSort : d.listSort,
		hiddenSubheading: sanitizeSubheading(data.hiddenSubheading),
		subheadingLevel: sanitizeSubheadingLevel(data.subheadingLevel),
		plainItems: typeof data.plainItems === 'boolean' ? data.plainItems : d.plainItems,
		showOverdue: typeof data.showOverdue === 'boolean' ? data.showOverdue : d.showOverdue,
		// Settings from before `templateH1s` existed hold the kinds in template order, so they stand in
		// for it; otherwise a template missing at the first start after the update would leave none.
		templateH1s: Array.isArray(data.templateH1s)
			? [...new Set(data.templateH1s.filter((h): h is string => typeof h === 'string' && h.trim() !== '').map(kindName))]
			: kinds.map((k) => k.name),
		templateSubheadings: sanitizeTemplateSubheadings(data.templateSubheadings),
		// Earlier versions recorded every format they saw, including ones caught while the user typed.
		dailyNoteFormat: dayFormat(data.dailyNoteFormat),
		previousDailyNoteFormat: dayFormat(data.previousDailyNoteFormat),
	};
}

/**
 * The settings when data.json changed underneath the running plugin, as a sync from another device
 * does: what the file has now (`theirs`), except for what was changed here (`mine`) since the file
 * was last read or written (`base`) and is still to be saved. Kinds are matched by name and merged
 * field by field, in this device's order; the kinds of `mine` keep their object identity, which the
 * open settings tab's rows hold on to.
 */
export function mergeSettings(base: SidebarCalendarSettings, mine: SidebarCalendarSettings, theirs: SidebarCalendarSettings): SidebarCalendarSettings {
	const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
	const merged = { ...theirs };
	const keep = <K extends keyof SidebarCalendarSettings>(key: K) => {
		if (!same(mine[key], base[key])) merged[key] = mine[key];
	};
	for (const key of Object.keys(DEFAULT_SETTINGS) as (keyof SidebarCalendarSettings)[]) keep(key);

	const named = (kinds: readonly Kind[], name: string) => kinds.find((k) => k.name === name);
	const kinds: Kind[] = [];
	for (const kind of mine.kinds) {
		const was = named(base.kinds, kind.name);
		const now = named(theirs.kinds, kind.name);
		// Deleted on the other device; one that is only here is new here.
		if (!now && was) continue;
		if (now) {
			if (!was || kind.enabled === was.enabled) kind.enabled = now.enabled;
			if (!was || same(kind.color, was.color)) kind.color = now.color;
		}
		kinds.push(kind);
	}
	// Those not here are new on the other device, unless they were deleted here.
	for (const kind of theirs.kinds) {
		if (!named(mine.kinds, kind.name) && !named(base.kinds, kind.name)) kinds.push(kind);
	}
	merged.kinds = kinds;
	return merged;
}

/** Whether what data.json holds can be settings at all: valid JSON may still be a list or a word. */
export function isSettingsData(data: unknown): boolean {
	return isRecord(data);
}

/**
 * The stored kinds matched to the template's H1s: one per H1 in template order (a new H1 gets
 * enabled with the next unused color of `NEW_KIND_COLORS`), then the stored kinds the template no longer has,
 * kept so their settings survive a template edit. Existing kinds keep their object identity.
 */
export function reconcileKinds(stored: readonly Kind[], templateH1s: readonly string[]): Kind[] {
	const known = [...stored];
	const result: Kind[] = [];
	for (const name of templateH1s) {
		let kind = known.find((k) => k.name === name);
		if (!kind) {
			kind = { name, enabled: true, color: nextColor(known) };
			known.push(kind);
		}
		if (!result.includes(kind)) result.push(kind);
	}
	return [...result, ...stored.filter((k) => !templateH1s.includes(k.name))];
}

/** The enabled kinds that the template has, in template order. These are what gets read and offered. */
export function activeKinds(kinds: readonly Kind[], templateH1s: readonly string[]): Kind[] {
	return templateH1s.flatMap((name) => kinds.filter((k) => k.name === name && k.enabled).slice(0, 1));
}

/**
 * The template as kinds are read from it. While the template cannot be found, the H1s and
 * sub-headings it had when last read stand in for its own, so the calendar keeps showing entries,
 * the settings tab does not take every kind for a deleted one, and notes keep the template's
 * sub-headings. A template that is off or unset has none.
 */
export function kindsTemplate<T extends { status: string; h1s: readonly string[]; subheadings?: readonly TemplateSubheading[] }>(
	template: T,
	lastH1s: readonly string[],
	lastSubheadings: readonly TemplateSubheading[] = [],
): T {
	return template.status === 'missing' ? { ...template, h1s: [...lastH1s], subheadings: [...lastSubheadings] } : template;
}

/**
 * A heading as a kind name: trimmed and composed (NFC), so a name a Mac wrote decomposed is the
 * same kind as the one typed elsewhere.
 */
export function kindName(heading: string): string {
	return heading.trim().normalize('NFC');
}

/** A heading level from 2 to 6; anything else gives the default. */
export function sanitizeSubheadingLevel(raw: unknown): number {
	const level = typeof raw === 'string' ? Number(raw) : raw;
	return typeof level === 'number' && Number.isInteger(level) && level >= 2 && level <= 6 ? level : DEFAULT_SETTINGS.subheadingLevel;
}

/** A sub-heading name as typed, without surrounding spaces or leading `#`s; empty gives the default. */
export function sanitizeSubheading(raw: unknown): string {
	const name = typeof raw === 'string' ? raw.trim().replace(/^#+/, '').trim() : '';
	return name === '' ? DEFAULT_SETTINGS.hiddenSubheading : name;
}

/**
 * A rename of the to-do sub-heading made in the settings tab: its name when the tab opened, and how
 * many sub-headings in the daily notes still have that name.
 */
export interface SubheadingRename {
	from: string;
	count: number;
}

/**
 * The warning that sub-headings in the daily notes still have the to-do sub-heading's old name,
 * now that it is `name`, in the language of `t`; null when there is nothing to warn about. Made
 * when shown, so it is in the language set then.
 */
export function renameWarning(t: Pick<SettingsStrings, 'subheadingRenamed'>, rename: SubheadingRename | null, name: string): string | null {
	return rename && rename.count > 0 && !sameSubheading(rename.from, name) ? t.subheadingRenamed(rename.count, rename.from, name) : null;
}

function sanitizeTemplateSubheadings(raw: unknown): TemplateSubheading[] {
	if (!Array.isArray(raw)) return [];
	return raw.flatMap((s): TemplateSubheading[] =>
		isRecord(s) && typeof s.kind === 'string' && typeof s.text === 'string' && typeof s.level === 'number'
			&& Number.isInteger(s.level) && s.level >= 2 && s.level <= 6
			? [{ kind: kindName(s.kind), level: s.level, text: s.text.trim() }]
			: [],
	);
}

function nextColor(taken: readonly Kind[]): NamedColor {
	const used = new Set<KindColor>(taken.map((k) => k.color));
	return NEW_KIND_COLORS.find((c) => !used.has(c)) ?? NEW_KIND_COLORS[taken.length % NEW_KIND_COLORS.length] ?? 'blue';
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function dayFormat(value: unknown): string {
	return typeof value === 'string' && namesDay(value) ? value : '';
}

/** The formats daily notes were named in, as stored in the settings. */
export type FormatHistory = Pick<SidebarCalendarSettings, 'dailyNoteFormat' | 'previousDailyNoteFormat'>;

/**
 * Records `format` as the confirmed daily note format once it names a day and recognizes
 * `recognized` > 0 notes; the confirmed one before it becomes the previous format. The core
 * settings box saves the format on every keystroke, so the states on the way to a new format
 * (`Y`, `YYYY`, `YYYY-MM`) reach the calendar too: they never name a day or recognize no notes, so
 * they never displace the real previous format. Returns whether `history` changed.
 */
export function confirmFormat(history: FormatHistory, format: string, recognized: number): boolean {
	if (recognized === 0 || !namesDay(format) || format === history.dailyNoteFormat) return false;
	if (history.dailyNoteFormat !== '') history.previousDailyNoteFormat = history.dailyNoteFormat;
	history.dailyNoteFormat = format;
	return true;
}

/**
 * The format notes were named in before `format`: the confirmed one while `format` has no notes
 * yet, else the one confirmed before it.
 */
export function previousFormat(history: FormatHistory, format: string): string {
	return format === history.dailyNoteFormat ? history.previousDailyNoteFormat : history.dailyNoteFormat;
}
