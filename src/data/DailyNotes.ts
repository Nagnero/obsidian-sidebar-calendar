import { App, moment, normalizePath, Notice, TAbstractFile, TFile, TFolder } from 'obsidian';
import { DayKey, parseDayKey } from '../date/dayKey';
import { basenameDate, dailyNoteDate, dailyNoteName, dailyNotePath, fillDailyTemplate, isLocaleDependent, normalizeVaultPath } from './dailyNotePath';
import { templateH1s } from './parseSchedule';

/** What the core Daily notes template offers as kinds. */
export type TemplateHeadings =
	| { status: 'off' | 'no-template'; h1s: readonly string[] }
	| { status: 'missing' | 'ok'; path: string; h1s: readonly string[] };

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
	| { kind: 'unrecognized-notes'; folder: string; format: string; count: number; example: string };

interface DailyNoteOptions {
	/**
	 * Where daily notes go, normalized; "" is the vault root. With the core option empty this is
	 * where the core plugin puts them: Obsidian's location for new notes (see `newNoteFolder`).
	 */
	folder: string;
	/**
	 * Whether the folder is the core option itself. A dedicated folder counts notes filed into its
	 * sub-folders too; the shared location for new notes counts only the path the format gives.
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
	issues: DailyNotesIssue[];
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
	/** Notes being created, by path, so two adds to a missing note create it once. */
	private creating = new Map<string, Promise<TFile>>();
	/** Locales that named a stray note, tried first, so a vault written in one other language is scanned fast. */
	private strayLocales: string[] = [];

	/** `previousFormat` is the date format used before the current one, or "" when none is known. */
	constructor(private app: App, private previousFormat: () => string = () => '') {}

	/** Options of the core plugin, or null when it is turned off. */
	private options(): DailyNoteOptions | null {
		const internal = (this.app as unknown as { internalPlugins?: InternalPlugins }).internalPlugins;
		const plugin = internal?.getPluginById?.('daily-notes');
		if (!plugin?.enabled) return null;
		const options = plugin.instance?.options ?? {};
		const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
		const folder = normalizeVaultPath(text(options.folder));
		return {
			folder: folder || this.newNoteFolder(),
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

	/** The H1s of the daily note template, read from the file itself so edits count at once. */
	async templateHeadings(): Promise<TemplateHeadings> {
		const options = this.options();
		if (!options) return { status: 'off', h1s: [] };
		if (!options.template) return { status: 'no-template', h1s: [] };
		const file = this.templateFile(options.template);
		if (!file) return { status: 'missing', path: options.template, h1s: [] };
		try {
			return { status: 'ok', path: file.path, h1s: templateH1s(await this.app.vault.read(file)) };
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
		const options = this.options();
		if (!options || file.extension !== 'md') return null;
		const date = dailyNoteDate(options.folder, options.format, file.path, parseStrict, options.dedicated);
		return date === null ? null : parseDayKey(date);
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

	private noteIndex(options: DailyNoteOptions): NoteIndex {
		const signature = `${this.signature()}\n${this.previousFormat()}`;
		if (this.index?.signature === signature) return this.index;
		const byDay = new Map<DayKey, TFile[]>();
		const strays = new Map<DayKey, TFile[]>();
		const unread: TFile[] = [];
		const files = this.app.vault.getMarkdownFiles().slice().sort((a, b) => a.path.localeCompare(b.path));
		for (const file of files) {
			const day = this.dayOf(file);
			if (day !== null) {
				byDay.set(day, [...(byDay.get(day) ?? []), file]);
				continue;
			}
			const stray = this.strayDate(file, options);
			if (stray === undefined) continue;
			unread.push(file);
			if (stray !== null) strays.set(stray, [...(strays.get(stray) ?? []), file]);
		}
		const issues = this.findIssues(options, files);
		const [example] = unread;
		if (example) {
			issues.push({ kind: 'unrecognized-notes', folder: options.folder, format: options.format, count: unread.length, example: example.path });
		}
		this.index = { signature, byDay, strays, issues };
		return this.index;
	}

	/**
	 * For a note in the folder that is not a daily note: the date its name gives in the previous
	 * format or in another language (the current format first, then the previous one), or else in
	 * one of the common formats when they all agree. Null when the name looks like a date but which
	 * one is unclear (`03-04-2026`), undefined when it does not look like one or is outside the folder.
	 * These notes are not read, as the core plugin does not read them, but no second note is made
	 * for their dates.
	 */
	private strayDate(file: TFile, options: DailyNoteOptions): DayKey | null | undefined {
		const name = file.extension === 'md' ? dailyNoteName(options.folder, file.path) : null;
		const previous = this.previousFormat();
		// Cheap checks first, since this runs for every note in the folder (the whole vault for the
		// root): a date has a year and a month or day, so at least four digits, and at the root only
		// a format with folders reaches into sub-folders.
		if (name === null || (name.match(/\d/g)?.length ?? 0) < 4) return undefined;
		if (!options.dedicated && name.includes('/') && !`${options.format}${previous}`.includes('/')) return undefined;
		const dateIn = (format: string, locale: string | null) =>
			dailyNoteDate(options.folder, format, file.path, (text, fmt) => parseIn(text, fmt, locale), options.dedicated);
		const formats = [...(isLocaleDependent(options.format) ? [options.format] : []), ...(previous && previous !== options.format ? [previous] : [])];
		for (const format of formats) {
			const current = format === options.format ? null : dateIn(format, null);
			if (current !== null) return parseDayKey(current);
			if (!isLocaleDependent(format)) continue;
			for (const locale of this.otherLocales()) {
				const date = dateIn(format, locale);
				if (date === null) continue;
				this.strayLocales = [locale, ...this.strayLocales.filter((l) => l !== locale)];
				return parseDayKey(date);
			}
		}
		const dates = new Set(COMMON_FORMATS.map((format) => dateIn(format, null)).filter((date) => date !== null));
		if (dates.size === 0) return undefined;
		return dates.size === 1 ? parseDayKey([...dates][0] ?? '') : null;
	}

	/** Every loaded moment locale but the current one, those that named a stray note first. */
	private otherLocales(): string[] {
		const current = moment.locale();
		return [...new Set([...this.strayLocales, 'en', ...moment.locales()])].filter((locale) => locale !== current);
	}

	private findIssues(options: DailyNoteOptions, files: readonly TFile[]): DailyNotesIssue[] {
		const issues: DailyNotesIssue[] = [];
		if (options.dedicated && !(this.lookup(options.folder, false) instanceof TFolder)) {
			const variant = this.lookup(options.folder, true);
			issues.push({
				kind: 'folder-missing',
				folder: options.folder,
				caseVariant: variant instanceof TFolder ? variant.path : null,
				elsewhere: mostCommonFolder(files.filter((f) => basenameDate(options.format, f.path, parseStrict) !== null)),
			});
		}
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
	 * inside it are created, as the core plugin creates them.
	 */
	async noteFor(day: DayKey): Promise<TFile | null> {
		const options = this.options();
		if (!options) return null;
		// Worked out afresh, so a folder or note that changed since the last look is not missed.
		this.invalidate();
		const path = this.pathFor(day, options);
		const found = this.find(day) ?? this.lookup(path, true);
		if (found instanceof TFile) return found;
		const pending = this.creating.get(path);
		if (pending) return pending;
		const index = this.noteIndex(options);
		const stray = index.strays.get(day)?.[0];
		if (stray) {
			throw new Error(`${stray.path} seems to be the daily note of ${day}, but its name does not match the date format "${options.format}" in the language Obsidian uses now, so no second note was made. Rename it, or set the format back in Settings → Daily notes.`);
		}
		for (const issue of index.issues) {
			if (issue.kind === 'folder-missing' && issue.caseVariant === null) {
				const elsewhere = issue.elsewhere === null ? '' : ` Notes named like daily notes are in "${issue.elsewhere || '/'}".`;
				throw new Error(`the daily notes folder "${issue.folder}" does not exist, so no note was made.${elsewhere} Fix the folder in Settings → Daily notes, or create "${issue.folder}".`);
			}
		}
		const created = this.create(day, path, options).finally(() => this.creating.delete(path));
		this.creating.set(path, created);
		return created;
	}

	private async create(day: DayKey, path: string, options: DailyNoteOptions): Promise<TFile> {
		const slash = path.lastIndexOf('/');
		const folder = await this.ensureFolder(slash < 0 ? '' : path.slice(0, slash));
		const target = folder ? `${folder}/${path.slice(slash + 1)}` : path;
		const content = await this.templateContent(day, options, target);
		try {
			return await this.app.vault.create(target, content);
		} catch (err) {
			// Sync, the core plugin or another add may have created it since the lookup.
			const existing = this.lookup(target, true);
			if (existing instanceof TFile) return existing;
			throw new Error(`Could not create ${target}: ${errorText(err)}`);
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
					if (!(node instanceof TFolder)) throw new Error(`Could not create the folder ${next}: ${errorText(err)}`);
				}
			}
			if (node && !(node instanceof TFolder)) throw new Error(`Could not create the folder ${next}: a file has that name`);
			current = node?.path ?? next;
		}
		return current;
	}

	/** The template filled in for `day`; empty, with a notice, when the template cannot be read. */
	private async templateContent(day: DayKey, options: DailyNoteOptions, target: string): Promise<string> {
		let template = '';
		if (options.template) {
			const file = this.templateFile(options.template);
			try {
				if (!file) throw new Error('not found');
				template = await this.app.vault.read(file);
			} catch {
				new Notice(`Daily notes template "${options.template}" was not found, so ${target} was created without it. Check Settings → Daily notes.`);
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

export function errorText(err: unknown): string {
	return err instanceof Error ? err.message : String(err);
}
