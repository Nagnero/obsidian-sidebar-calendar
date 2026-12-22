import type { DayKey } from '../date/dayKey';

/** A note's text, reduced: a 106-bit hash of it with its line breaks as `\n`, and its length. */
export interface TextHash {
	h: string;
	n: number;
}

const normal = (text: string) => text.replace(/\r\n/g, '\n');

/** Two independent 53-bit hashes of `s` (cyrb53 with two seeds): no practical collision for note-sized text. */
function cyrb53(s: string, seed: number): number {
	let h1 = 0xdeadbeef ^ seed;
	let h2 = 0x41c6ce57 ^ seed;
	for (let i = 0; i < s.length; i++) {
		const ch = s.charCodeAt(i);
		h1 = Math.imul(h1 ^ ch, 2654435761);
		h2 = Math.imul(h2 ^ ch, 1597334677);
	}
	h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
	h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
	return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}

/** The hash of a note's text, whichever line breaks (`\r\n` or `\n`) it has. */
export function hashText(text: string): TextHash {
	const flat = normal(text);
	return { h: cyrb53(flat, 1).toString(36) + '.' + cyrb53(flat, 2).toString(36), n: flat.length };
}

const same = (a: TextHash, b: TextHash) => a.n === b.n && a.h === b.h;

/**
 * An entry deleted from a note, kept small: where its lines were cut out and what they were, and
 * a hash of the note's text right before the delete and right after it. Undo is strict: it writes
 * the lines back only into a note whose text is exactly the one the delete left (`undoText`), and
 * proves the result is exactly the text from before. No place is searched for, so lines never land in a wrong
 * spot or twice.
 */
export interface DeletionRecord {
	/** Tells this deletion from every other, so each Undo control restores the deletion it names. */
	id: number;
	/** The note's path; follows the note when it is renamed or moved (`DeletionLog.rename`). */
	path: string;
	title: string;
	/** The entry's first day. */
	day: DayKey;
	/** Where in the note (its line breaks as `\n`) the lines were cut out, and the lines. */
	offset: number;
	removed: string;
	before: TextHash;
	after: TextHash;
}

/**
 * How many deletions are kept. A record holds a few hundred bytes, so this is generous: past it the
 * oldest record that can no longer be undone goes, else the oldest, and its lines are offered first
 * (`DeletionLog.add` gives it back). Delete is never refused.
 */
export const DELETIONS_MAX = 100;

/**
 * The text to write to undo `record` when the note is now `current`: the lines put back at their
 * offset, only if `current` is exactly the text the delete left (its hash and length), and only if the
 * result is exactly the text from before the delete (hash and length again); else null and nothing is to
 * be written. A note with `\r\n` line breaks gets them back; a note that mixes both kinds is not touched.
 */
export function undoText(record: Pick<DeletionRecord, 'offset' | 'removed' | 'before' | 'after'>, current: string): string | null {
	const style = lineBreaks(current);
	if (style === 'mixed') return null;
	const flat = normal(current);
	if (!same(hashText(flat), record.after)) return null;
	const next = flat.slice(0, record.offset) + record.removed + flat.slice(record.offset);
	if (!same(hashText(next), record.before)) return null;
	return style === 'crlf' ? next.replace(/\n/g, '\r\n') : next;
}

/** The 0-based line of the entry of `record` in `text`, the note with its lines put back. */
export function restoredLine(record: Pick<DeletionRecord, 'offset' | 'removed'>, text: string): number {
	// The last entry of a note without a final line break took the break before it along.
	const above = normal(text).slice(0, record.offset + (record.removed.startsWith('\n') ? 1 : 0));
	return above.split('\n').length - 1;
}

/** Which line breaks a text has: only `\n` (or none), only `\r\n`, or a mix (a lone `\r` counts as a mix). */
export function lineBreaks(text: string): 'lf' | 'crlf' | 'mixed' {
	const crlf = (text.match(/\r\n/g) ?? []).length;
	const lf = (text.match(/\n/g) ?? []).length - crlf;
	const cr = (text.match(/\r/g) ?? []).length - crlf;
	if (cr > 0 || (crlf > 0 && lf > 0)) return 'mixed';
	return crlf > 0 ? 'crlf' : 'lf';
}

/**
 * What a row can do now, from the note as it is now:
 * - `live`: the note is exactly as the delete left it, and no newer deletion of it waits; Undo works.
 * - `blocked`: a newer deletion of the same note can be undone, and has to be first.
 * - `changed`: the note is neither (edited since, or a newer deletion was dismissed, or a mix of line breaks).
 * - `missing`: the note is not found (renamed or deleted outside Obsidian).
 * - `back`: the note is exactly the text from before the delete (Ctrl+Z); there is nothing to undo.
 */
export type RowState = 'live' | 'blocked' | 'changed' | 'missing' | 'back';

/**
 * The deletions that can still be undone, newest first, kept until undone or dismissed, up to
 * `DELETIONS_MAX`; the log is not kept across a reload of the plugin. It also keeps what it was told
 * of each note's current text (`noteChanged`), so every row's state (`state`) is known without reading the
 * note, and is recomputed whenever a note changes or a row leaves. In one note they are undone newest first. Deletions
 * of different notes do not depend on each other.
 */
export class DeletionLog {
	private records: DeletionRecord[] = [];
	private notes = new Map<string, { hash: TextHash; mixed: boolean }>();
	private next = 1;

	/**
	 * Adds a deletion, newest first: `before` and `after` are the note's text around the delete, `offset` where its lines were
	 * cut from `before`. Past `DELETIONS_MAX` the oldest record that cannot be undone now (else the oldest) is
	 * dropped and given back, for its lines to be offered.
	 */
	add(deleted: { path: string; title: string; day: DayKey; before: string; after: string; offset: number; removed: string }): { record: DeletionRecord; dropped: DeletionRecord | null } {
		const record: DeletionRecord = {
			id: this.next++,
			path: deleted.path,
			title: deleted.title,
			day: deleted.day,
			offset: normal(deleted.before.slice(0, deleted.offset)).length,
			removed: normal(deleted.removed),
			before: hashText(deleted.before),
			after: hashText(deleted.after),
		};
		this.records = [record, ...this.records];
		this.noteChanged(deleted.path, deleted.after);
		let dropped: DeletionRecord | null = null;
		if (this.records.length > DELETIONS_MAX) {
			const old = [...this.records].reverse();
			dropped = old.find((r) => r !== record && ['changed', 'missing'].includes(this.state(r.id))) ?? old.find((r) => r !== record) ?? null;
			if (dropped) this.records = this.records.filter((r) => r !== dropped);
		}
		return { record, dropped };
	}

	list(): readonly DeletionRecord[] {
		return this.records;
	}

	/** The deletion `id`, or the newest without one, left in the log; null when it is gone. */
	find(id?: number): DeletionRecord | null {
		return (id === undefined ? this.records[0] : this.records.find((r) => r.id === id)) ?? null;
	}

	/** Whether any deletion is kept of the note `path`. */
	has(path: string): boolean {
		return this.records.some((r) => r.path === path);
	}

	/** Tells the log the note `path` now has `text` (null: it is gone). Rows are recomputed from it. */
	noteChanged(path: string, text: string | null): void {
		if (text === null) this.notes.delete(path);
		else this.notes.set(path, { hash: hashText(text), mixed: lineBreaks(text) === 'mixed' });
	}

	/** What the row `id` can do now; see `RowState`. */
	state(id: number): RowState {
		const found = this.find(id);
		const note = found ? this.notes.get(found.path) : undefined;
		if (!found) return 'changed';
		if (!note) return 'missing';
		if (same(note.hash, found.before)) return 'back';
		const newer = this.records.filter((r) => r.path === found.path && r.id > found.id);
		if (newer.some((r) => this.stateOf(r, note) === 'live')) return 'blocked';
		return this.stateOf(found, note);
	}

	private stateOf(record: DeletionRecord, note: { hash: TextHash; mixed: boolean }): RowState {
		if (same(note.hash, record.before)) return 'back';
		return !note.mixed && same(note.hash, record.after) ? 'live' : 'changed';
	}

	/** Every row's state now. */
	states(): Map<number, RowState> {
		return new Map(this.records.map((r) => [r.id, this.state(r.id)]));
	}

	/** Whether some row's state differs from `shown`, the states last drawn (or a row came or went). */
	differs(shown: ReadonlyMap<number, RowState>): boolean {
		return this.records.length !== shown.size || this.records.some((r) => shown.get(r.id) !== this.state(r.id));
	}

	/** The rows whose note is exactly the text from before the delete, other than those in `skip`: records being undone, whose own write leads there. */
	backRows(skip: ReadonlySet<number> = new Set()): DeletionRecord[] {
		return this.records.filter((r) => !skip.has(r.id) && this.state(r.id) === 'back');
	}

	/**
	 * How rows moved since `shown`: those that lost their Undo because the note changed (`off`) and those that got it back
	 * (`on`). A row that is new, being undone (`skip`), or only waiting for a newer one is not a move.
	 */
	moves(shown: ReadonlyMap<number, RowState>, skip: ReadonlySet<number> = new Set()): { off: DeletionRecord[]; on: DeletionRecord[] } {
		const off: DeletionRecord[] = [];
		const on: DeletionRecord[] = [];
		const dead = (x: RowState) => x === 'changed' || x === 'missing';
		for (const record of this.records) {
			const was = shown.get(record.id);
			const now = this.state(record.id);
			if (was === undefined || was === now || skip.has(record.id)) continue;
			if (was === 'live' && dead(now)) off.push(record);
			else if (dead(was) && now === 'live') on.push(record);
		}
		return { off, on };
	}

	/** The newest deletion that can be undone now, for the command; null when none. */
	newestLive(): DeletionRecord | null {
		return this.records.find((r) => this.state(r.id) === 'live') ?? null;
	}

	/** Follows a note that was renamed or moved, or a folder that holds it. */
	rename(from: string, to: string): void {
		const move = (path: string) => (path === from ? to : path.startsWith(from + '/') ? to + path.slice(from.length) : path);
		for (const record of this.records) record.path = move(record.path);
		for (const [path, note] of [...this.notes]) {
			if (move(path) !== path) {
				this.notes.delete(path);
				this.notes.set(move(path), note);
			}
		}
	}

	/** Removes and gives the deletion `id`, or the newest without one; null when it is gone. */
	take(id?: number): DeletionRecord | null {
		const found = id === undefined ? this.records[0] : this.records.find((r) => r.id === id);
		if (!found) return null;
		this.records = this.records.filter((r) => r !== found);
		if (!this.has(found.path)) this.notes.delete(found.path);
		return found;
	}
}
