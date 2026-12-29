import { App, moment, normalizePath, TAbstractFile, TFile, TFolder } from 'obsidian';
import { DayKey, parseDayKey } from '../date/dayKey';
import { errorText, LocalizedError } from '../i18n';
import { basenameDate, dailyNoteDate, dailyNoteName, dailyNotePath, fillDailyTemplate, isLocaleDependent, namesDay, normalizeVaultPath } from './dailyNotePath';
import { editBlocker, hasVariableH1, TemplateSubheading, templateH1s, templateSubheadings } from './parseSchedule';

/**
 * What the core Daily notes template offers as kinds, and the sub-headings under them. Without
 * `subheadings`, the template has none.
 */
export type TemplateHeadings =
	| { status: 'off' | 'no-template'; h1s: readonly string[]; subheadings?: readonly TemplateSubheading[] }
	/** `variableH1`: some top-level heading is made of a template variable, such as `# {{date}}`, and so gives no category. */
	| { status: 'missing' | 'ok'; path: string; h1s: readonly string[]; subheadings?: readonly TemplateSubheading[]; variableH1?: boolean };

/** A mismatch between the core Daily notes settings and the vault, worth a warning. */
export type DailyNotesIssue =
	/** The configured folder does not exist. `caseVariant` is a folder whose name differs only in case. */
	| { kind: 'folder-missing'; folder: string; caseVariant: string | null; elsewhere: string | null }
	/** The format writes month or weekday names, which only parse in the app language they were written in. */
	| { kind: 'locale-format'; format: string }
	/**
	 * Notes in the folder are named like dates, but not in the format as the app language writes it
	 * now (the format or the language changed), so they are not read. `example` is one of them.
	 */
	| { kind: 'unrecognized-notes'; folder: string; format: string; count: number; example: string }
	/**
	 * The folder option is empty, so only notes at the root (or the location for new notes) are
	 * daily notes, but `folders` hold notes that look like daily notes (see `lookalikeDate`): most
	 * likely moved there. They are not read, as the core plugin does not read them, but their days
	 * get no second note. Most notes first.
	 */
	| { kind: 'moved-notes'; folders: string[]; count: number }
	/**
	 * A folder is set, but `places` (the vault root or the location for new notes, where daily notes
	 * went while the option was empty) hold notes that look like daily notes: left behind when it
	 * was set. Not read, as in the core plugin, but their days get no second note in `folder`.
	 */
	| { kind: 'notes-outside'; folder: string; places: string[]; count: number };

interface DailyNoteOptions {
	/**
	 * Where daily notes go, normalized; "" is the vault root. With the core option empty this is
	 * where the core plugin puts them: Obsidian's location for new notes (see `newNoteFolder`).
	 */
	folder: string;
	/**
	 * Where daily notes are read from. A dedicated folder is the folder itself. With the core option
	 * empty, the core plugin lists daily notes from the vault root (`getFolder()` is the root there)
	 * but creates and finds them in the location for new notes, so both count.
	 */
	readFolders: readonly string[];
	/**
	 * With a folder set, where daily notes went while the option was empty and stay when it is set:
	 * the vault root and the location for new notes, when outside the folder. Only notes where the
	 * core plugin put them there count (see `leftBehindDate`).
	 */
	formerFolders: readonly string[];
	/**
	 * Whether the folder is the core option itself. A dedicated folder counts notes filed into its
	 * sub-folders too; the root and the shared location for new notes count only the path the
	 * format gives, as the core plugin parses it.
	 */
	dedicated: boolean;
	format: string;
	template: string;
}

const DEFAULT_FORMAT = 'YYYY-MM-DD';

/** The internal shape of the core Daily notes plugin we read options from (not public API). */
interface InternalPlugins {
	getPluginById?(id: string): { enabled?: boolean; instance?: { options?: Partial<Record<keyof DailyNoteOptions, unknown>> } } | null;
}

/** Every daily note by date, built for one state of the options and the vault. */
interface NoteIndex {
	signature: string;
	byDay: Map<DayKey, TFile[]>;
	/** Notes in the folder that are not read but name a date in another format or language, by that date. */
	strays: Map<DayKey, TFile[]>;
	/** Notes in the folder that are not daily notes but whose name has letters and digits, for `otherLocaleNote`. */
	worded: TFile[];
	/** The kinds a note must have an H1 of to look like a daily note, composed (NFC); see `looksDaily`. */
	kinds: ReadonlySet<string>;
	/**
	 * Notes the calendar does not read that look like daily notes (see `lookalikeDate`), by the
	 * date they are named for, each with the folder the warnings name for it.
	 */
	lookalikes: Map<DayKey, { file: TFile; folder: string }[]>;
	/** Notes named like those whose headings were not known yet, by date; see `looksDaily`. */
	unsure: Map<DayKey, TFile[]>;
	/** Whether each note named like those looked like a daily note, by path; null while unknown. */
	looks: Map<string, boolean | null>;
	issues: DailyNotesIssue[];
}

/** What a note's path says, worked out once per path and options (see `NoteIndex`). */
interface Verdict {
	day: DayKey | null;
	/** See `strayDate`; only worked out for a note that is not a daily note. */
	stray: DayKey | null | undefined;
	/** See `lookalikeDate`; only worked out for a note that is not a daily note. */
	lookalike: DayKey | null;
}

/**
 * Numeric formats daily notes are commonly named with. A note in the folder named in one of them is
 * likely a daily note the current format no longer matches.
 */
const COMMON_FORMATS = ['YYYY-MM-DD', 'YYYY.MM.DD', 'YYYY_MM_DD', 'YYYYMMDD', 'YYYY MM DD', 'DD-MM-YYYY', 'MM-DD-YYYY', 'DD.MM.YYYY', 'MM.DD.YYYY'];

/**
 * Finds and creates daily notes using the core Daily notes plugin's folder, format and template.
 * A daily note is recognized the way `obsidian-daily-notes-interface` recognizes one (see
 * `dailyNoteDate`), so this plugin agrees with Calendar and Periodic Notes on which notes count.
 */
export class DailyNotes {
	private index: NoteIndex | null = null;
	/**
	 * Verdicts by path for `verdictsFor` (the index signature). A vault event drops the index but not
	 * these, so the rebuild after one parses only the paths that are new; a large vault with a
	 * locale format would otherwise stall every render after any file appears.
	 */
	private verdicts = new Map<string, Verdict>();
	private verdictsFor = '';
	/** `basenameDate` by path, for finding where daily notes went when the folder is missing. */
	private basenameDays = new Map<string, DayKey | null>();
	/**
	 * The H1s of notes `looksDaily` read itself because the metadata cache had not indexed them
	 * yet, by path; see `readHeadings`.
	 */
	private readH1s = new Map<string, string[]>();
	/** Paths `readHeadings` is reading. */
	private reading = new Set<string>();
	/** Notes being created, by path, so two adds to a missing note create it once. */
	private creating = new Map<string, Promise<{ file: TFile; made: string | null }>>();
	/**
	 * Other languages a note in the folder was found named in (by `otherLocaleNote`). The index
	 * looks for notes named in these and in English only: trying every language moment knows (136 in
	 * Obsidian) for every note took about a second in a large vault.
	 */
	private strayLocales: string[] = [];

	/**
	 * `previousFormat` gives, for the current format, the date format notes were named in before it,
	 * or "" when none is known. `knownKinds` gives every H1 the template has or had, which a note
	 * the calendar does not read must have one of to look like a daily note (see `lookalikeDate`).
	 * `changed` is called when what was found changed without a vault event: a note's headings,
	 * read here because the metadata cache had not indexed it yet, came in.
	 */
	constructor(
		private app: App,
		private previousFormat: (format: string) => string = () => '',
		private knownKinds: () => readonly string[] = () => [],
		private changed: () => void = () => {},
	) {}

	/** Options of the core plugin, or null when it is turned off. */
	private options(): DailyNoteOptions | null {
		const internal = (this.app as unknown as { internalPlugins?: InternalPlugins }).internalPlugins;
		const plugin = internal?.getPluginById?.('daily-notes');
		if (!plugin?.enabled) return null;
		const options = plugin.instance?.options ?? {};
		const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
		const folder = normalizeVaultPath(text(options.folder));
		const newNotes = this.newNoteFolder();
		const shared = [...new Set(['', newNotes])];
		return {
			folder: folder || newNotes,
			readFolders: folder ? [folder] : shared,
			formerFolders: folder ? shared.filter((place) => place !== folder && !place.startsWith(`${folder}/`)) : [],
			dedicated: folder !== '',
			format: text(options.format) || DEFAULT_FORMAT,
			template: text(options.template),
		};
	}

	/**
	 * The folder Obsidian puts new notes in ("" for the root), where the core plugin creates daily
	 * notes when its folder option is empty: `getNewFileParent("")`, which is the "Default location
	 * for new notes" when that is a folder that exists, and the root otherwise.
	 */
	private newNoteFolder(): string {
		const parent = (this.app as { fileManager?: Partial<Pick<App['fileManager'], 'getNewFileParent'>> }).fileManager?.getNewFileParent?.('');
		return parent ? normalizeVaultPath(parent.path) : '';
	}

	/**
	 * Changes whenever the core plugin is turned on or off, its options change, or the app language
	 * does (which changes how locale words in the format parse). The core plugin has no event for
	 * these, so the caller compares this cheap string now and then.
	 */
	signature(): string {
		return JSON.stringify([this.options(), moment.locale()]);
	}

	/** Drops what was worked out from the vault; call it whenever files appear, disappear or move. */
	invalidate(): void {
		this.index = null;
	}

	isAvailable(): boolean {
		return this.options() !== null;
	}

	/** The folder set in the core options, "" when none is (or the root is), null when the core plugin is off. */
	folder(): string | null {
		const options = this.options();
		return options ? (options.dedicated ? options.folder : '') : null;
	}

	/** The configured date format, or null when the core plugin is off. */
	format(): string | null {
		return this.options()?.format ?? null;
	}

	/** The H1s and sub-headings of the daily note template, read from the file itself so edits count at once. */
	async templateHeadings(): Promise<TemplateHeadings> {
		const options = this.options();
		if (!options) return { status: 'off', h1s: [] };
		if (!options.template) return { status: 'no-template', h1s: [] };
		const file = this.templateFile(options.template);
		if (!file) return { status: 'missing', path: options.template, h1s: [] };
		try {
			const text = await this.app.vault.read(file);
			return { status: 'ok', path: file.path, h1s: templateH1s(text), subheadings: templateSubheadings(text), variableH1: hasVariableH1(text) };
		} catch {
			// A placeholder a sync service has not downloaded yet; treated like a missing file.
			return { status: 'missing', path: file.path, h1s: [] };
		}
	}

	/** The template file, found the way the core plugin finds it: a link path, `.md` optional. */
	private templateFile(template: string): TFile | null {
		if (!template) return null;
		const path = normalizePath(template);
		const linked = this.app.metadataCache.getFirstLinkpathDest(path, '');
		if (linked) return linked;
		const file = this.app.vault.getAbstractFileByPath(path.endsWith('.md') ? path : `${path}.md`);
		return file instanceof TFile ? file : null;
	}

	/** The configured template's path, or null when the core plugin is off or has none. */
	templatePath(): string | null {
		const options = this.options();
		return options ? (this.templateFile(options.template)?.path ?? null) : null;
	}

	private pathFor(day: DayKey, options: DailyNoteOptions): string {
		return normalizePath(dailyNotePath(options.folder, moment(day, 'YYYY-MM-DD').format(options.format)));
	}

	/** The date of a daily note, or null when `file` is not one (or the core plugin is off). */
	dayOf(file: TFile): DayKey | null {
		return file.extension === 'md' ? this.dayAt(file.path) : null;
	}

	/** The date of a daily note at the vault path of a markdown note, such as where one was before a rename. */
	dayAt(path: string): DayKey | null {
		const options = this.options();
		return options ? dayIn(options, path) : null;
	}

	/**
	 * The existing daily note for `day`, if any: the note at the path the format gives, else one
	 * filed elsewhere in the folder. A date with several notes uses the first by path.
	 */
	find(day: DayKey): TFile | null {
		const options = this.options();
		if (!options) return null;
		const exact = this.app.vault.getAbstractFileByPath(this.pathFor(day, options));
		if (exact instanceof TFile) return exact;
		return this.noteIndex(options).byDay.get(day)?.[0] ?? null;
	}

	/** What disagrees between the core Daily notes settings and the vault; empty when all is well. */
	issues(): readonly DailyNotesIssue[] {
		const options = this.options();
		return options ? this.noteIndex(options).issues : [];
	}

	/** Every daily note the current format recognizes; none when the core plugin is off. */
	all(): TFile[] {
		const options = this.options();
		return options ? [...this.noteIndex(options).byDay.values()].flat() : [];
	}

	/** How many daily notes the current format recognizes; 0 when the core plugin is off. */
	noteCount(): number {
		const options = this.options();
		if (!options) return 0;
		let count = 0;
		for (const notes of this.noteIndex(options).byDay.values()) count += notes.length;
		return count;
	}

	/**
	 * The previous date format, when it names a day. A format that does not (`YYYY-MM`, typed on
	 * the way to `YYYY-MM-DD`) would take monthly and yearly notes for daily notes of the 1st.
	 */
	private previous(options: DailyNoteOptions): string {
		const previous = this.previousFormat(options.format);
		return previous !== options.format && namesDay(previous) ? previous : '';
	}

	/**
	 * Built when first needed after a vault event or a change of the options or the kinds, from the
	 * verdicts already worked out for unchanged paths, so it parses only new paths.
	 */
	private noteIndex(options: DailyNoteOptions): NoteIndex {
		const previous = this.previous(options);
		const paths = `${this.signature()}\n${previous}\n${this.strayLocales.join()}`;
		const kinds = new Set(this.knownKinds().map((kind) => kind.trim().normalize('NFC')).filter((kind) => kind !== ''));
		const signature = `${paths}\n${[...kinds].join('\n')}`;
		if (this.index?.signature === signature) return this.index;
		if (this.verdictsFor !== paths) {
			this.verdicts = new Map();
			this.verdictsFor = paths;
			this.basenameDays = new Map();
		}
		const byDay = new Map<DayKey, TFile[]>();
		const strays = new Map<DayKey, TFile[]>();
		const worded: TFile[] = [];
		const unread: TFile[] = [];
		const named: { file: TFile; day: DayKey }[] = [];
		const verdicts = new Map<string, Verdict>();
		const files = this.app.vault
			.getMarkdownFiles()
			.filter((file) => options.readFolders.some((folder) => dailyNoteName(folder, file.path) !== null) || mayBeLeftBehind(file.path, options))
			.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
		for (const file of files) {
			let verdict = this.verdicts.get(file.path);
			if (!verdict) {
				const day = dayIn(options, file.path);
				verdict = {
					day,
					stray: day === null ? this.strayDate(file.path, options, previous) : undefined,
					lookalike: day === null ? lookalikeDate(file.path, options) : null,
				};
			}
			verdicts.set(file.path, verdict);
			if (verdict.day !== null) {
				byDay.set(verdict.day, [...(byDay.get(verdict.day) ?? []), file]);
				continue;
			}
			if (verdict.lookalike !== null) named.push({ file, day: verdict.lookalike });
			if (/\p{L}/u.test(file.basename) && /\d/.test(file.basename)) worded.push(file);
			if (verdict.stray === undefined) continue;
			unread.push(file);
			if (verdict.stray !== null) strays.set(verdict.stray, [...(strays.get(verdict.stray) ?? []), file]);
		}
		// Only the paths still there are kept, so deleted notes do not pile up.
		this.verdicts = verdicts;
		const issues = this.findIssues(options);
		const [example] = unread;
		if (example) {
			issues.push({ kind: 'unrecognized-notes', folder: options.folder, format: options.format, count: unread.length, example: example.path });
		}
		const looks = new Map<string, boolean | null>();
		const unsure = new Map<DayKey, TFile[]>();
		const found: { file: TFile; day: DayKey }[] = [];
		const readH1s = new Map<string, string[]>();
		for (const note of named) {
			const look = this.looksDaily(note.file, kinds);
			const read = this.readH1s.get(note.file.path);
			if (read && this.app.metadataCache.getFileCache(note.file) === null) readH1s.set(note.file.path, read);
			looks.set(note.file.path, look);
			if (look === null) unsure.set(note.day, [...(unsure.get(note.day) ?? []), note.file]);
			else if (look) found.push(note);
		}
		// Kept only while the metadata cache still lacks them.
		this.readH1s = readH1s;
		const { folders, of } = noteFolders(found.map(({ file }) => file.path));
		const lookalikes = new Map<DayKey, { file: TFile; folder: string }[]>();
		for (const { file, day } of found) lookalikes.set(day, [...(lookalikes.get(day) ?? []), { file, folder: of.get(file.path) ?? '' }]);
		if (found.length > 0) {
			issues.push(
				options.dedicated
					? { kind: 'notes-outside', folder: options.folder, places: folders, count: found.length }
					: { kind: 'moved-notes', folders, count: found.length },
			);
		}
		this.index = { signature, byDay, strays, worded, kinds, lookalikes, unsure, looks, issues };
		if (unsure.size > 0) void this.readHeadings([...unsure.values()].flat());
		return this.index;
	}

	/**
	 * Whether `file`, a note the calendar does not read, looks like a daily note: it has an H1 that
	 * is one of `kinds`, compared as kinds are. The headings come from the metadata cache; for a
	 * note it has not indexed yet (just synced, or Obsidian still starting), from `readHeadings`.
	 * Null until either knows them.
	 */
	private looksDaily(file: TFile, kinds: ReadonlySet<string>): boolean | null {
		if (kinds.size === 0) return false;
		const cache = this.app.metadataCache.getFileCache(file);
		const h1s = cache ? (cache.headings ?? []).filter((heading) => heading.level === 1).map((heading) => heading.heading) : this.readH1s.get(file.path);
		return h1s === undefined ? null : hasKind(h1s, kinds);
	}

	/**
	 * Reads the H1s of `files`, which the metadata cache has not indexed yet, then builds the index
	 * again and calls `changed`, so a warning about them shows without waiting for the cache. A
	 * note that cannot be read counts as having none.
	 */
	private async readHeadings(files: readonly TFile[]): Promise<void> {
		const todo = files.filter((file) => !this.reading.has(file.path));
		if (todo.length === 0) return;
		for (const file of todo) this.reading.add(file.path);
		await Promise.all(todo.map(async (file) => {
			this.readH1s.set(file.path, await this.h1sOf(file));
			this.reading.delete(file.path);
		}));
		this.invalidate();
		this.changed();
	}

	/** The H1s in `file`'s text; none when it cannot be read. */
	private async h1sOf(file: TFile): Promise<string[]> {
		try {
			return templateH1s(await this.app.vault.cachedRead(file));
		} catch {
			return [];
		}
	}

	/**
	 * After the metadata cache indexed `file` anew: whether that changed whether it looks like a
	 * daily note the calendar does not read (see `looksDaily`). The index is dropped when it did,
	 * so the caller only has to draw the calendar again.
	 */
	headingsChanged(file: TFile): boolean {
		const index = this.index;
		if (!index?.looks.has(file.path)) return false;
		if (this.looksDaily(file, index.kinds) === index.looks.get(file.path)) return false;
		this.invalidate();
		return true;
	}

	/**
	 * For a note in the folder that is not a daily note: the date its name gives in the previous
	 * format or in another language (the current format first, then the previous one), or else in
	 * one of the common formats when they all agree. Null when the name looks like a date but which
	 * one is unclear (`03-04-2026`), undefined when it does not look like one or is outside the folder.
	 * These notes are not read, as the core plugin does not read them, but no second note is made
	 * for their dates. Other languages are English and those notes were found in before; the rest
	 * are tried for one day only, when a note for it is about to be created (`otherLocaleNote`).
	 */
	private strayDate(path: string, options: DailyNoteOptions, previous: string): DayKey | null | undefined {
		for (const folder of options.readFolders) {
			const name = dailyNoteName(folder, path);
			// Cheap checks first, since this runs for every note in the folder (the whole vault for the
			// root): a date has a year and a month or day, so at least four digits, and at the root only
			// a format with folders reaches into sub-folders.
			if (name === null || (name.match(/\d/g)?.length ?? 0) < 4) continue;
			if (!options.dedicated && name.includes('/') && !`${options.format}${previous}`.includes('/')) continue;
			const dateIn = (format: string, locale: string | null) =>
				dailyNoteDate(folder, format, path, (text, fmt) => parseIn(text, fmt, locale), options.dedicated);
			// A name without letters reads the same in every language.
			const locales = /\p{L}/u.test(name) ? this.scanLocales() : [];
			const formats = [...(isLocaleDependent(options.format) ? [options.format] : []), ...(previous ? [previous] : [])];
			for (const format of formats) {
				const current = format === options.format ? null : dateIn(format, null);
				if (current !== null) return parseDayKey(current);
				if (!isLocaleDependent(format)) continue;
				for (const locale of locales) {
					const date = dateIn(format, locale);
					if (date !== null) return parseDayKey(date);
				}
			}
			const dates = new Set(COMMON_FORMATS.map((format) => dateIn(format, null)).filter((date) => date !== null));
			if (dates.size > 0) return dates.size === 1 ? parseDayKey([...dates][0] ?? '') : null;
		}
		return undefined;
	}

	/** The other languages the index tries: English, and those notes were found named in. */
	private scanLocales(): string[] {
		const current = moment.locale();
		const loaded = moment.locales();
		return [...new Set(['en', ...this.strayLocales])].filter((locale) => locale !== current && loaded.includes(locale));
	}

	/**
	 * A note in the folder named for `day` in a language the app no longer uses, in the current or
	 * the previous format. Every loaded language is tried, which is cheap for one day: the day is
	 * formatted in each and the names compared, with no parsing per note. A language found this way
	 * is then tried by the index too, so the warning counts its notes.
	 */
	private otherLocaleNote(day: DayKey, options: DailyNoteOptions, index: NoteIndex): TFile | null {
		const formats = [options.format, this.previous(options)].filter((format) => format && isLocaleDependent(format));
		if (formats.length === 0 || index.worded.length === 0) return null;
		const current = moment.locale();
		const date = moment(day, 'YYYY-MM-DD');
		const names = new Map<string, { locale: string; format: string }>();
		for (const locale of moment.locales()) {
			if (locale === current) continue;
			for (const format of formats) {
				const whole = format.replace(/^\/+|\/+$/g, '');
				for (const part of [whole, whole.split('/').pop() ?? '']) {
					const name = date.clone().locale(locale).format(part).normalize('NFC');
					if (!names.has(name)) names.set(name, { locale, format });
				}
			}
		}
		for (const file of index.worded) {
			for (const folder of options.readFolders) {
				const name = dailyNoteName(folder, file.path);
				if (name === null) continue;
				const hit = names.get(name) ?? names.get(name.split('/').pop() ?? '');
				if (!hit) continue;
				const found = dailyNoteDate(folder, hit.format, file.path, (text, fmt) => parseIn(text, fmt, hit.locale), options.dedicated);
				if (found !== day) continue;
				if (!this.strayLocales.includes(hit.locale)) this.strayLocales.push(hit.locale);
				return file;
			}
		}
		return null;
	}

	/** The configured folder when it does not exist, with where daily notes seem to be instead. */
	private folderMissing(options: DailyNoteOptions): Extract<DailyNotesIssue, { kind: 'folder-missing' }> | null {
		if (!options.dedicated || this.lookup(options.folder, false) instanceof TFolder) return null;
		const variant = this.lookup(options.folder, true);
		const named: TFile[] = [];
		const days = new Map<string, DayKey | null>();
		for (const file of this.app.vault.getMarkdownFiles()) {
			let day = this.basenameDays.get(file.path);
			if (day === undefined) {
				const date = basenameDate(options.format, file.path, parseStrict);
				day = date === null ? null : parseDayKey(date);
			}
			days.set(file.path, day);
			if (day !== null) named.push(file);
		}
		this.basenameDays = days;
		return { kind: 'folder-missing', folder: options.folder, caseVariant: variant instanceof TFolder ? variant.path : null, elsewhere: mostCommonFolder(named) };
	}

	private findIssues(options: DailyNoteOptions): DailyNotesIssue[] {
		const issues: DailyNotesIssue[] = [];
		const missing = this.folderMissing(options);
		if (missing) issues.push(missing);
		if (isLocaleDependent(options.format)) issues.push({ kind: 'locale-format', format: options.format });
		return issues;
	}

	/**
	 * The file or folder at `path`, comparing names in NFC (a Mac may have written them decomposed)
	 * and, when `ignoreCase`, without case. Obsidian's own lookup is exact.
	 */
	private lookup(path: string, ignoreCase: boolean): TAbstractFile | null {
		const exact = this.app.vault.getAbstractFileByPath(path);
		if (exact) return exact;
		const fold = (name: string) => (ignoreCase ? name.normalize('NFC').toLowerCase() : name.normalize('NFC'));
		let node: TAbstractFile | null = this.app.vault.getRoot();
		for (const segment of path.split('/')) {
			if (!(node instanceof TFolder)) return null;
			const want = fold(segment);
			node = node.children.find((child) => fold(child.name) === want) ?? null;
		}
		return node;
	}

	/**
	 * The daily note for `day` to write to, created from the template if there is none. A note that
	 * already holds the date is reused even where the calendar does not read it (a folder whose
	 * name differs in case, a name in another Unicode form), so an add never makes a second note
	 * for one day. Null when core daily notes is off. Throws, so the caller shows why, when the note
	 * cannot be created, and instead of creating one when the day may already have a note the
	 * settings do not match: one named in the previous format or another language (see
	 * `strayDate`). Like the core plugin, it never creates the configured folder: a missing one
	 * (often renamed without updating the setting) throws too. The folders a nested format adds
	 * inside it are created, as the core plugin creates them. Like the core plugin, it creates no
	 * note when the template cannot be found or read.
	 *
	 * The index it consults is kept current by `invalidate` on vault events; the folder and the
	 * target path are looked up directly, so they are never stale.
	 */
	async noteFor(day: DayKey): Promise<TFile | null> {
		return (await this.openNote(day))?.file ?? null;
	}

	/**
	 * Runs `edit` on the daily note of `day`, made by `noteFor` when there is none, and returns what
	 * it returned: whether it wrote. When it wrote nothing to a note made for it, or threw, that note
	 * is trashed again while it still holds only what it was made with, so a refused move or add
	 * leaves no empty note behind. Null when core daily notes is off. Throws what `edit` throws.
	 */
	async withNote(day: DayKey, edit: (file: TFile) => Promise<boolean>): Promise<boolean | null> {
		const note = await this.openNote(day);
		if (!note) return null;
		let wrote = false;
		try {
			wrote = await edit(note.file);
			return wrote;
		} finally {
			if (!wrote && note.made !== null) await this.discard(note.file, note.made);
		}
	}

	/**
	 * Trashes `file`, made with the text `made` a moment ago, unless something changed it since: the
	 * user, a sync, or a plugin that fills new notes in.
	 */
	private async discard(file: TFile, made: string): Promise<void> {
		try {
			if ((await this.app.vault.read(file)) !== made) return;
			await this.app.fileManager.trashFile(file);
			this.invalidate();
		} catch (err) {
			// It stays an ordinary daily note.
			console.error(err);
		}
	}

	/** `noteFor`, with the text the note was made with when this call made it, else null. */
	private async openNote(day: DayKey): Promise<{ file: TFile; made: string | null } | null> {
		const options = this.options();
		if (!options) return null;
		const path = this.pathFor(day, options);
		const found = this.find(day) ?? this.lookup(path, true);
		if (found instanceof TFile) return { file: found, made: null };
		const pending = this.creating.get(path);
		// The call that is making it decides whether it stays.
		if (pending) return { file: (await pending).file, made: null };
		const index = this.noteIndex(options);
		const stray = index.strays.get(day)?.[0] ?? this.otherLocaleNote(day, options, index);
		if (stray) {
			throw new LocalizedError((m) => m.strayNote(stray.path, day, options.format));
		}
		const lookalike = index.lookalikes.get(day)?.[0] ?? (await this.unsureLookalike(day, index));
		if (lookalike) {
			const { file, folder } = lookalike;
			throw new LocalizedError((m) => (options.dedicated ? m.outsideNote(file.path, day, options.folder) : m.movedNote(file.path, day, folder)));
		}
		const missing = this.folderMissing(options);
		if (missing && missing.caseVariant === null) {
			throw new LocalizedError((m) => m.folderMissing(missing.folder, missing.elsewhere));
		}
		const created = this.create(day, path, options).finally(() => this.creating.delete(path));
		this.creating.set(path, created);
		return created;
	}

	/**
	 * A note for `day` whose headings the metadata cache did not know when the index was built,
	 * read now when it looks like a daily note (see `looksDaily`), so the cache still indexing never
	 * lets a second note be made.
	 */
	private async unsureLookalike(day: DayKey, index: NoteIndex): Promise<{ file: TFile; folder: string } | null> {
		for (const file of index.unsure.get(day) ?? []) {
			if (hasKind(await this.h1sOf(file), index.kinds)) return { file, folder: parentFolder(file.path) };
		}
		return null;
	}

	/**
	 * The new note, with the text it was made with; null for one that turned up meanwhile instead.
	 * A template the calendar may not write into (an unclosed code block or frontmatter) makes no
	 * note: every note made from it would refuse the entry it is made for, and it is the template
	 * that needs fixing.
	 */
	private async create(day: DayKey, path: string, options: DailyNoteOptions): Promise<{ file: TFile; made: string | null }> {
		// Read before any folder is made, so a missing template leaves the vault as it was.
		const content = await this.templateContent(day, options);
		const blocker = editBlocker(content);
		if (blocker !== null) {
			const template = this.templateFile(options.template)?.path ?? options.template;
			throw new LocalizedError((m) => m.templateNotEditable(template, blocker === 'unclosed-code-block' ? '```' : '---', day));
		}
		const slash = path.lastIndexOf('/');
		const folder = await this.ensureFolder(slash < 0 ? '' : path.slice(0, slash));
		const target = folder ? `${folder}/${path.slice(slash + 1)}` : path;
		try {
			return { file: await this.app.vault.create(target, content), made: content };
		} catch (err) {
			// Sync, the core plugin or another add may have created it since the lookup.
			const existing = this.lookup(target, true);
			if (existing instanceof TFile) return { file: existing, made: null };
			const error = errorText(err);
			throw new LocalizedError((m) => m.createFailed(target, error));
		}
	}

	/**
	 * Makes sure `path` is a folder, creating each missing level, and returns its path as it is in
	 * the vault: a folder whose name differs only in case is used rather than a second one made
	 * next to it (which a case-insensitive file system would refuse anyway).
	 */
	private async ensureFolder(path: string): Promise<string> {
		let current = '';
		for (const segment of path ? path.split('/') : []) {
			const next = current ? `${current}/${segment}` : segment;
			let node = this.lookup(next, true);
			if (!node) {
				try {
					await this.app.vault.createFolder(next);
				} catch (err) {
					node = this.lookup(next, true);
					const error = errorText(err);
					if (!(node instanceof TFolder)) throw new LocalizedError((m) => m.createFolderFailed(next, error));
				}
			}
			if (node && !(node instanceof TFolder)) throw new LocalizedError((m) => m.folderIsFile(next));
			current = node?.path ?? next;
		}
		return current;
	}

	/**
	 * The template filled in for `day`. Throws when the template is set but cannot be found or read
	 * (moved, renamed, or not downloaded by a sync service yet), as the core plugin then shows a
	 * notice and creates nothing (`getDailyNote`, checked in Obsidian 1.15.1): a note made without
	 * it would lack the template's sections for good, and another device that has the template
	 * would create the same note again.
	 */
	private async templateContent(day: DayKey, options: DailyNoteOptions): Promise<string> {
		let template = '';
		if (options.template) {
			const file = this.templateFile(options.template);
			const path = options.template;
			if (!file) throw new LocalizedError((m) => m.templateNotFound(path, day));
			try {
				template = await this.app.vault.read(file);
			} catch (err) {
				const error = errorText(err);
				throw new LocalizedError((m) => m.templateUnreadable(file.path, error, day));
			}
		}
		// `{{date}}` and `{{date:FORMAT}}` give the note's own date. The core plugin gives the current
		// date, which is the same for the only note it creates, today's; this plugin also creates
		// notes for other days, where the note's date is the one the template means.
		const date = moment(day, 'YYYY-MM-DD');
		// `{{title}}` is the formatted date, folders of a nested format included, as the core plugin
		// fills it (`getDailyNote` passes `date.format(format).trim()`, checked in Obsidian 1.15.1).
		return fillDailyTemplate(
			template,
			date.format(options.format).trim(),
			(format) => date.format(format ?? 'YYYY-MM-DD'),
			(format) => moment().format(format ?? 'HH:mm'),
		);
	}
}

/**
 * The date of the note at `path` if it is a daily note under `options`: in the folder itself, or
 * with the core option empty, at the vault root or in the location for new notes.
 */
function dayIn(options: DailyNoteOptions, path: string): DayKey | null {
	for (const folder of options.readFolders) {
		const date = dailyNoteDate(folder, options.format, path, parseStrict, options.dedicated);
		if (date !== null) return parseDayKey(date);
	}
	return null;
}

/**
 * The date a note the calendar does not read is named for in the current format, when it is where
 * daily notes go out of the calendar's reach: with the folder option empty, any sub-folder (moved
 * there; its basename, as a dedicated folder would read it, see `basenameDate`); with a folder
 * set, where the core plugin put them before it was set (left behind, see `leftBehindDate`). Null
 * elsewhere. Only such a note with a category's H1 is taken for a daily note (`looksDaily`):
 * meeting notes named by date are not one.
 */
function lookalikeDate(path: string, options: DailyNoteOptions): DayKey | null {
	if (!options.dedicated && !path.includes('/')) return null;
	// Cheap first, since this runs for every note in the vault: a date has at least four digits.
	if ((path.slice(path.lastIndexOf('/') + 1).match(/\d/g)?.length ?? 0) < 4) return null;
	const date = options.dedicated ? leftBehindDate(path, options) : basenameDate(options.format, path, parseStrict);
	return date === null ? null : parseDayKey(date);
}

/**
 * With a folder set, the date of a note where the core plugin put daily notes while the option was
 * empty, which stay there when it is set: in the vault root or the location for new notes, named in
 * the format's last part directly in it, or for a format with folders (`YYYY/MM/YYYY-MM-DD`) at the
 * path the whole format gives under it. Null for any other note, and for one in the folder itself.
 */
function leftBehindDate(path: string, options: DailyNoteOptions): string | null {
	if (dailyNoteName(options.folder, path) !== null) return null;
	for (const place of options.formerFolders) {
		const name = dailyNoteName(place, path);
		if (name === null) continue;
		const date = name.includes('/') ? dailyNoteDate(place, options.format, path, parseStrict, false) : basenameDate(options.format, path, parseStrict);
		if (date !== null) return date;
	}
	return null;
}

/**
 * Whether `leftBehindDate` may find a date for `path`: it is directly in one of the places, or as
 * many folders deep under one as the format has parts. A path check with no parse, as it runs for
 * every note in the vault.
 */
function mayBeLeftBehind(path: string, options: DailyNoteOptions): boolean {
	const parts = options.format.replace(/^\/+|\/+$/g, '').split('/').length;
	return options.formerFolders.some((place) => {
		const name = dailyNoteName(place, path);
		return name !== null && (!name.includes('/') || name.split('/').length === parts);
	});
}

/** Whether one of `h1s` is one of `kinds` (composed), compared as kinds are (`sameName`). */
function hasKind(h1s: readonly string[], kinds: ReadonlySet<string>): boolean {
	return h1s.some((h1) => kinds.has(h1.trim().normalize('NFC')));
}

/** The folder holding the note at `path`; "" for the vault root. */
function parentFolder(path: string): string {
	return path.slice(0, Math.max(0, path.lastIndexOf('/')));
}

/**
 * The folders a warning names for the notes at `paths`, most notes first, and the one of each
 * path. The notes under one top-level folder (or the root) are named by the deepest folder that
 * holds them all, so notes filed by year or month add up to the folder above them.
 */
export function noteFolders(paths: readonly string[]): { folders: string[]; of: Map<string, string> } {
	const common = new Map<string, string[]>();
	for (const path of paths) {
		const segments = parentFolder(path).split('/').filter((segment) => segment !== '');
		const top = segments[0] ?? '';
		const shared = common.get(top);
		if (!shared) {
			common.set(top, segments);
			continue;
		}
		let length = 0;
		while (length < shared.length && shared[length] === segments[length]) length++;
		common.set(top, shared.slice(0, length));
	}
	const of = new Map<string, string>();
	const counts = new Map<string, number>();
	for (const path of paths) {
		const top = parentFolder(path).split('/')[0] ?? '';
		const folder = (common.get(top) ?? []).join('/');
		of.set(path, folder);
		counts.set(folder, (counts.get(folder) ?? 0) + 1);
	}
	const folders = [...counts.keys()].sort((a, b) => (counts.get(b) ?? 0) - (counts.get(a) ?? 0) || (a < b ? -1 : a > b ? 1 : 0));
	return { folders, of };
}

/** Strict parse in the app's language, as the core plugin and `obsidian-daily-notes-interface` do. */
function parseStrict(text: string, format: string): string | null {
	return parseIn(text, format, null);
}

/** Strict parse in `locale`, or in the app's language when it is null. */
function parseIn(text: string, format: string, locale: string | null): string | null {
	const date = locale === null ? moment(text, format, true) : moment(text, format, locale, true);
	return date.isValid() ? date.format('YYYY-MM-DD') : null;
}

/** The folder holding the most of `files`, or null when there are none. */
function mostCommonFolder(files: readonly TFile[]): string | null {
	const counts = new Map<string, number>();
	for (const file of files) {
		const folder = file.path.slice(0, Math.max(0, file.path.lastIndexOf('/')));
		counts.set(folder, (counts.get(folder) ?? 0) + 1);
	}
	let best: string | null = null;
	for (const [folder, count] of counts) if (best === null || count > (counts.get(best) ?? 0)) best = folder;
	return best;
}
