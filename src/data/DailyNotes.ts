import { App, moment, normalizePath, Notice, TAbstractFile, TFile, TFolder } from 'obsidian';
import { DayKey, parseDayKey } from '../date/dayKey';
import { basenameDate, dailyNoteDate, dailyNotePath, fillDailyTemplate, isLocaleDependent, normalizeVaultPath } from './dailyNotePath';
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
	| { kind: 'locale-format'; format: string };

interface DailyNoteOptions {
	/** Normalized; "" is the vault root. */
	folder: string;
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
	issues: DailyNotesIssue[];
}

/**
 * Finds and creates daily notes using the core Daily notes plugin's folder, format and template.
 * A daily note is recognized the way `obsidian-daily-notes-interface` recognizes one (see
 * `dailyNoteDate`), so this plugin agrees with Calendar and Periodic Notes on which notes count.
 */
export class DailyNotes {
	private index: NoteIndex | null = null;
	/** Notes being created, by path, so two adds to a missing note create it once. */
	private creating = new Map<string, Promise<TFile>>();

	constructor(private app: App) {}

	/** Options of the core plugin, or null when it is turned off. */
	private options(): DailyNoteOptions | null {
		const internal = (this.app as unknown as { internalPlugins?: InternalPlugins }).internalPlugins;
		const plugin = internal?.getPluginById?.('daily-notes');
		if (!plugin?.enabled) return null;
		const options = plugin.instance?.options ?? {};
		const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
		return {
			folder: normalizeVaultPath(text(options.folder)),
			format: text(options.format) || DEFAULT_FORMAT,
			template: text(options.template),
		};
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

	/** The configured folder ("" is the vault root), or null when the core plugin is off. */
	folder(): string | null {
		return this.options()?.folder ?? null;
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
		const date = dailyNoteDate(options.folder, options.format, file.path, parseStrict);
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
		const signature = this.signature();
		if (this.index?.signature === signature) return this.index;
		const byDay = new Map<DayKey, TFile[]>();
		const files = this.app.vault.getMarkdownFiles().slice().sort((a, b) => a.path.localeCompare(b.path));
		for (const file of files) {
			const day = this.dayOf(file);
			if (day !== null) byDay.set(day, [...(byDay.get(day) ?? []), file]);
		}
		this.index = { signature, byDay, issues: this.findIssues(options, files) };
		return this.index;
	}

	private findIssues(options: DailyNoteOptions, files: readonly TFile[]): DailyNotesIssue[] {
		const issues: DailyNotesIssue[] = [];
		if (options.folder && !(this.lookup(options.folder, false) instanceof TFolder)) {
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
	 * for one day. Null when core daily notes is off; throws when the note cannot be created.
	 */
	async noteFor(day: DayKey): Promise<TFile | null> {
		const options = this.options();
		if (!options) return null;
		const found = this.find(day) ?? this.lookup(this.pathFor(day, options), true);
		if (found instanceof TFile) return found;
		const path = this.pathFor(day, options);
		const pending = this.creating.get(path);
		if (pending) return pending;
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
		const date = moment(day, 'YYYY-MM-DD');
		return fillDailyTemplate(
			template,
			date.format(options.format),
			(format) => date.format(format ?? options.format),
			(format) => moment().format(format ?? 'HH:mm'),
		);
	}
}

/** Strict parse in the app's language, as the core plugin and `obsidian-daily-notes-interface` do. */
function parseStrict(text: string, format: string): string | null {
	const date = moment(text, format, true);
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
