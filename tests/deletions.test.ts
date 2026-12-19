import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DELETIONS_KEPT, DeletionLog } from '../src/data/deletions';
import { alreadyBack, changeEntryKind, convertEntry, deleteEntry, restoreEntry } from '../src/data/parseSchedule';
import { DAY_LIST_STRINGS, MESSAGE_STRINGS } from '../src/i18n';

const RULES = { kinds: ['업무'], hiddenSubheading: 'To do', plainItems: true };
const DAY = '2026-10-20';

/** Deletes the entry on `line` and logs it, as `removeEntry` does. */
function remove(log: DeletionLog, note: { text: string }, line: number, title: string) {
	const out = deleteEntry(note.text, DAY, RULES, line);
	assert.ok(out);
	note.text = out.text;
	return log.add({ path: 'a.md', title, day: DAY, lines: out.deleted });
}

test('each Undo restores the deletion it names, whatever was deleted after it', () => {
	const log = new DeletionLog();
	const note = { text: '# 업무\n- [ ] A\n- [ ] B\n- [ ] C\n' };
	const a = remove(log, note, 1, 'A');
	const b = remove(log, note, 1, 'B');
	// The newest deletion is B, but the control of A names A.
	const first = log.take(a.id);
	assert.equal(first?.title, 'A');
	assert.equal(restoreEntry(note.text, first?.lines ?? a.lines), '# 업무\n- [ ] A\n- [ ] C\n');
	assert.deepEqual(log.list().map((r) => r.title), ['B'], 'B is still offered, with its own control');
	assert.equal(log.take(a.id), null, 'one deletion is undone once');
	assert.equal(log.take(b.id)?.title, 'B');
	assert.equal(log.take(), null);
});

test('a second delete does not drop the first: the last deletions are kept, newest first, until pushed out', () => {
	const log = new DeletionLog();
	const note = { text: '# 업무\n- [ ] 1\n- [ ] 2\n- [ ] 3\n- [ ] 4\n- [ ] 5\n' };
	for (const title of ['1', '2', '3', '4']) remove(log, note, 1, title);
	assert.equal(DELETIONS_KEPT, 3);
	assert.deepEqual(log.list().map((r) => r.title), ['4', '3', '2'], 'the first fell off, after three newer ones');
	const [newest] = log.list();
	assert.equal(log.take()?.id, newest?.id, 'without an id the newest');
	assert.equal(log.list().length, 2);
	const ids = new Set(log.list().map((r) => r.id));
	assert.equal(ids.size, 2);
});

test('deletions of the same title in two notes stay apart by id, not by name', () => {
	const log = new DeletionLog();
	const one = remove(log, { text: '# 업무\n- [ ] 주간 회의\n' }, 1, '주간 회의');
	const two = remove(log, { text: '# 업무\n- [ ] 주간 회의\n' }, 1, '주간 회의');
	assert.notEqual(one.id, two.id);
	assert.equal(log.take(one.id), one);
	assert.equal(log.take(two.id), two);
});

test('the Undo row names the entry and its day, for the buttons too, in both languages', () => {
	for (const lang of ['en', 'ko'] as const) {
		const words = DAY_LIST_STRINGS[lang];
		assert.match(words.deleted('회의', 'Mon, Dec 21'), /회의.*Mon, Dec 21/);
		assert.match(words.undoLabel('회의'), /회의/);
		assert.match(words.dismissLabel('회의'), /회의/);
		assert.notEqual(words.undoLabel('회의'), words.dismissLabel('회의'));
		assert.doesNotMatch(MESSAGE_STRINGS[lang].kindChanged('x', '개인'), /#/, 'no Markdown in a notice');
		assert.match(MESSAGE_STRINGS[lang].cannotUndo('x'), /Ctrl\+Z/);
	}
});

test('an Undo that is refused leaves its deletion in the log, marked, and it can be undone once the newer one is back', () => {
	const log = new DeletionLog();
	const base = '# 업무\n- A\n- B\n- C\n- A\n- B\n- C\n';
	const note = { text: base };
	const older = remove(log, note, 2, 'B');
	const newer = remove(log, note, 2, 'C');
	// The older one first: the lines around its place are not the ones it saw, so no.
	assert.equal(restoreEntry(note.text, older.lines), null);
	log.markRefused(older.id);
	assert.equal(log.find(older.id)?.refused, true, 'the record stays and says it was refused');
	assert.equal(log.find(older.id)?.lines, older.lines, 'with its lines');
	assert.equal(log.list().length, 2);
	// The newer one is put back, then the older one finds its place again.
	const afterNewer = restoreEntry(note.text, newer.lines);
	assert.ok(afterNewer);
	log.take(newer.id);
	assert.equal(restoreEntry(afterNewer, older.lines), base, 'the whole note as it was');
	assert.equal(log.find(older.id)?.id, older.id, 'find does not remove');
});

test('lines already put back, as by Ctrl+Z, are never written twice, for the last entry of a note too', () => {
	for (const text of ['# 업무\n- [ ] 가\n- [ ] 다\n', '# 업무\n- [ ] 가\n- [ ] 다', '# 업무\r\n- [ ] 가\r\n- [ ] 다\r\n']) {
		const out = deleteEntry(text, DAY, RULES, 2);
		assert.ok(out);
		assert.equal(restoreEntry(text, out.deleted), null, 'the entry is where it was');
		assert.equal(alreadyBack(text, out.deleted), true, 'and the dialog can say so');
		assert.equal(restoreEntry(out.text, out.deleted), text, 'deleted, it goes back as it was');
		assert.equal(alreadyBack(out.text, out.deleted), false);
	}
	// The entry first in the note, and one in the middle that Ctrl+Z put back and a neighbour was then edited.
	const first = deleteEntry('- [ ] 가\n- [ ] 나\n', DAY, { ...RULES, kinds: [''] }, 0);
	assert.equal(first, null, 'not under a heading: no entry');
	const middle = '# 업무\n- [ ] 가\n- [ ] 나\n- [ ] 다\n';
	const mid = deleteEntry(middle, DAY, RULES, 2);
	assert.ok(mid);
	assert.equal(restoreEntry(middle.replace('가', '가 수정'), mid.deleted), null, 'put back, then the line before it was edited');
	// An entry added at the end after the delete does not stop the undo: the lines go back before it.
	const last = deleteEntry('# 업무\n- [ ] 가\n- [ ] 다\n', DAY, RULES, 2);
	assert.ok(last);
	assert.equal(restoreEntry(last.text + '- [ ] 새\n', last.deleted), '# 업무\n- [ ] 가\n- [ ] 다\n- [ ] 새\n');
	// Identical neighbouring lines are still restored where both sides meet.
	const same = '# 업무\n- [ ] x\n- [ ] x\n- [ ] y\n';
	const gone = deleteEntry(same, DAY, RULES, 2);
	assert.ok(gone);
	assert.equal(restoreEntry(gone.text, gone.deleted), same);
});

test('adjacent deletions undone oldest first: the one that cannot go back stays, and goes back once it can', () => {
	const log = new DeletionLog();
	const base = '# 업무\n- [ ] a1\n- [ ] b1\n- [ ] c1\n- [ ] d1\n';
	const note = { text: base };
	const b = remove(log, note, 2, 'b1');
	const c = remove(log, note, 2, 'c1');
	// b1 first: it goes back between a1 and d1. c1 then has b1 and d1 where its neighbours were, and is not guessed.
	const withB = restoreEntry(note.text, b.lines);
	assert.equal(withB, '# 업무\n- [ ] a1\n- [ ] b1\n- [ ] d1\n');
	log.take(b.id);
	assert.equal(restoreEntry(withB ?? '', c.lines), null, 'c1 could stand before or after b1');
	log.markRefused(c.id);
	assert.deepEqual(log.list().map((r) => [r.title, r.refused]), [['c1', true]], 'its record and lines are kept');
	assert.ok(log.find(c.id)?.lines.text.includes('c1'), 'for the Copy lines button');
	// The other way round gives the note back byte for byte.
	const again = { text: base };
	const log2 = new DeletionLog();
	const b2 = remove(log2, again, 2, 'b1');
	const c2 = remove(log2, again, 2, 'c1');
	const withC = restoreEntry(again.text, c2.lines);
	assert.equal(restoreEntry(withC ?? '', b2.lines), base);
});

test('an Undo finds its place when a neighbour was converted, recategorized or edited, and refuses when it is not certain', () => {
	const rules = { kinds: ['업무', '개인'], hiddenSubheading: 'To do', plainItems: true };
	const base = '# 업무\n- [ ] a0\n- [ ] a1\n- [ ] b1\n- [ ] c1\n- [ ] d1\n- [ ] e1\n\n# 개인\n';
	const out = deleteEntry(base, DAY, rules, 4);
	assert.ok(out);
	const goes = (text: string | null) => (text === null ? null : restoreEntry(text, out.deleted));
	const withC = (text: string) => text.replace('- [ ] b1\n', '- [ ] b1\n- [ ] c1\n');
	const toDo = convertEntry(out.text, DAY, rules, 3, true, 2);
	assert.ok(toDo);
	assert.equal(goes(toDo), toDo.replace('- [ ] a1\n', '- [ ] a1\n- [ ] c1\n'), 'the line before became a to-do and left');
	const toDoAfter = convertEntry(out.text, DAY, rules, 4, true, 2);
	assert.ok(toDoAfter);
	assert.equal(goes(toDoAfter), toDoAfter.replace('- [ ] b1\n', '- [ ] b1\n- [ ] c1\n'), 'the line after became a to-do and left');
	const moved = changeEntryKind(out.text, DAY, rules, 3, '개인', [], 2, 2);
	assert.ok(moved);
	assert.equal(goes(moved), moved.replace('- [ ] a1\n', '- [ ] a1\n- [ ] c1\n'), 'the line before went to another category');
	const movedAfter = changeEntryKind(out.text, DAY, rules, 4, '개인', [], 2, 2);
	assert.ok(movedAfter);
	assert.equal(goes(movedAfter), movedAfter.replace('- [ ] b1\n', '- [ ] b1\n- [ ] c1\n'), 'the line after went to another category');
	// Either neighbour edited by hand, or both, wherever the note is edited above.
	assert.equal(goes(out.text.replace('b1', 'B1!')), out.text.replace('b1', 'B1!').replace('- [ ] B1!\n', '- [ ] B1!\n- [ ] c1\n'));
	assert.equal(goes(out.text.replace('d1', 'D1!')), withC(out.text.replace('d1', 'D1!')));
	const both = out.text.replace('b1', 'B1!').replace('d1', 'D1!');
	assert.equal(goes(both), '# 업무\n- [ ] a0\n- [ ] a1\n- [ ] B1!\n- [ ] c1\n- [ ] D1!\n- [ ] e1\n\n# 개인\n');
	assert.equal(goes('메모\n' + both), '메모\n# 업무\n- [ ] a0\n- [ ] a1\n- [ ] B1!\n- [ ] c1\n- [ ] D1!\n- [ ] e1\n\n# 개인\n');
	// Not certain: a neighbour removed, a line added between the edited ones, or the lines beyond gone too.
	assert.equal(goes(out.text.replace('- [ ] b1\n', '').replace('d1', 'D1!')), null);
	assert.equal(goes(out.text.replace('- [ ] b1\n', '').replace('- [ ] d1\n', '')), null);
	assert.equal(goes(out.text.replace('b1', 'B1!').replace('d1', 'x\n- [ ] D1!')), null);
	assert.equal(goes(both.replace('a1', 'A1!')), null);
});
