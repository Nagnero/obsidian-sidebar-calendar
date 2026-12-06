import { App, moment, normalizePath, TAbstractFile, TFile, TFolder } from 'obsidian';
import { DayKey, parseDayKey } from '../date/dayKey';
import { errorText, LocalizedError } from '../i18n';
import { basenameDate, dailyNoteDate, dailyNoteName, dailyNotePath, fillDailyTemplate, isLocaleDependent, namesDay, normalizeVaultPath } from './dailyNotePath';
import { editBlocker, TemplateSubheading, templateH1s, templateSubheadings } from './parseSchedule';

/**
 * What the core Daily notes template offers as kinds, and the sub-headings under them. Without
 * `subheadings`, the template has none.
 */
export type TemplateHeadings =
	| { status: 'off' | 'no-template'; h1s: readonly string[]; subheadings?: readonly TemplateSubheading[] }
	| { status: 'missing' | 'ok'; path: string; h1s: readonly string[]; subheadings?: readonly TemplateSubheading[] };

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
	 * daily notes, but `folder` gathers more notes named in the format than those places hold:
	 * the daily notes were most likely moved there. They are not read, as the core plugin does not
	 * read them, but their days get no second note.
	 */
	| { kind: 'moved-notes'; folder: string; count: number };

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
	/** With the folder option empty, the `moved-notes` issue's folder and its notes by the date they are named for. */
	moved: { folder: string; byDay: Map<DayKey, TFile[]> } | null;
	issues: DailyNotesIssue[];
}

/** What a note's path says, worked out once per path and options (see `NoteIndex`). */
interface Verdict {
	day: DayKey | null;
	/** See `strayDate`; only worked out for a note that is not a daily note. */
	stray: DayKey | null | undefined;
	/** See `movedDate`; only worked out with the folder option empty, for a note that is not a daily note. */
	moved: DayKey | null;
}

/**
 * Numeric formats daily notes are commonly named with. A note in the folder named in one of them is
 * likely a daily note the current format no longer matches.
 */
const COMMON_FORMATS = ['YYYY-MM-DD', 'YYYY.MM.DD', 'YYYY_MM_DD', 'YYYYMMDD', 'YYYY MM DD', 'DD-MM-YYYY', 'MM-DD-YYYY', 'DD.MM.YYYY', 'MM.DD.YYYY'];

/**
 * With the folder option empty, a folder holding at least this many notes named in the date format,
 * and more of them than the daily notes the calendar reads, is taken for where the daily notes went.
 * One or two date-named notes are common outside daily notes (`Meetings/2026-10-15.md`); three in
 * one folder while the root holds fewer is a pattern, the one moving the notes into a folder leaves.
 */
export const MOVED_NOTES_MIN = 3;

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
	 * or "" when none is known.
	 */
	constructor(private app: App, private previousFormat: (format: string) => string = () => '') {}

	/** Options of the core plugin, or null when it is turned off. */
	private options(): DailyNoteOptions | null {
		const internal = (this.app as unknown as { internalPlugins?: InternalPlugins }).internalPlugins;
		const plugin = internal?.getPluginById?.('daily-notes');
		if (!plugin?.enabled) return null;
		const options = plugin.instance?.options ?? {};
		const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
		const folder = normalizeVaultPath(text(options.folder));
		const newNotes = folder ? folder : this.newNoteFolder();
		return {
			folder: newNotes,
			readFolders: folder ? [folder] : [...new Set(['', newNotes])],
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
			return { status: 'ok', path: file.path, h1s: templateH1s(text), subheadings: templateSubheadings(text) };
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
	 * Built when first needed after a vault event or a change of the options, from the verdicts
	 * already worked out for unchanged paths, so it parses only new paths.
	 */
	private noteIndex(options: DailyNoteOptions): NoteIndex {
		const previous = this.previous(options);
		const signature = `${this.signature()}\n${previous}\n${this.strayLocales.join()}`;
		if (this.index?.signature === signature) return this.index;
		if (this.verdictsFor !== signature) {
			this.verdicts = new Map();
			this.verdictsFor = signature;
			this.basenameDays = new Map();
		}
		const byDay = new Map<DayKey, TFile[]>();
		const strays = new Map<DayKey, TFile[]>();
		const worded: TFile[] = [];
		const unread: TFile[] = [];
		const nested: { file: TFile; day: DayKey }[] = [];
		const verdicts = new Map<string, Verdict>();
		const files = this.app.vault
			.getMarkdownFiles()
			.filter((file) => options.readFolders.some((folder) => dailyNoteName(folder, file.path) !== null))
			.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
		for (const file of files) {
			let verdict = this.verdicts.get(file.path);
			if (!verdict) {
				const day = dayIn(options, file.path);
				verdict = {
					day,
					stray: day === null ? this.strayDate(file.path, options, previous) : undefined,
					moved: day === null ? movedDate(file.path, options) : null,
				};
			}
			verdicts.set(file.path, verdict);
			if (verdict.day !== null) {
				byDay.set(verdict.day, [...(byDay.get(verdict.day) ?? []), file]);
				continue;
			}
			if (verdict.moved !== null) nested.push({ file, day: verdict.moved });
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
		let read = 0;
		for (const notes of byDay.values()) read += notes.length;
		const gathered = movedNotesFolder(nested, read);
		let moved: NoteIndex['moved'] = null;
		if (gathered) {
			issues.push({ kind: 'moved-notes', ...gathered });
			const movedByDay = new Map<DayKey, TFile[]>();
			for (const { file, day } of nested) if (file.path.startsWith(`${gathered.folder}/`)) movedByDay.set(day, [...(movedByDay.get(day) ?? []), file]);
			moved = { folder: gathered.folder, byDay: movedByDay };
		}
		this.index = { signature, byDay, strays, worded, moved, issues };
		return this.index;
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
		const moved = index.moved?.byDay.get(day)?.[0];
		if (moved && index.moved) {
			const { folder } = index.moved;
			throw new LocalizedError((m) => m.movedNote(moved.path, day, folder));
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
 * With the folder option empty, the date a note in a sub-folder is named for in the current format,
 * as a dedicated folder would read it (`basenameDate`): such a note is not a daily note there, but
 * many of them in one folder are daily notes moved out of reach. Null otherwise.
 */
function movedDate(path: string, options: DailyNoteOptions): DayKey | null {
	if (options.dedicated || !path.includes('/')) return null;
	// Cheap first, since this runs for every note in the vault: a date has at least four digits.
	if ((path.slice(path.lastIndexOf('/')).match(/\d/g)?.length ?? 0) < 4) return null;
	const date = basenameDate(options.format, path, parseStrict);
	return date === null ? null : parseDayKey(date);
}

/**
 * The folder holding the most of the `nested` date-named notes, counting each note in every folder
 * above it, so notes filed by year or month still add up; a tie goes to the deeper folder, the
 * one that holds just them. Null unless it holds `MOVED_NOTES_MIN` or more and more than the `read`
 * daily notes: date-named notes beside a real set of daily notes are other notes.
 */
export function movedNotesFolder(nested: readonly { file: { path: string } }[], read: number): { folder: string; count: number } | null {
	const counts = new Map<string, number>();
	for (const { file } of nested) {
		const segments = file.path.split('/').slice(0, -1);
		for (let i = 1; i <= segments.length; i++) {
			const folder = segments.slice(0, i).join('/');
			counts.set(folder, (counts.get(folder) ?? 0) + 1);
		}
	}
	let best: { folder: string; count: number } | null = null;
	for (const [folder, count] of counts) {
		if (best === null || count > best.count || (count === best.count && folder.length > best.folder.length)) best = { folder, count };
	}
	return best !== null && best.count >= MOVED_NOTES_MIN && best.count > read ? best : null;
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
