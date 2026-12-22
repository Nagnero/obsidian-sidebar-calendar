import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DELETIONS_MAX, DeletionLog, hashText, lineBreaks, restoredLine, undoText } from '../src/data/deletions';
import { deleteEntry } from '../src/data/parseSchedule';
import { DAY_LIST_STRINGS, MESSAGE_STRINGS } from '../src/i18n';

const RULES = { kinds: ['업무'], hiddenSubheading: 'To do', plainItems: true };
const DAY = '2026-10-20';

/** The notes of a vault in memory and the log, kept as the plugin keeps them: every write tells the log (`noteChanged`). */
class Vault {
	log = new DeletionLog();
	notes: Record<string, string> = {};
	back: string[] = [];

	constructor(notes: Record<string, string>) {
		for (const [path, text] of Object.entries(notes)) this.notes[path] = text;
	}

	/** A change to a note by anybody (the user, a sync, the editor's Ctrl+Z): as `modify` and `editor-change` report it. */
	write(path: string, text: string) {
		this.notes[path] = text;
		this.log.noteChanged(path, text);
		this.reconcile();
	}

	/** As `reconcileDeletions`: rows whose note is exactly as before the delete leave. */
	reconcile() {
		for (const record of [...this.log.list()]) {
			if (this.log.state(record.id) === 'back') {
				this.log.take(record.id);
				this.back.push(record.title);
			}
		}
	}

	/** Deletes the entry on `line` and logs it, as `removeEntry` does. */
	remove(line: number, title: string, path = 'a.md') {
		const before = this.notes[path] ?? '';
		const out = deleteEntry(before, DAY, RULES, line);
		assert.ok(out);
		this.notes[path] = out.text;
		const added = this.log.add({ path, title, day: DAY, before, after: out.text, offset: out.offset, removed: out.removed });
		return added;
	}

	/** Pressing Undo on the row `id` (`undoDelete`): 'undone', 'refused' (nothing written, the row stays), 'back' or 'off' (no button). */
	undo(id: number): 'undone' | 'refused' | 'back' | 'off' {
		const record = this.log.find(id);
		assert.ok(record);
		if (this.log.state(id) !== 'live') return 'off';
		const text = this.notes[record.path];
		const next = text === undefined ? null : undoText(record, text);
		if (next === null) return 'refused';
		this.write(record.path, next);
		this.log.take(id);
		return 'undone';
	}

	text(path = 'a.md') {
		return this.notes[path] ?? '';
	}
}

const permutations = <T>(items: T[]): T[][] =>
	items.length <= 1 ? [items] : items.flatMap((item, i) => permutations([...items.slice(0, i), ...items.slice(i + 1)]).map((rest) => [item, ...rest]));

test('the hash covers the text and its length, whichever line breaks it has', () => {
	assert.deepEqual(hashText('a\r\nb\r\n'), hashText('a\nb\n'));
	assert.notEqual(hashText('a\nb\n').h, hashText('a\nc\n').h);
	assert.notEqual(hashText('ab').n, hashText('abc').n);
	// Note-sized texts that differ in one character or in order do not collide.
	const seen = new Set<string>();
	for (let i = 0; i < 20000; i++) seen.add(hashText(`# 업무\n- [ ] ${i}\n- [ ] ${i * 7 % 1000}\n`).h);
	assert.equal(seen.size, 20000);
	assert.equal(hashText('ab\ncd').h === hashText('cd\nab').h, false);
	assert.equal(lineBreaks('a\nb'), 'lf');
	assert.equal(lineBreaks('a\r\nb'), 'crlf');
	assert.equal(lineBreaks('a\r\nb\nc'), 'mixed');
	assert.equal(lineBreaks('a\rb'), 'mixed');
	assert.equal(lineBreaks(''), 'lf');
});

test('Undo writes the lines at their offset only into the exact text the delete left, and proves the result is the text from before', () => {
	const v = new Vault({ 'a.md': '# 업무\n- [ ] A\n- [ ] B\n- [ ] C\n' });
	const base = v.text();
	const { record } = v.remove(2, 'B');
	assert.equal(record.removed, '- [ ] B\n');
	assert.equal(undoText(record, v.text()), base);
	for (const other of [v.text() + ' ', v.text().slice(0, -1), v.text().replace('C', 'D'), base, '', '# 업무\n- [ ] A\n- [ ] C\n\n']) assert.equal(undoText(record, other), null, JSON.stringify(other));
	// The result is checked too: a record whose offset is wrong writes nothing.
	assert.equal(undoText({ ...record, offset: record.offset + 1 }, v.text()), null);
	assert.equal(undoText({ ...record, removed: '- [ ] X\n' }, v.text()), null);
	// An edit of the same length is not the text the delete left.
	assert.equal(undoText(record, v.text().replace('A', 'Z')), null);
});

test('line breaks: a CRLF note comes back byte for byte, an editor that reads \\n works on it, a mixed note is left alone', () => {
	const crlf = '# 업무\r\n- [ ] A\r\n  - 안건\r\n- [ ] B\r\n- [ ] C';
	for (const line of [1, 3, 4]) {
		const v = new Vault({ 'a.md': crlf });
		const { record } = v.remove(line, 'x');
		assert.equal(undoText(record, v.text()), crlf, `line ${line}, as the file`);
		assert.equal(undoText(record, v.text().replace(/\r\n/g, '\n')), crlf.replace(/\r\n/g, '\n'), `line ${line}, as the editor reads it`);
	}
	const v = new Vault({ 'a.md': '# 업무\n- [ ] A\n- [ ] B\n' });
	const { record } = v.remove(1, 'A');
	assert.equal(undoText(record, '# 업무\r\n- [ ] B\n'), null, 'mixed line breaks');
	v.log.noteChanged('a.md', '# 업무\r\n- [ ] B\n');
	assert.equal(v.log.state(record.id), 'changed', 'and the row does not offer it');
});

test('three adjacent deletions: any order of presses writes only valid notes, and rows without Undo cannot be pressed', () => {
	const base = '# 업무\n- [ ] a1\n- [ ] b1\n- [ ] c1\n- [ ] d1\n- [ ] e1\n';
	for (const order of permutations([0, 1, 2])) {
		const v = new Vault({ 'a.md': base });
		const ids = [v.remove(2, 'b1').record.id, v.remove(2, 'c1').record.id, v.remove(2, 'd1').record.id];
		const valid = new Set([base, v.text()]);
		assert.deepEqual(ids.map((id) => v.log.state(id)), ['blocked', 'blocked', 'live']);
		for (const i of order) {
			const before = v.text();
			const result = v.undo(ids[i] as number);
			if (result === 'off') assert.equal(v.text(), before, 'no button, nothing written');
			valid.add(v.text());
			assert.ok(valid.has(v.text()));
		}
		for (const id of [...ids].reverse()) if (v.log.find(id)) assert.equal(v.undo(id), 'undone');
		assert.equal(v.text(), base);
		assert.equal(v.log.list().length, 0);
	}
});

test('repeated lines: every delete goes back to its own place, never "already back", never lost', () => {
	const same = '# 업무\n- [ ] A\n- [ ] B\n- [ ] C\n- [ ] A\n- [ ] B\n- [ ] C\n';
	for (const text of [same, same.trimEnd(), '# 업무\r\n- [ ] A\r\n- [ ] B\r\n- [ ] C\r\n- [ ] A\r\n- [ ] B\r\n- [ ] C\r\n']) {
		for (let line = 1; line <= 6; line++) {
			const v = new Vault({ 'a.md': text });
			const { record } = v.remove(line, `line ${line}`);
			assert.equal(v.log.state(record.id), 'live');
			assert.equal(v.undo(record.id), 'undone');
			assert.equal(v.text(), text, `line ${line} of ${JSON.stringify(text)}`);
		}
	}
	for (const count of [4, 6]) {
		const water = '# 업무\n' + '- [ ] 물 마시기\n'.repeat(count);
		for (let line = 1; line <= count; line++) {
			const v = new Vault({ 'a.md': water });
			const { record } = v.remove(line, '물 마시기');
			assert.equal(v.undo(record.id), 'undone');
			assert.equal(v.text(), water);
		}
	}
	const tail = '# 업무\n- [ ] a\n- [ ] x\n- [ ] a\n- [ ] x\n- [ ] a\n';
	const v = new Vault({ 'a.md': tail });
	assert.equal(v.undo(v.remove(5, 'a').record.id), 'undone');
	assert.equal(v.text(), tail);
});

test('deleting is never refused: eleven deletes all stay, all undoable newest first', () => {
	const entries = Array.from({ length: 12 }, (_, i) => `- [ ] e${i}\n`);
	const base = '# 업무\n' + entries.join('');
	const v = new Vault({ 'a.md': base });
	const ids: number[] = [];
	for (let i = 0; i < 11; i++) {
		const { record, dropped } = v.remove(1, `e${i}`);
		assert.equal(dropped, null);
		ids.push(record.id);
	}
	assert.equal(v.log.list().length, 11, 'none pushed out, none refused');
	for (const id of ids.reverse()) assert.equal(v.undo(id), 'undone');
	assert.equal(v.text(), base);
});

test('past the cap the oldest record that cannot be undone goes first, else the oldest, and it is handed back to offer its lines', () => {
	assert.ok(DELETIONS_MAX >= 50);
	const live = '# 업무\n' + Array.from({ length: DELETIONS_MAX + 5 }, (_, i) => `- [ ] n${i}\n`).join('');
	const v = new Vault({ 'live.md': live, 'dead.md': '# 업무\n- [ ] dead\n- [ ] keep\n' });
	const oldest = v.remove(1, 'n0', 'live.md').record;
	const dead = v.remove(1, 'dead', 'dead.md').record;
	v.write('dead.md', v.text('dead.md') + 'edited\n');
	assert.equal(v.log.state(dead.id), 'changed');
	for (let i = 1; i < DELETIONS_MAX - 1; i++) assert.equal(v.remove(1, `n${i}`, 'live.md').dropped, null);
	assert.equal(v.log.list().length, DELETIONS_MAX);
	const first = v.remove(1, `n${DELETIONS_MAX}`, 'live.md');
	assert.equal(first.dropped?.id, dead.id, 'the dead one, though it is not the oldest');
	assert.equal(first.dropped?.removed, '- [ ] dead\n', 'with its lines');
	assert.equal(v.log.find(oldest.id)?.id, oldest.id);
	const second = v.remove(1, `n${DELETIONS_MAX + 1}`, 'live.md');
	assert.equal(second.dropped?.id, oldest.id, 'no dead one: the oldest');
	assert.equal(v.log.list().length, DELETIONS_MAX);
	// A record still waiting for a newer one in its note is not dead: it is not dropped before one that is.
	assert.equal(v.log.state(v.log.list()[DELETIONS_MAX - 1]?.id ?? 0), 'blocked');
});

test('Ctrl+Z, or any way the note gets back to the text from before: the row leaves, nothing is written', () => {
	const base = '# 업무\n- [ ] 가\n- [ ] 나\n- [ ] 다\n';
	const v = new Vault({ 'a.md': base });
	const { record } = v.remove(2, '나');
	assert.equal(v.log.state(record.id), 'live');
	v.write('a.md', base); // the editor's Ctrl+Z
	assert.deepEqual(v.back, ['나'], 'told once');
	assert.equal(v.log.list().length, 0);
	assert.equal(v.text(), base, 'nothing written');
	// With a newer deletion of the same note: its Ctrl+Z makes the older one undoable again.
	const w = new Vault({ 'a.md': base });
	const older = w.remove(1, '가').record;
	const newer = w.remove(1, '나').record;
	assert.equal(w.log.state(older.id), 'blocked');
	w.write('a.md', '# 업무\n- [ ] 나\n- [ ] 다\n');
	assert.equal(w.log.state(older.id), 'live');
	assert.equal(w.log.find(newer.id), null);
	assert.equal(w.undo(older.id), 'undone');
	assert.equal(w.text(), base);
	// The same press when the log was not told yet: the lines are in, the hash of the note says so.
	assert.equal(undoText(record, base), null);
	assert.equal(hashText(base).h, record.before.h);
});

test('rows follow the note: edited, reverted, deleted and found again, and a dismissed newer row', () => {
	const v = new Vault({ 'a.md': '# 업무\n- [ ] 앞\n- [ ] 가운데\n- [ ] 뒤\n' });
	const { record } = v.remove(2, '가운데');
	const left = v.text();
	assert.equal(v.log.state(record.id), 'live');
	for (const edited of [left.replace('앞', '앞 수정'), left.replace('뒤', '뒤 수정'), '메모\n' + left, left + '- [ ] 새\n', left.replace('# 업무', '# 업무 목록'), left.replace('앞', '앞.')]) {
		v.write('a.md', edited);
		assert.equal(v.log.state(record.id), 'changed', JSON.stringify(edited));
		assert.equal(v.undo(record.id), 'off', 'no Undo is offered, so none is refused');
		assert.equal(record.removed, '- [ ] 가운데\n', 'Copy lines has its lines');
	}
	v.write('a.md', left);
	assert.equal(v.log.state(record.id), 'live', 'live again once the note is exactly as the delete left it');
	v.log.noteChanged('a.md', null);
	assert.equal(v.log.state(record.id), 'missing');
	v.write('a.md', left);
	assert.equal(v.log.state(record.id), 'live');
	// Dismiss the newer: the older one cannot be undone any more, and says so at once.
	const w = new Vault({ 'a.md': '# 업무\n- [ ] A\n- [ ] B\n- [ ] C\n' });
	const older = w.remove(1, 'A').record;
	const newer = w.remove(1, 'B').record;
	assert.equal(w.log.state(older.id), 'blocked');
	assert.equal(w.log.state(newer.id), 'live');
	w.log.take(newer.id);
	assert.equal(w.log.state(older.id), 'changed', 'no Undo button that would be refused');
	assert.equal(w.undo(older.id), 'off');
	assert.equal(older.removed, '- [ ] A\n');
});

test('deletions of different notes do not wait for each other; a rename and a folder rename are followed', () => {
	const v = new Vault({ 'Daily/a.md': '# 업무\n- [ ] A1\n- [ ] A2\n', 'Daily/b.md': '# 업무\n- [ ] B1\n- [ ] B2\n', 'Other/c.md': '# 업무\n- [ ] C1\n- [ ] C2\n' });
	const a = v.remove(1, 'A1', 'Daily/a.md').record;
	const b = v.remove(1, 'B1', 'Daily/b.md').record;
	const c = v.remove(1, 'C1', 'Other/c.md').record;
	assert.deepEqual([a, b, c].map((r) => v.log.state(r.id)), ['live', 'live', 'live']);
	assert.equal(v.undo(a.id), 'undone');
	assert.equal(v.text('Daily/a.md'), '# 업무\n- [ ] A1\n- [ ] A2\n');
	assert.equal(v.text('Daily/b.md'), '# 업무\n- [ ] B2\n');
	// Renames: the record and what the log knows of the note move together.
	v.log.rename('Daily', 'Old');
	v.notes['Old/b.md'] = v.text('Daily/b.md');
	assert.equal(v.log.find(b.id)?.path, 'Old/b.md');
	assert.equal(v.log.find(c.id)?.path, 'Other/c.md');
	assert.equal(v.log.state(b.id), 'live');
	assert.equal(v.undo(b.id), 'undone');
	assert.equal(v.text('Old/b.md'), '# 업무\n- [ ] B1\n- [ ] B2\n');
	v.log.rename('Other/c.md', 'Other/d.md');
	assert.equal(v.log.state(c.id), 'live');
	// A note renamed behind Obsidian's back is not found: the row says so.
	v.log.noteChanged('Other/d.md', null);
	assert.equal(v.log.state(c.id), 'missing');
});

test('the rows and notices say plainly what happened, in both languages', () => {
	for (const lang of ['en', 'ko'] as const) {
		const words = DAY_LIST_STRINGS[lang];
		const messages = MESSAGE_STRINGS[lang];
		assert.match(words.deleted('회의', 'Mon, Dec 21'), /회의.*Mon, Dec 21/);
		assert.match(words.undoLabel('회의'), /회의/);
		assert.match(words.dismissLabel('회의'), /회의/);
		assert.match(words.copyLinesLabel('회의'), /회의/);
		assert.equal(new Set([words.notPutBack, words.undoNewerFirst, words.noteMissing]).size, 3);
		assert.match(messages.cannotUndo('x'), /Ctrl\+Z/);
		assert.match(messages.alreadyBack('x'), /x/);
		assert.match(messages.undoDropped('x'), /x/);
		assert.match(messages.undoNewerFirst('x'), /x/);
		assert.doesNotMatch(messages.kindChanged('x', '개인'), /#/, 'no Markdown in a notice');
	}
});

test('a record being undone is not reported back by the note change its own write causes (the false "already back" notice)', () => {
	const v = new Vault({ 'a.md': '# 업무\n- [ ] 가\n- [ ] 나\n' });
	const { record } = v.remove(2, '나');
	// The write of the Undo reaches the editor before the record is taken: the note then equals the text from before.
	v.log.noteChanged('a.md', '# 업무\n- [ ] 가\n- [ ] 나\n');
	assert.equal(v.log.state(record.id), 'back');
	assert.deepEqual(v.log.backRows().map((r) => r.id), [record.id], 'a change by anybody else: reported');
	assert.deepEqual(v.log.backRows(new Set([record.id])), [], 'while it is being undone: not reported');
});

test('which rows lost or regained Undo since they were drawn, and none for a row that is new, undone, or only waiting', () => {
	const v = new Vault({ 'a.md': '# 업무\n- [ ] A\n- [ ] B\n- [ ] C\n', 'b.md': '# 업무\n- [ ] X\n- [ ] Y\n' });
	const older = v.remove(1, 'A').record;
	const newer = v.remove(1, 'B').record;
	const other = v.remove(1, 'X', 'b.md').record;
	let shown = v.log.states();
	assert.deepEqual([older, newer, other].map((r) => shown.get(r.id)), ['blocked', 'live', 'live']);
	assert.equal(v.log.differs(shown), false);
	assert.deepEqual(v.log.moves(shown), { off: [], on: [] });
	// A new record is no move.
	v.remove(1, 'Y', 'b.md');
	assert.equal(v.log.differs(shown), true, 'a row came');
	assert.deepEqual(v.log.moves(shown), { off: [], on: [] });
	shown = v.log.states();
	// The note a.md is edited: the newer row loses Undo (the older was never live), b.md's rows are untouched.
	v.write('a.md', v.text('a.md') + 'x\n');
	assert.equal(v.log.differs(shown), true);
	const moved = v.log.moves(shown);
	assert.deepEqual(moved.off.map((r) => r.title), ['B'], 'only the one that had an Undo');
	assert.deepEqual(moved.on, []);
	shown = v.log.states();
	assert.equal(v.log.differs(shown), false, 'another keystroke in the same state is no change: no redraw');
	v.write('a.md', v.text('a.md') + 'y\n');
	assert.equal(v.log.differs(shown), false);
	// Reverted: the newer row has its Undo back.
	v.write('a.md', '# 업무\n- [ ] C\n');
	const back = v.log.moves(shown);
	assert.deepEqual(back.on.map((r) => r.title), ['B']);
	assert.deepEqual(back.off, []);
	// A row being undone is not a move.
	assert.deepEqual(v.log.moves(shown, new Set([newer.id])), { off: [], on: [] });
});

test('the line an entry is back on, for the focus: a first, a middle and a last entry, with either line break', () => {
	for (const text of ['# 업무\n- [ ] A\n- [ ] B\n  - note\n- [ ] C\n', '# 업무\n- [ ] A\n- [ ] B\n- [ ] C', '# 업무\r\n- [ ] A\r\n- [ ] B\r\n- [ ] C']) {
		const lines = text.split(/\r?\n/);
		for (const title of ['A', 'B', 'C']) {
			const line = lines.indexOf(`- [ ] ${title}`);
			const out = deleteEntry(text, DAY, RULES, line);
			assert.ok(out);
			const { record } = new DeletionLog().add({ path: 'a.md', title, day: DAY, before: text, after: out.text, offset: out.offset, removed: out.removed });
			const back = undoText(record, out.text);
			assert.equal(back, text);
			assert.equal(restoredLine(record, text), line, `${title} in ${JSON.stringify(text)}`);
		}
	}
});
