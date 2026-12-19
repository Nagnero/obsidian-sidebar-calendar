import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DELETIONS_MAX, DeletionLog, undoText } from '../src/data/deletions';
import { deleteEntry } from '../src/data/parseSchedule';
import { DAY_LIST_STRINGS, MESSAGE_STRINGS } from '../src/i18n';

const RULES = { kinds: ['업무'], hiddenSubheading: 'To do', plainItems: true };
const DAY = '2026-10-20';

/** A note kept in memory, by its path. */
type Notes = Record<string, string>;

/** Deletes the entry on `line` of the note `path`, and logs it, as `removeEntry` does. */
function remove(log: DeletionLog, notes: Notes, line: number, title: string, path = 'a.md') {
	const before = notes[path] ?? '';
	const out = deleteEntry(before, DAY, RULES, line);
	assert.ok(out);
	notes[path] = out.text;
	const record = log.add({ path, title, day: DAY, before, after: out.text, removed: out.removed });
	assert.ok(record);
	return record;
}

/** What pressing Undo on the row `id` does (`undoDelete`): 'blocked', 'refused' (kept) or 'undone'. */
function undo(log: DeletionLog, notes: Notes, id: number): 'blocked' | 'refused' | 'undone' {
	const record = log.find(id);
	assert.ok(record);
	if (log.blockedBy(record.id)) return 'blocked';
	const next = undoText(record, notes[record.path] ?? '');
	if (next === null) {
		log.markRefused(record.id);
		return 'refused';
	}
	notes[record.path] = next;
	log.take(record.id);
	log.clearRefused(record.path);
	return 'undone';
}

const permutations = <T>(items: T[]): T[][] =>
	items.length <= 1 ? [items] : items.flatMap((item, i) => permutations([...items.slice(0, i), ...items.slice(i + 1)]).map((rest) => [item, ...rest]));

test('Undo writes the text from before the delete only while the note is exactly the text the delete left', () => {
	const notes: Notes = { 'a.md': '# 업무\n- [ ] A\n- [ ] B\n- [ ] C\n' };
	const base = notes['a.md'] ?? '';
	const b = remove(new DeletionLog(), notes, 2, 'B');
	assert.equal(undoText(b, notes['a.md'] ?? ''), base);
	assert.equal(undoText(b, '# 업무\n- [ ] A\n- [ ] C\n '), null, 'one more character');
	assert.equal(undoText(b, '# 업무\n- [ ] A\n- [ ] C'), null, 'one less');
	assert.equal(undoText(b, base), null, 'the note is already as it was before');
	assert.equal(undoText(b, ''), null);
	// Line breaks: an open note's editor reads \n, the file may hold \r\n; the text written keeps the current breaks.
	assert.equal(undoText({ before: 'a\nb\n', after: 'a\n' }, 'a\r\n'), 'a\r\nb\r\n');
	assert.equal(undoText({ before: 'a\r\nb\r\n', after: 'a\r\n' }, 'a\n'), 'a\nb\n');
	assert.equal(undoText({ before: 'a\r\nb\r\n', after: 'a\r\n' }, 'a\r\n'), 'a\r\nb\r\n', 'the same bytes: the text as it was');
});

test('three adjacent deletions: every order of pressing Undo leaves only valid notes, and newest first gives the original back', () => {
	const base = '# 업무\n- [ ] a1\n- [ ] b1\n- [ ] c1\n- [ ] d1\n- [ ] e1\n';
	for (const order of permutations([0, 1, 2])) {
		const log = new DeletionLog();
		const notes: Notes = { 'a.md': base };
		const valid = new Set<string>([base]);
		const records = [remove(log, notes, 2, 'b1'), remove(log, notes, 2, 'c1'), remove(log, notes, 2, 'd1')];
		for (const r of records) valid.add(r.after);
		const afterAll = notes['a.md'];
		assert.equal(afterAll, '# 업무\n- [ ] a1\n- [ ] e1\n');
		// Each press is tried until it works, as a user would: the others say "newer first" or are refused.
		const results: string[] = [];
		for (const i of order) {
			results.push(undo(log, notes, (records[i] as { id: number }).id));
			assert.ok(valid.has(notes['a.md'] ?? ''), `a valid note after ${results.join(',')}: ${JSON.stringify(notes['a.md'])}`);
		}
		const newestFirst = order.join() === '2,1,0';
		if (newestFirst) assert.equal(notes['a.md'], base, 'the original byte for byte');
		// Pressing again, newest first, always finishes the job.
		for (const r of [...records].reverse()) if (log.find(r.id)) assert.equal(undo(log, notes, r.id), 'undone');
		assert.equal(notes['a.md'], base, `after finishing newest first (first presses ${order.join()})`);
		assert.equal(log.list().length, 0);
	}
});

test('an older deletion of a note waits for the newer one: no Undo is offered, and the wrong press writes nothing', () => {
	const log = new DeletionLog();
	const notes: Notes = { 'a.md': '# 업무\n- [ ] a1\n- [ ] b1\n- [ ] c1\n- [ ] d1\n' };
	const b = remove(log, notes, 2, 'b1');
	const c = remove(log, notes, 2, 'c1');
	assert.equal(log.blockedBy(b.id)?.id, c.id);
	assert.equal(log.blockedBy(c.id), null, 'the newest can be undone now');
	const text = notes['a.md'];
	assert.equal(undo(log, notes, b.id), 'blocked');
	assert.equal(notes['a.md'], text, 'nothing written');
	assert.equal(log.find(b.id)?.refused, false, 'blocked is not refused');
	assert.equal(undo(log, notes, c.id), 'undone');
	assert.equal(log.blockedBy(b.id), null, 'now b1 can go');
	assert.equal(undo(log, notes, b.id), 'undone');
	assert.equal(notes['a.md'], '# 업무\n- [ ] a1\n- [ ] b1\n- [ ] c1\n- [ ] d1\n');
});

test('repeated lines never make Undo claim a deletion is back, and every one goes back to its own place', () => {
	// N1: the last of "A B C A B C", whose lines also occur earlier in the note.
	const same = '# 업무\n- [ ] A\n- [ ] B\n- [ ] C\n- [ ] A\n- [ ] B\n- [ ] C\n';
	for (const text of [same, same.trimEnd(), '# 업무\r\n- [ ] A\r\n- [ ] B\r\n- [ ] C\r\n- [ ] A\r\n- [ ] B\r\n- [ ] C\r\n']) {
		for (let line = 1; line <= 6; line++) {
			const log = new DeletionLog();
			const notes: Notes = { 'a.md': text };
			const r = remove(log, notes, line, `line ${line}`);
			assert.notEqual(notes['a.md'], text);
			assert.equal(undo(log, notes, r.id), 'undone');
			assert.equal(notes['a.md'], text, `line ${line} of ${JSON.stringify(text)} back byte for byte`);
		}
	}
	// R-B: identical entries, from Copy to the same day.
	for (const count of [4, 6]) {
		const water = '# 업무\n' + '- [ ] 물 마시기\n'.repeat(count);
		for (let line = 1; line <= count; line++) {
			const log = new DeletionLog();
			const notes: Notes = { 'a.md': water };
			const r = remove(log, notes, line, '물 마시기');
			assert.equal((notes['a.md'] ?? '').split('\n').length, water.split('\n').length - 1);
			assert.equal(undo(log, notes, r.id), 'undone');
			assert.equal(notes['a.md'], water);
		}
	}
	// A tail that repeats, as in `a x a x a`.
	const tail = '# 업무\n- [ ] a\n- [ ] x\n- [ ] a\n- [ ] x\n- [ ] a\n';
	const log = new DeletionLog();
	const notes: Notes = { 'a.md': tail };
	const r = remove(log, notes, 5, 'a');
	assert.equal(undo(log, notes, r.id), 'undone');
	assert.equal(notes['a.md'], tail);
});

test('Ctrl+Z in the editor after a delete: the row is refused and keeps its lines, and nothing is written twice', () => {
	const base = '# 업무\n- [ ] 가\n- [ ] 다\n';
	const log = new DeletionLog();
	const notes: Notes = { 'a.md': base };
	const r = remove(log, notes, 2, '다');
	notes['a.md'] = base; // the editor's own undo put the lines back
	assert.equal(undo(log, notes, r.id), 'refused');
	assert.equal(notes['a.md'], base, 'not written again');
	assert.equal(log.find(r.id)?.refused, true);
	assert.equal(log.find(r.id)?.removed, '- [ ] 다\n', 'the lines are kept for Copy lines');
	assert.equal(undo(log, notes, r.id), 'refused', 'and again');
	assert.equal(notes['a.md'], base);
	assert.equal(log.list().length, 1, 'it leaves only when dismissed');
	assert.equal(log.take(r.id)?.id, r.id);
});

test('a neighbour edited, or anything else in the note, refuses; the row stays and works again once the note is as the delete left it', () => {
	const log = new DeletionLog();
	const notes: Notes = { 'a.md': '# 업무\n- [ ] 앞\n- [ ] 가운데\n- [ ] 뒤\n' };
	const r = remove(log, notes, 2, '가운데');
	const left = notes['a.md'] ?? '';
	for (const edited of [left.replace('앞', '앞 수정'), left.replace('뒤', '뒤 수정'), '메모\n' + left, left + '- [ ] 새\n', left.replace('# 업무', '# 업무 목록')]) {
		notes['a.md'] = edited;
		assert.equal(undo(log, notes, r.id), 'refused');
		assert.equal(notes['a.md'], edited, 'nothing written');
		assert.equal(log.list().length, 1);
	}
	assert.equal(log.find(r.id)?.refused, true);
	notes['a.md'] = left;
	assert.equal(undo(log, notes, r.id), 'undone');
	assert.equal(notes['a.md'], '# 업무\n- [ ] 앞\n- [ ] 가운데\n- [ ] 뒤\n');
	assert.equal(log.find(r.id), null);
});

test('deletions of different notes do not wait for each other', () => {
	const log = new DeletionLog();
	const notes: Notes = { 'a.md': '# 업무\n- [ ] A1\n- [ ] A2\n', 'b.md': '# 업무\n- [ ] B1\n- [ ] B2\n' };
	const a = remove(log, notes, 1, 'A1', 'a.md');
	const b = remove(log, notes, 1, 'B1', 'b.md');
	assert.equal(log.blockedBy(a.id), null, 'b.md is another note');
	assert.equal(undo(log, notes, a.id), 'undone');
	assert.equal(notes['a.md'], '# 업무\n- [ ] A1\n- [ ] A2\n');
	assert.equal(notes['b.md'], '# 업무\n- [ ] B2\n', 'untouched');
	assert.equal(undo(log, notes, b.id), 'undone');
	assert.equal(notes['b.md'], '# 업무\n- [ ] B1\n- [ ] B2\n');
	// A refusal in one note does not hold up the other.
	const x = remove(log, notes, 1, 'A1', 'a.md');
	const y = remove(log, notes, 1, 'B1', 'b.md');
	notes['a.md'] = 'changed';
	assert.equal(undo(log, notes, x.id), 'refused');
	assert.equal(undo(log, notes, y.id), 'undone');
});

test('a renamed or moved note is followed, a folder rename too; without the rename the Undo has no note to write', () => {
	const log = new DeletionLog();
	const notes: Notes = { 'Daily/2026-12-21.md': '# 업무\n- [ ] 가\n- [ ] 나\n' };
	const r = remove(log, notes, 2, '나', 'Daily/2026-12-21.md');
	log.rename('Daily/2026-12-21.md', 'Archive/2026-12-21.md');
	notes['Archive/2026-12-21.md'] = notes['Daily/2026-12-21.md'] ?? '';
	delete notes['Daily/2026-12-21.md'];
	assert.equal(log.find(r.id)?.path, 'Archive/2026-12-21.md');
	assert.equal(undo(log, notes, r.id), 'undone');
	assert.equal(notes['Archive/2026-12-21.md'], '# 업무\n- [ ] 가\n- [ ] 나\n');
	// A folder renamed: the notes inside follow; a folder named alike does not.
	const other: Notes = { 'Daily/a.md': '# 업무\n- [ ] 가\n- [ ] 나\n', 'Daily2/a.md': '# 업무\n- [ ] 가\n- [ ] 나\n' };
	const one = remove(log, other, 2, '나', 'Daily/a.md');
	const two = remove(log, other, 2, '나', 'Daily2/a.md');
	log.rename('Daily', 'Old');
	assert.equal(log.find(one.id)?.path, 'Old/a.md');
	assert.equal(log.find(two.id)?.path, 'Daily2/a.md');
	// A note nobody renamed through Obsidian is simply not there: the text read is empty, which is no match.
	assert.equal(undoText(one, ''), null);
});

test('the log holds a fixed number and never drops one to make room: a further delete waits for an Undo or a dismiss', () => {
	const log = new DeletionLog();
	const notes: Notes = { 'a.md': '# 업무\n' + Array.from({ length: DELETIONS_MAX + 2 }, (_, i) => `- [ ] ${i}\n`).join('') };
	const first = remove(log, notes, 1, '0');
	log.markRefused(first.id);
	for (let i = 1; i < DELETIONS_MAX; i++) remove(log, notes, 1, String(i));
	assert.equal(log.full, true);
	assert.equal(log.list().length, DELETIONS_MAX);
	assert.equal(log.add({ path: 'a.md', title: 'x', day: DAY, before: 'a', after: 'b', removed: 'c' }), null, 'refused, not made at the oldest one\'s cost');
	assert.equal(log.list().length, DELETIONS_MAX);
	assert.equal(log.find(first.id)?.refused, true, 'the oldest, refused, is still there with its lines');
	assert.equal(log.take(first.id)?.id, first.id);
	assert.equal(log.full, false);
	assert.ok(log.add({ path: 'a.md', title: 'y', day: DAY, before: 'a', after: 'b', removed: 'c' }));
	assert.deepEqual(new Set(log.list().map((r) => r.id)).size, DELETIONS_MAX);
});

test('the rows and notices say plainly what happened, in both languages', () => {
	for (const lang of ['en', 'ko'] as const) {
		const words = DAY_LIST_STRINGS[lang];
		const messages = MESSAGE_STRINGS[lang];
		assert.match(words.deleted('회의', 'Mon, Dec 21'), /회의.*Mon, Dec 21/);
		assert.match(words.undoLabel('회의'), /회의/);
		assert.match(words.dismissLabel('회의'), /회의/);
		assert.notEqual(words.undoLabel('회의'), words.dismissLabel('회의'));
		assert.notEqual(words.notPutBack, words.undoNewerFirst);
		assert.match(messages.cannotUndo('x'), /Ctrl\+Z/);
		assert.match(messages.undoNewerFirst('x'), /x/);
		assert.match(messages.deletionsFull(DELETIONS_MAX), new RegExp(String(DELETIONS_MAX)));
		assert.doesNotMatch(messages.kindChanged('x', '개인'), /#/, 'no Markdown in a notice');
	}
});
