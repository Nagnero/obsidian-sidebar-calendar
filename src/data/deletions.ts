import type { DayKey } from '../date/dayKey';

/**
 * An entry deleted from a note. Undo is strict: the note's whole text right after the delete (`after`)
 * and the whole text before it (`before`) are kept, and `before` is written back only while the
 * note is exactly `after` (see `undoText`). No place is searched for, so lines never land in a
 * wrong spot or twice.
 */
export interface DeletionRecord {
	/** Tells this deletion from every other, so each Undo control restores the deletion it names. */
	id: number;
	/** The note's path; follows the note when it is renamed or moved (`DeletionLog.rename`). */
	path: string;
	title: string;
	/** The entry's first day. */
	day: DayKey;
	/** The note's text before the delete, and right after it. */
	before: string;
	after: string;
	/** Only the lines the delete took out, for the Copy lines button. */
	removed: string;
	/** Whether an Undo was tried and the note was no longer as the delete left it; the row then offers to copy the lines. */
	refused: boolean;
}

/**
 * How many deletions can wait to be undone. A deletion leaves the log only when it is undone or dismissed,
 * never because newer ones came, so at this number a further delete is not made until one is undone or
 * dismissed. Each record holds two copies of its note, which is why it is a few and not many.
 */
export const DELETIONS_MAX = 10;

const normal = (text: string) => text.replace(/\r\n/g, '\n');

/**
 * The text to write to undo `record` when the note is now `current`: the note as it was before the
 * delete, only if `current` is exactly the note as the delete left it; else null and nothing is to be
 * written. Line breaks may differ (an open note's editor reads them as `\n`): the answer then has the
 * breaks `current` has.
 */
export function undoText(record: Pick<DeletionRecord, 'before' | 'after'>, current: string): string | null {
	if (current === record.after) return record.before;
	if (normal(current) !== normal(record.after)) return null;
	const before = normal(record.before);
	return current.includes('\r\n') ? before.replace(/\n/g, '\r\n') : before;
}

/**
 * The deletions that can still be undone, newest first, kept until undone or dismissed (never dropped
 * to make room), up to `DELETIONS_MAX`; the log is not kept across a reload of the plugin. In one note
 * they are undone newest first: an older deletion's note is as it left it only once the newer ones
 * are undone, so `blockedBy` names what has to go first. Deletions of different notes do not depend
 * on each other. Taking one by its `id` gives exactly that deletion.
 */
export class DeletionLog {
	private records: DeletionRecord[] = [];
	private next = 1;

	/** Whether a further delete would have to wait for one to be undone or dismissed. */
	get full(): boolean {
		return this.records.length >= DELETIONS_MAX;
	}

	/** Adds a deletion, newest first; null, and nothing added, when the log is `full`. */
	add(deleted: Omit<DeletionRecord, 'id' | 'refused'>): DeletionRecord | null {
		if (this.full) return null;
		const record = { ...deleted, id: this.next++, refused: false };
		this.records = [record, ...this.records];
		return record;
	}

	list(): readonly DeletionRecord[] {
		return this.records;
	}

	/** The deletion `id`, or the newest without one, left in the log; null when it is gone. */
	find(id?: number): DeletionRecord | null {
		return (id === undefined ? this.records[0] : this.records.find((r) => r.id === id)) ?? null;
	}

	/** The newest deletion of the same note, if newer, that has to be undone (or dismissed) before `id`, or null. */
	blockedBy(id: number): DeletionRecord | null {
		const found = this.find(id);
		if (!found) return null;
		return this.records.find((r) => r.path === found.path && r.id > found.id) ?? null;
	}

	/** Notes that an Undo of `id` found its note changed since the delete. */
	markRefused(id: number): void {
		const found = this.find(id);
		if (found) found.refused = true;
	}

	/** Follows a note that was renamed or moved, or a folder that holds one. */
	rename(from: string, to: string): void {
		for (const record of this.records) {
			if (record.path === from) record.path = to;
			else if (record.path.startsWith(from + '/')) record.path = to + record.path.slice(from.length);
		}
	}

	/** After a deletion of the note `path` was undone, an older one of it may match again: its refusal no longer stands. */
	clearRefused(path: string): void {
		for (const record of this.records) if (record.path === path) record.refused = false;
	}

	/** Removes and gives the deletion `id`, or the newest without one; null when it is gone. */
	take(id?: number): DeletionRecord | null {
		const found = id === undefined ? this.records[0] : this.records.find((r) => r.id === id);
		if (!found) return null;
		this.records = this.records.filter((r) => r !== found);
		return found;
	}
}
