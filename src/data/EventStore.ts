import type { App, MarkdownView } from 'obsidian';
import type { DayKey } from '../date/dayKey';
import { MESSAGE_STRINGS, MessageStrings } from '../i18n';
import type { CalendarEvent } from '../types';
import type { DailyNotes } from './DailyNotes';
import { parseSchedule, sameName, ScheduleRules } from './parseSchedule';
import { compareByStart } from './sortEntries';

const LOG_PREFIX = '[Sidebar Calendar]';
const TASK_MARK = { open: '[ ]', done: '[x]', plain: '-' } as const;

/** Reads schedule entries from the kind sections of every daily note. */
export class EventStore {
	/** Each daily note's entries, by vault path. */
	private byNote = new Map<string, CalendarEvent[]>();
	/** Every note's entries sorted by start; null after a note changed, until `getEvents` rebuilds it. */
	private events: CalendarEvent[] | null = [];
	/** Bumped by every reload, so a slower earlier reload never overwrites a later one. */
	private generation = 0;
	/** The reload under way when `updateNote` last replaced each note, so that reload keeps the newer text. */
	private updatedDuring = new Map<string, number>();
	/** The rules of the last reload, as JSON; null before the first. */
	private readWith: string | null = null;

	constructor(
		private app: App,
		private dailyNotes: DailyNotes,
		private getRules: () => ScheduleRules,
	) {}

	getEvents(): readonly CalendarEvent[] {
		this.events ??= [...this.byNote.values()].flat().sort(compareByStart);
		return this.events;
	}

	/**
	 * Whether the rules for reading notes changed since the last `reload` (the categories, the
	 * to-do sub-heading, plain items), so the entries must be read again; other settings only
	 * change how they are drawn.
	 */
	isStale(): boolean {
		return JSON.stringify(this.getRules()) !== this.readWith;
	}

	/**
	 * Rebuilds the event list. A reload that a later one overtook leaves the list alone, and a note
	 * that `updateNote` replaced while it read keeps that newer text.
	 */
	async reload(): Promise<void> {
		const generation = ++this.generation;
		const rules = this.getRules();
		this.readWith = JSON.stringify(rules);
		const { vault, metadataCache } = this.app;

		const notes = vault.getMarkdownFiles().flatMap((file) => {
			const day = this.dailyNotes.dayOf(file);
			return day === null ? [] : [{ file, day }];
		});
		// The headings only spare reading notes without a kind section, compared as the parser compares
		// them. A note the metadata cache has not read yet (a first start, a big vault still being
		// indexed), or that it reports no heading for (as it may for one after a BOM), is read anyway.
		const isKind = (heading: string) => rules.kinds.some((kind) => sameName(kind, heading.trim()));
		const saved = await Promise.all(notes.map(async ({ file }) => {
			const headings = metadataCache.getFileCache(file)?.headings ?? [];
			const skip = headings.length > 0 && !headings.some((h) => h.level === 1 && isKind(h.heading));
			// A note deleted or unreadable since it was listed drops out instead of failing the reload.
			return skip ? null : vault.cachedRead(file).catch(() => null);
		}));
		if (generation !== this.generation) return;

		// An open editor is never behind the disk, and reading it after the awaits keeps an
		// `updateNote` made while the files were read from being undone by their older text.
		const editing = this.editorTexts();
		const byNote = new Map<string, CalendarEvent[]>();
		notes.forEach(({ file, day }, i) => {
			const updated = this.updatedDuring.get(file.path) === generation ? this.byNote.get(file.path) : undefined;
			const text = editing.get(file.path) ?? saved[i];
			if (updated) byNote.set(file.path, updated);
			else if (text != null) byNote.set(file.path, toEvents(file.path, day, text, rules));
		});
		this.byNote = byNote;
		this.updatedDuring.clear();
		this.events = null;
	}

	/**
	 * Replaces the entries of the daily note at `path` with those in `text`, its current content.
	 * Returns whether they changed.
	 */
	updateNote(path: string, day: DayKey, text: string): boolean {
		const next = toEvents(path, day, text, this.getRules());
		if (JSON.stringify(next) === JSON.stringify(this.byNote.get(path) ?? [])) return false;
		this.byNote.set(path, next);
		this.updatedDuring.set(path, this.generation);
		this.events = null;
		return true;
	}

	/** The text of every note open in an editor, by path. */
	private editorTexts(): Map<string, string> {
		const texts = new Map<string, string>();
		for (const leaf of this.app.workspace.getLeavesOfType('markdown')) {
			// A leaf not shown since startup holds a placeholder view without an editor.
			const { file, editor } = leaf.view as Partial<MarkdownView>;
			if (file && editor) texts.set(file.path, editor.getValue());
		}
		return texts;
	}

	/** One-line summary in `m`'s language, e.g. for a notice. */
	summary(m: MessageStrings = MESSAGE_STRINGS.en): string {
		if (!this.dailyNotes.isAvailable()) return m.summaryCoreOff;
		const { kinds } = this.getRules();
		if (kinds.length === 0) return m.summaryNoKinds;
		return m.summary(this.getEvents().length, this.byNote.size, kinds);
	}

	/** Prints every event at debug level (shown when the console's "Verbose" level is on). */
	logToConsole(): void {
		console.debug(`${LOG_PREFIX} ${this.summary()}`);
		for (const e of this.getEvents()) {
			const range = e.start === e.end ? e.start : `${e.start} ~ ${e.end}`;
			console.debug(`${LOG_PREFIX} ${range} | ${TASK_MARK[e.task ?? 'plain']} | ${e.title} | ${e.kind}${e.onCalendar ? '' : ' (list only)'} | ${e.id}`);
		}
	}
}

function toEvents(path: string, day: DayKey, text: string, rules: ScheduleRules): CalendarEvent[] {
	return parseSchedule(text, day, rules).map(
		(entry): CalendarEvent => ({ ...entry, id: `${path}:${entry.line}`, path, start: day }),
	);
}
