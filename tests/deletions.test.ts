import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DELETIONS_KEPT, DeletionLog } from '../src/data/deletions';
import { deleteEntry, restoreEntry } from '../src/data/parseSchedule';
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
