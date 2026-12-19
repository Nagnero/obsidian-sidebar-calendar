import type { DayKey } from '../date/dayKey';
import type { DeletedEntry } from './parseSchedule';

/** An entry deleted from a note, with what `restoreEntry` needs to put it back. */
export interface DeletionRecord {
	/** Tells this deletion from every other, so each Undo control restores the deletion it names. */
	id: number;
	path: string;
	title: string;
	/** The entry's first day. */
	day: DayKey;
	lines: DeletedEntry;
	/** Whether an Undo was tried and could not put the lines back; the row then offers to copy them. */
	refused: boolean;
}

/** How many deletions are kept to be undone: the newest, each with its own Undo. */
export const DELETIONS_KEPT = 3;

/**
 * The deletions that can still be undone, newest first. Each stays until it is undone or
 * dismissed, or `DELETIONS_KEPT` newer ones have pushed it out; a deletion whose Undo was refused or
 * failed stays, so it can be tried again or its lines copied; the log is not kept across a
 * reload of the plugin. Taking one by its `id` gives exactly that deletion, whatever was deleted
 * after it.
 */
export class DeletionLog {
	private records: DeletionRecord[] = [];
	private next = 1;

	/** Adds a deletion, newest first, and drops the oldest ones past `DELETIONS_KEPT`. */
	add(deleted: Omit<DeletionRecord, 'id' | 'refused'>): DeletionRecord {
		const record = { ...deleted, id: this.next++, refused: false };
		this.records = [record, ...this.records].slice(0, DELETIONS_KEPT);
		return record;
	}

	list(): readonly DeletionRecord[] {
		return this.records;
	}

	/** The deletion `id`, or the newest without one, left in the log; null when it is gone. */
	find(id?: number): DeletionRecord | null {
		return (id === undefined ? this.records[0] : this.records.find((r) => r.id === id)) ?? null;
	}

	/** Notes that an Undo of `id` could not put its lines back. */
	markRefused(id: number): void {
		const found = this.find(id);
		if (found) found.refused = true;
	}

	/** Removes and gives the deletion `id`, or the newest without one; null when it is gone. */
	take(id?: number): DeletionRecord | null {
		const found = id === undefined ? this.records[0] : this.records.find((r) => r.id === id);
		if (!found) return null;
		this.records = this.records.filter((r) => r !== found);
		return found;
	}
}
