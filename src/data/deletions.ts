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
 * One change of one note, kept small: the span of the text that changed, and a hash of the note's
 * text right before and right after it. Undo is strict: it writes only into a note whose text is
 * exactly the one the change left (`undoText`), and proves the result is exactly the text from
 * before. No place is searched for, so lines never land in a wrong spot or twice.
 */
export interface NoteChange {
	/** The note's path; follows the note when it is renamed or moved (`DeletionLog.rename`). */
	path: string;
	/** Where in the note (its line breaks as `\n`) the span starts, what it held before, and how long it is since. */
	offset: number;
	removed: string;
	added: number;
	before: TextHash;
	after: TextHash;
}

/**
 * An entry's lines taken out of a note: deleted, or moved into another note, whose own change is
 * then `target`. The fields of `NoteChange` are those of the note the lines were taken out of.
 */
export interface DeletionRecord extends NoteChange {
	/** Tells this record from every other, so each Undo control restores the one it names. */
	id: number;
	title: string;
	/** The entry's first day in the note it was taken out of. */
	day: DayKey;
	/** Its 0-based line in that note from before, where an Undo puts it back. */
	line: number;
	/** The entry's lines as they were in that note, for Copy lines. */
	lines: string;
	/** For a move, the change of the note the entry went into, and its first and last day there. */
	target: (NoteChange & { start: DayKey; end: DayKey }) | null;
}

/** The changes a record undoes. The note that gets the lines back is first: were the second write to fail, the entry is in both notes, not in neither. */
export function changesOf(record: DeletionRecord): NoteChange[] {
	return record.target ? [record, record.target] : [record];
}

/** The span in which `after` differs from `before`, both with their line breaks as `\n`. */
function changeOf(path: string, beforeText: string, afterText: string): NoteChange {
	const before = normal(beforeText);
	const after = normal(afterText);
	const shorter = Math.min(before.length, after.length);
	let from = 0;
	while (from < shorter && before[from] === after[from]) from++;
	let tail = 0;
	while (tail < shorter - from && before[before.length - 1 - tail] === after[after.length - 1 - tail]) tail++;
	return { path, offset: from, removed: before.slice(from, before.length - tail), added: after.length - tail - from, before: hashText(before), after: hashText(after) };
}

/** How many times the whole lines `block` are in `text`. */
function countLines(text: string, block: string): number {
	const lines = `\n${normal(text)}\n`;
	const wanted = `\n${normal(block)}\n`;
	let count = 0;
	// The break after one is also the break before the next.
	for (let at = lines.indexOf(wanted); at >= 0; at = lines.indexOf(wanted, at + wanted.length - 1)) count++;
	return count;
}

/**
 * Where a moved entry is, as far as one of its two notes tells: still or again `in` it, `out` of it
 * (as the move took it, or as Ctrl+Z took it back), or carried on `elsewhere` by a later move or
 * delete made with the calendar. A note can look exactly as if the move had been undone in it when
 * the entry was in truth moved on, and only this tells the two apart.
 */
interface Whereabouts {
	at: 'in' | 'out' | 'elsewhere';
	/** The entry's lines as this note has or had them, and how many of them it holds without the entry (a repeated line). */
	lines: string;
	others: number;
	/** Whether the note has these lines at all now, be they the entry or its double. */
	seen: boolean;
	/** Texts this note had before the entry came, each made into the next only by moves that added others: whatever form it took since, it is in none of them. */
	without: TextHash[];
	/** The later moves that carried the entry on from here, as long as it may be where they put it; `carried` once one left the log like that. */
	carriers: number[];
	carried: boolean;
}

/**
 * How many deletions and moves are kept. A record holds a few hundred bytes, so this is generous: past it the
 * oldest record that can no longer be undone goes, else the oldest, and its lines are offered first
 * (`DeletionLog.add` gives it back). Delete is never refused.
 */
export const DELETIONS_MAX = 100;

/**
 * The text to write to undo a change when the note is now `current`: the span as it was, only if
 * `current` is exactly the text the change left (its hash and length), and only if the result is
 * exactly the text from before it (hash and length again); else null and nothing is to
 * be written. A note with `\r\n` line breaks gets them back; a note that mixes both kinds is not touched.
 */
export function undoText(change: Omit<NoteChange, 'path'>, current: string): string | null {
	const style = lineBreaks(current);
	if (style === 'mixed') return null;
	const flat = normal(current);
	if (!same(hashText(flat), change.after)) return null;
	const next = flat.slice(0, change.offset) + change.removed + flat.slice(change.offset + change.added);
	if (!same(hashText(next), change.before)) return null;
	return style === 'crlf' ? next.replace(/\n/g, '\r\n') : next;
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
 * What a row can do now, from its note as it is now, or for a move from both of them:
 * - `live`: Undo works. The note is exactly as the delete left it; of a move's two notes at least one
 *   is, and the other may be back as it was before the move (Ctrl+Z there), so Undo does the rest.
 * - `blocked`: a newer record that touches one of its notes can be undone, and has to be first.
 * - `changed`: a note is neither (edited since, or a newer record was dismissed, or a mix of line breaks).
 * - `missing`: a note is not found (renamed or deleted outside Obsidian).
 * - `back`: every note is exactly the text from before (Ctrl+Z); there is nothing to undo.
 */
export type RowState = 'live' | 'blocked' | 'changed' | 'missing' | 'back';

/** A moved entry that is in neither of its two notes now, or in both, as after a Ctrl+Z in one of them. */
export type MoveTrouble = 'neither' | 'both';

/** What a note holds for one change of it: as the change left it, back as it was before, or something else. */
type NoteState = 'left' | 'back' | 'changed' | 'missing';

interface KnownNote {
	hash: TextHash;
	mixed: boolean;
}

/**
 * The deletions and moves that can still be undone, newest first, kept until undone or dismissed, up to
 * `DELETIONS_MAX`; the log is not kept across a reload of the plugin. It also keeps what it was told
 * of each note's current text (`noteChanged`), so every row's state (`state`) is known without reading the
 * note, and is recomputed whenever a note changes or a row leaves. In one note they are undone newest first. Records
 * that share no note do not depend on each other.
 */
export class DeletionLog {
	private records: DeletionRecord[] = [];
	/**
	 * The moves whose row has left because both notes are back as they were before. They are still
	 * watched: Ctrl+Z in a note that Undo wrote to takes its half back again, and then the entry would
	 * be in neither note, or in both, with nothing to say so. Their row returns if that happens.
	 */
	private closed = new Set<number>();
	/** The closed moves after which an earlier one of the same entry was undone too; see `reopen`. */
	private spent = new Set<number>();
	/**
	 * The moves whose row has had its time (`settle`): it is there for the move just made. They are
	 * still watched and can still be undone, and the row is back while their entry is in neither of
	 * its notes, or in both.
	 */
	private settled = new Set<number>();
	/** The records whose row has the keyboard focus, which it would throw elsewhere by leaving. */
	private held: ReadonlySet<number> = new Set();
	/** Those of `settled` that were dismissed: they leave with the focus on them, which was on their button. */
	private dismissed = new Set<number>();
	private notes = new Map<string, KnownNote>();
	/** For each move, where its entry is by the note it left and by the note it went into. */
	private whereabouts = new Map<number, [Whereabouts, Whereabouts]>();
	/** What `takingOut` last found the entry carried off from, for the record of the move that does it. */
	private taking: Whereabouts[] = [];
	private next = 1;

	/**
	 * Adds a deletion, newest first: `before` and `after` are the note's text around the delete, `offset` where its lines were
	 * cut from `before`. Past `DELETIONS_MAX` a record is dropped (see `push`) and given back, for its lines to be offered.
	 */
	add(deleted: { path: string; title: string; day: DayKey; before: string; after: string; offset: number; removed: string }): { record: DeletionRecord; dropped: DeletionRecord | null } {
		const removed = normal(deleted.removed);
		const offset = normal(deleted.before.slice(0, deleted.offset)).length;
		// The last entry of a note without a final line break took the break before it along.
		const above = normal(deleted.before).slice(0, offset + (removed.startsWith('\n') ? 1 : 0));
		const record: DeletionRecord = {
			id: this.next++,
			path: deleted.path,
			title: deleted.title,
			day: deleted.day,
			line: above.split('\n').length - 1,
			offset,
			removed,
			added: 0,
			before: hashText(deleted.before),
			after: hashText(deleted.after),
			lines: removed.replace(/^\n/, ''),
			target: null,
		};
		this.taking = [];
		return this.push(record, [[deleted.path, deleted.after]]);
	}

	/**
	 * Adds a move, newest first: the text of the note the entry left (`source`) and of the one it went
	 * into (`target`) around it, and its lines as each of them has them. `source.now` is what the first
	 * has instead of `after` when it could not be written, which leaves the entry in both. The rows of
	 * the moves before it leave. Drops a record as `add` does.
	 */
	addMove(moved: {
		title: string;
		day: DayKey;
		source: { path: string; before: string; after: string; lines: string; line: number; now?: string };
		target: { path: string; before: string; after: string; lines: string; start: DayKey; end: DayKey };
	}): { record: DeletionRecord; dropped: DeletionRecord | null } {
		const { source, target } = moved;
		const record: DeletionRecord = {
			...changeOf(source.path, source.before, source.after),
			id: this.next++,
			title: moved.title,
			day: moved.day,
			line: source.line,
			lines: `${source.lines}\n`,
			target: { ...changeOf(target.path, target.before, target.after), start: target.start, end: target.end },
		};
		this.whereabouts.set(record.id, [
			{ at: 'out', lines: source.lines, others: countLines(source.after, source.lines), seen: false, without: [], carriers: [], carried: false },
			{ at: 'in', lines: target.lines, others: countLines(target.before, target.lines), seen: true, without: this.textsBefore(target.path, hashText(target.before)), carriers: [], carried: false },
		]);
		for (const where of this.taking) where.carriers.push(record.id);
		this.taking = [];
		this.settle();
		return this.push(record, [[source.path, source.now ?? source.after], [target.path, target.after]]);
	}

	/**
	 * Puts `record` first. Past the cap the oldest move without a row goes, so that moves never push out
	 * the row of a deletion; else the oldest record that cannot be undone now, else the
	 * oldest; one whose entry is in neither note, and so nowhere else, only when there is no other.
	 * It is given back only if its lines may be nowhere else: those of a move are in a note.
	 */
	private push(record: DeletionRecord, notes: [string, string][]): { record: DeletionRecord; dropped: DeletionRecord | null } {
		this.records = [record, ...this.records];
		for (const [path, text] of notes) this.noteChanged(path, text);
		let dropped: DeletionRecord | null = null;
		const finished = this.records.filter((r) => this.closed.has(r.id)).pop() ?? this.records.filter((r) => !this.shows(r)).pop();
		if (this.records.length > DELETIONS_MAX && finished) {
			this.forget(finished.id);
		} else if (this.records.length > DELETIONS_MAX) {
			const old = this.records.filter((r) => r !== record).reverse();
			const kept = old.filter((r) => this.trouble(r.id) !== 'neither');
			const states = this.states();
			dropped = kept.find((r) => ['changed', 'missing'].includes(states.get(r.id) ?? '')) ?? kept[0] ?? old[0] ?? null;
			const elsewhere = dropped?.target && kept.includes(dropped);
			if (dropped) this.take(dropped.id);
			if (elsewhere) dropped = null;
		}
		return { record, dropped };
	}

	/** The records that have a row, newest first: every deletion, the move just made, and each move whose entry is in neither of its notes, or in both. */
	list(): readonly DeletionRecord[] {
		return this.records.filter((r) => this.shows(r));
	}

	private shows({ id }: DeletionRecord): boolean {
		return !this.closed.has(id) && (!this.settled.has(id) || (this.held.has(id) && !this.dismissed.has(id)) || this.trouble(id) !== null);
	}

	/**
	 * Ends the time of every move's row, as another day is selected or another entry moved. One whose
	 * entry is not in just the note it was moved to keeps it until that is resolved; so does one with
	 * a note that is not found.
	 */
	settle(): void {
		const states = this.states();
		for (const { id, target } of this.records) if (target && states.get(id) !== 'missing') this.settled.add(id);
	}

	/** Keeps the rows of `ids`, and no others, past their time. */
	hold(ids: ReadonlySet<number>): void {
		this.held = ids;
	}

	/** The record `id`, or the newest without one, left in the log; null when it is gone. */
	find(id?: number): DeletionRecord | null {
		return (id === undefined ? this.list()[0] : this.records.find((r) => r.id === id)) ?? null;
	}

	/** Whether any record is kept of the note `path`. */
	has(path: string): boolean {
		return this.records.some((r) => changesOf(r).some((change) => change.path === path));
	}

	/** Tells the log the note `path` now has `text` (null: it is gone). Rows are recomputed from it. */
	noteChanged(path: string, text: string | null): void {
		if (text === null) {
			this.notes.delete(path);
			return;
		}
		const hash = hashText(text);
		this.notes.set(path, { hash, mixed: lineBreaks(text) === 'mixed' });
		this.eachEntryOf(path, (where, holding, lacking) => {
			const count = countLines(text, where.lines);
			where.seen = count > 0;
			if (same(hash, holding) || count > where.others) where.at = 'in';
			// Else as it was: an entry that is only retitled or edited since is not gone.
			else if ((same(hash, lacking) || where.without.some((text) => same(hash, text))) && where.at === 'in') where.at = 'out';
		});
	}

	/**
	 * Goes back to watching the closed moves that are not undone any more as it does the others: by Ctrl+Z in a note that Undo
	 * wrote to, or because the move that had taken the entry back by hand was undone in its turn. Not
	 * to be asked while an edit is half written.
	 *
	 * Once an earlier move of the entry is undone as well, the notes hold texts from before both, in which the
	 * later one can look just made. That one goes for good, or undone moves would bring each other
	 * back for ever. Only an entry in neither note, not even as a double, brings its row back all the same.
	 */
	reopen(): void {
		if (this.closed.size === 0) return;
		const states = this.states();
		for (const id of [...this.closed]) {
			const doubled = this.spent.has(id) && (this.whereabouts.get(id)?.some((where) => where.seen) ?? false);
			const lost = this.trouble(id) === 'neither' && !doubled;
			if (!lost && states.get(id) !== 'live') continue;
			if (!lost && this.spent.has(id)) {
				this.forget(id);
				continue;
			}
			this.closed.delete(id);
			this.spent.delete(id);
			// Not the move just made: it has a row only if something is amiss.
			this.settled.add(id);
		}
	}

	/**
	 * Tells the log that a move or delete made with the calendar is about to leave the note `path` with
	 * the text `after`. A moved entry that is no longer in it then went along (`Whereabouts`). It has
	 * to be told before the write: the note's own events come with the write, ahead of the new record.
	 */
	takingOut(path: string, after: string): void {
		this.taking = [];
		this.eachEntryOf(path, (where) => {
			if (where.at !== 'in' || countLines(after, where.lines) > where.others) return;
			where.at = 'elsewhere';
			this.taking.push(where);
		});
	}

	/** Whether the entry is out of a note because it was carried on, not because it was taken back there. */
	private carriedOn(where: Whereabouts | undefined): boolean {
		return where !== undefined && (where.at === 'elsewhere' || where.carried || where.carriers.some((id) => this.whereabouts.get(id)?.[1].at === 'in'));
	}

	/** Whether the entry of the move `id`, no longer where that put it, is back in a third note, one that an earlier move of it knows of. */
	private foundElsewhere(id: number): boolean {
		const own = this.find(id);
		return own !== null && this.whereabouts.get(id)?.[1].at === 'out' && this.heldBefore(id, changesOf(own).map((change) => change.path));
	}

	private heldBefore(id: number, except: readonly string[]): boolean {
		return this.records.some((record) => {
			const sides = this.whereabouts.get(record.id);
			if (!sides?.some((side) => side.carriers.includes(id))) return false;
			return changesOf(record).some((change, i) => sides[i]?.at === 'in' && !except.includes(change.path)) || this.heldBefore(record.id, except);
		});
	}

	/** Calls `act` for each move's note at `path`, with that note's text when it holds the entry and when it does not. */
	private eachEntryOf(path: string, act: (where: Whereabouts, holding: TextHash, lacking: TextHash) => void): void {
		for (const record of this.records) {
			const where = this.whereabouts.get(record.id);
			if (!where || !record.target) continue;
			if (record.path === path) act(where[0], record.before, record.after);
			if (record.target.path === path) act(where[1], record.target.after, record.target.before);
		}
	}

	private lost(id: number): boolean {
		const where = this.whereabouts.get(id);
		return where !== undefined && where.every((side) => side.at === 'out' && !this.carriedOn(side)) && !this.foundElsewhere(id);
	}

	/** The moves that carried the entry of `id` on, one after the other. */
	private movesAfter(id: number, seen = new Set<number>()): number[] {
		for (const later of (this.whereabouts.get(id) ?? []).flatMap((side) => side.carriers)) {
			if (seen.has(later)) continue;
			seen.add(later);
			this.movesAfter(later, seen);
		}
		return [...seen];
	}

	/** Whether the moved entry of `id` is in neither of its notes now, or in both; null when all is well, and for a deletion. */
	trouble(id: number): MoveTrouble | null {
		const record = this.find(id);
		const where = this.whereabouts.get(id);
		if (!record?.target || !where) return null;
		// Of several moves of one entry the last tells of it.
		if (this.lost(id)) return this.movesAfter(id).some((later) => this.lost(later)) ? null : 'neither';
		const source = this.notes.get(record.path);
		// Only a note exactly as before the move: lines that came back to an edited one were put there on purpose.
		return source && same(source.hash, record.before) && where[1].at === 'in' ? 'both' : null;
	}

	/** What the row `id` can do now; see `RowState`. */
	state(id: number): RowState {
		return this.states().get(id) ?? 'changed';
	}

	/** Which of the notes of the record `id` are as it left them: those its Undo writes to. */
	toUndo(id: number): NoteChange[] {
		const record = this.find(id);
		return record ? changesOf(record).filter((change) => this.noteState(record, change, this.notes.get(change.path)) === 'left') : [];
	}

	/** The texts the note `path` had before `text`, as far back as only moves into it lie between them: undoing those takes entries out, and brings none. */
	private textsBefore(path: string, text: TextHash): TextHash[] {
		const texts: TextHash[] = [];
		for (const record of this.records) {
			const into = record.target?.path === path ? record.target : null;
			if (!into && record.path === path && same(record.after, text)) break;
			if (!into || !same(into.after, text)) continue;
			text = into.before;
			texts.push(text);
		}
		return texts;
	}

	private noteState(record: DeletionRecord, change: NoteChange, note: KnownNote | undefined): NoteState {
		if (!note) return 'missing';
		const where = this.whereabouts.get(record.id)?.[change === record ? 0 : 1];
		const left = same(note.hash, change.after);
		// Further back than before the move, but surely without the entry: nothing to undo here either.
		const without = !left && where?.at === 'out' && where.without.some((text) => same(note.hash, text));
		if (!left && !without && !same(note.hash, change.before)) return 'changed';
		// Without the entry because it was carried on, not because it was taken back.
		if (left === (change === record) && this.carriedOn(where)) return 'changed';
		// To put it back here as well would make a second one.
		if (left && change === record && this.foundElsewhere(record.id)) return 'changed';
		if (!left) return 'back';
		return note.mixed ? 'changed' : 'left';
	}

	/**
	 * Every row's state now, worked out from the newest on. While a newer record that touches the
	 * same note can be undone it has to go first, even one already half undone, whose Undo would find
	 * the note changed otherwise. An older one waits for it only if the note is one it can be undone
	 * in once the newer ones are; else its Undo is off, and is not promised. It need not wait where
	 * neither of the two would write.
	 */
	states(): Map<number, RowState> {
		return this.workedOut().states;
	}

	/** For each row that waits, the record to undo first: the newest of those it waits for, directly or by way of others. */
	undoFirst(): Map<number, DeletionRecord> {
		return this.workedOut().first;
	}

	private workedOut(): { states: Map<number, RowState>; first: Map<number, DeletionRecord> } {
		const states = new Map<number, RowState>();
		const first = new Map<number, DeletionRecord>();
		const undoable: DeletionRecord[] = [];
		for (const record of this.records) {
			const changes = changesOf(record);
			let next: DeletionRecord | null = null;
			const found = changes.map((change): NoteState => {
				let note = this.notes.get(change.path);
				const sharing: DeletionRecord[] = [];
				let writes = false;
				for (const newer of undoable) {
					for (const its of changesOf(newer)) {
						if (its.path !== change.path) continue;
						sharing.push(newer);
						if (!note || !same(note.hash, its.after)) continue;
						writes = true;
						note = { ...note, hash: its.before };
					}
				}
				const state = this.noteState(record, change, note);
				if (writes || state === 'left') {
					for (const newer of sharing) {
						const its = first.get(newer.id) ?? newer;
						if (!next || its.id > next.id) next = its;
					}
				}
				return state;
			});
			const waits = next as DeletionRecord | null;
			const back = changes.every((change) => {
				const note = this.notes.get(change.path);
				return note !== undefined && same(note.hash, change.before);
			});
			const state = back || (!waits && found.every((x) => x === 'back')) ? 'back' : found.includes('missing') ? 'missing' : found.includes('changed') ? 'changed' : waits ? 'blocked' : 'live';
			states.set(record.id, state);
			if (waits && state === 'blocked') first.set(record.id, waits);
			if (state === 'live' || state === 'blocked') undoable.push(record);
		}
		// In the order of the rows.
		return { states, first };
	}

	/** Whether some row's state differs from `shown`, the states last drawn (or a row came or went). */
	differs(shown: ReadonlyMap<number, RowState>): boolean {
		const rows = this.list();
		const states = this.states();
		return rows.length !== shown.size || rows.some(({ id }) => shown.get(id) !== states.get(id));
	}

	/** The records, with a row or without, whose notes are exactly the text from before, other than those in `skip`: records being undone, whose own write leads there. */
	backRows(skip: ReadonlySet<number> = new Set()): DeletionRecord[] {
		const states = this.states();
		return this.records.filter((r) => !this.closed.has(r.id) && !skip.has(r.id) && states.get(r.id) === 'back');
	}

	/**
	 * How rows moved since `shown`: those that lost their Undo because the note changed (`off`) and those that got it back
	 * (`on`). A row that is new, being undone (`skip`), or only waiting for a newer one is not a move.
	 */
	moves(shown: ReadonlyMap<number, RowState>, skip: ReadonlySet<number> = new Set()): { off: DeletionRecord[]; on: DeletionRecord[] } {
		const off: DeletionRecord[] = [];
		const on: DeletionRecord[] = [];
		const dead = (x: RowState) => x === 'changed' || x === 'missing';
		const states = this.states();
		for (const record of this.list()) {
			const was = shown.get(record.id);
			const now = states.get(record.id);
			if (was === undefined || now === undefined || was === now || skip.has(record.id)) continue;
			if (was === 'live' && dead(now)) off.push(record);
			else if (dead(was) && now === 'live') on.push(record);
		}
		return { off, on };
	}

	/** The newest record that can be undone now, for the command, a move whose row has left included; null when none. */
	newestLive(): DeletionRecord | null {
		const states = this.states();
		return this.records.find((r) => !this.closed.has(r.id) && states.get(r.id) === 'live') ?? null;
	}

	/** Follows a note that was renamed or moved, or a folder that holds it. */
	rename(from: string, to: string): void {
		const move = (path: string) => (path === from ? to : path.startsWith(from + '/') ? to + path.slice(from.length) : path);
		for (const change of this.records.flatMap(changesOf)) change.path = move(change.path);
		for (const [path, note] of [...this.notes]) {
			if (move(path) !== path) {
				this.notes.delete(path);
				this.notes.set(move(path), note);
			}
		}
	}

	/** Takes the row `id` away because its notes are back as they were before; a move is still watched (`closed`). */
	close(id: number): void {
		const record = this.find(id);
		if (!record?.target) {
			this.take(id);
			return;
		}
		for (const other of this.closed) if (other > id && this.find(other)?.title === record.title) this.spent.add(other);
		this.closed.add(id);
	}

	/**
	 * The person takes the row `id` away. A move with nothing amiss is watched on, as when its row
	 * leaves by itself; one whose warning the row shows has been seen, and that ends the watch, as it
	 * does for a deletion.
	 */
	dismiss(id: number): void {
		if (!this.find(id)?.target || this.trouble(id) !== null || this.state(id) === 'missing') {
			// The moves of the entry before it would tell of it next.
			if (this.trouble(id) === 'neither') {
				for (const [before, sides] of this.whereabouts) if (this.movesAfter(before).includes(id)) for (const side of sides) side.carried ||= side.carriers.length > 0;
			}
			this.take(id);
			return;
		}
		this.settled.add(id);
		this.dismissed.add(id);
	}

	/** Removes and gives the record `id`, or the newest without one; null when it is gone. */
	take(id?: number): DeletionRecord | null {
		const found = this.find(id);
		if (!found) return null;
		// Dismissed with its entry still where it put it: the moves before it are not undone by a note that looks so.
		if (this.whereabouts.get(found.id)?.[1].at === 'in') {
			for (const where of [...this.whereabouts.values()].flat()) if (where.carriers.includes(found.id)) where.carried = true;
		}
		return this.forget(found.id);
	}

	/** `take` for a record that has nothing more to say about where its entry is. */
	private forget(id: number): DeletionRecord | null {
		const found = this.find(id);
		if (!found) return null;
		this.records = this.records.filter((r) => r !== found);
		this.whereabouts.delete(found.id);
		this.closed.delete(found.id);
		this.spent.delete(found.id);
		this.settled.delete(found.id);
		this.dismissed.delete(found.id);
		for (const { path } of changesOf(found)) if (!this.has(path)) this.notes.delete(path);
		return found;
	}
}
