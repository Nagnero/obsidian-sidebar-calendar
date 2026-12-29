import assert from 'node:assert/strict';
import { register } from 'node:module';
import { beforeEach, test } from 'node:test';
import type * as Mock from './helpers/obsidian-mock';
import type { DeletionRecord } from '../src/data/deletions';
import type { EditOrigin } from '../src/main';

// `obsidian` exists only inside the app; map it to the test double before loading the code under test.
register('./helpers/obsidian-hooks.ts', import.meta.url);
const { durations, notices } = (await import('obsidian')) as unknown as typeof Mock;
const { startPlugin } = await import('./helpers/pluginApp');

const DAYS = ['2026-12-21', '2026-12-22', '2026-12-23'] as const;
const [MON, TUE, WED] = DAYS;
const [A, B, C] = DAYS.map((day) => `${day}.md`) as [string, string, string];
const files = (): Record<string, string> => ({
	[A]: '# Work\n- [ ] Report ~12-22\n\t- detail\n- [ ] Budget\n\n# Home\n',
	[B]: '# Work\n- [ ] There\n\n# Home\n',
	[C]: '# Work\n\n# Home\n',
});
/** An edit made in a calendar that shows everything. */
const from = { view: { shows: () => true, showsAny: () => true, showDay: () => {} } } as unknown as EditOrigin;

type Running = Awaited<ReturnType<typeof startPlugin>>;
type Mode = 'source' | 'preview';

beforeEach(() => {
	notices.length = 0;
});

/** Starts with some notes open, moves Report from Monday to Tuesday, and gives what the tests look at. */
async function moved(open: Record<string, Mode> = {}, notes = files()) {
	const app = await startPlugin(notes);
	const tabs = Object.fromEntries(Object.entries(open).map(([path, mode]) => [path, app.open(path, mode)]));
	await app.plugin.moveEntry(app.entry('Report'), TUE, from);
	const { deletions } = app.plugin;
	const record = deletions.list()[0];
	assert.ok(record?.target);
	assert.equal(deletions.state(record.id), 'live');
	assert.equal(deletions.trouble(record.id), null);
	notices.length = 0;
	return { app, tabs, record, deletions, state: () => [deletions.state(record.id), deletions.trouble(record.id)] };
}

/** A note's text as whoever has it open sees it, else the file's. */
const text = (app: Running, path: string) => app.tabs.find((tab) => tab.file.path === path)?.getViewData() ?? app.disk(path);

const assertBack = (app: Running, notes = files()) => {
	for (const path of Object.keys(notes)) assert.equal(text(app, path), notes[path], path);
	assert.equal(app.plugin.deletions.list().length, 0, 'the row left');
};

const PLACES: [string, Record<string, Mode>][] = [
	['no note open', {}],
	['both open', { [A]: 'source', [B]: 'source' }],
	['only the old note open', { [A]: 'source' }],
	['only the new note open', { [B]: 'source' }],
	['both in reading view', { [A]: 'preview', [B]: 'preview' }],
	['one editing, one reading', { [A]: 'preview', [B]: 'source' }],
];

for (const [place, open] of PLACES) {
	test(`undoing a move puts both notes back, ${place}`, async () => {
		const { app } = await moved(open);
		await app.plugin.undoDelete();
		assertBack(app);
		for (const tab of app.tabs) await tab.save();
		assert.equal(app.disk(A), files()[A]);
		assert.equal(app.disk(B), files()[B]);
		assert.deepEqual(notices, []);
	});
}

test('Ctrl+Z in the new note leaves the entry in neither: the row says so, once, and Undo finishes the job', async () => {
	const { app, tabs, state } = await moved({ [B]: 'source' });
	tabs[B]?.undo();
	assert.deepEqual(state(), ['live', 'neither']);
	assert.equal(notices.length, 1);
	assert.match(notices[0] ?? '', /"Report" is in neither note now\. Undo/);
	app.plugin.reconcileDeletions();
	assert.equal(notices.length, 1, 'told once');
	await app.plugin.undoDelete();
	assertBack(app);
});

test('Ctrl+Z in the old note leaves the entry in both: the row says so, and Undo takes it out of the new one', async () => {
	const { app, tabs, state } = await moved({ [A]: 'source' });
	tabs[A]?.undo();
	assert.deepEqual(state(), ['live', 'both']);
	assert.match(notices[0] ?? '', /"Report" is in both notes now/);
	await app.plugin.undoDelete();
	assertBack(app);
});

test('Ctrl+Z in both notes closes the row, in either order; redoing it instead leaves all as the move did', async () => {
	for (const order of [[A, B], [B, A]]) {
		const { app, tabs } = await moved({ [A]: 'source', [B]: 'source' });
		for (const path of order) tabs[path]?.undo();
		assertBack(app);
		assert.match(notices.at(-1) ?? '', /move of "Report" is already undone in both notes/);
	}
	const { tabs, state, app } = await moved({ [B]: 'source' });
	const after = tabs[B]?.getViewData() ?? '';
	tabs[B]?.undo();
	tabs[B]?.edit(after);
	assert.deepEqual(state(), ['live', null]);
	await app.plugin.undoDelete();
	assertBack(app);
});

test('a note changed otherwise: nothing is written, whichever note it is, and Undo returns when the change is reverted', async () => {
	for (const path of [A, B]) {
		const { app, state } = await moved();
		const left = app.disk(path) ?? '';
		app.write(path, `${left}typed\n`);
		await app.settle();
		assert.deepEqual(state(), ['changed', null]);
		const before = [app.disk(A), app.disk(B)];
		await app.plugin.undoDelete(app.plugin.deletions.list()[0]?.id);
		assert.deepEqual([app.disk(A), app.disk(B)], before);
		assert.match(notices.at(-1) ?? '', /was not undone: a note changed since/);
		app.write(path, left);
		await app.settle();
		assert.deepEqual(state(), ['live', null]);
	}
});

test('in neither note and one changed since: no Undo, but its lines, as they were, are there to copy', async () => {
	const { app, tabs, record, state } = await moved({ [B]: 'source' });
	tabs[B]?.undo();
	await app.settle();
	assert.match(notices.at(-1) ?? '', /neither note now\. Undo/);
	tabs[B]?.edit(`${tabs[B].getViewData()}typed after\n`);
	await app.settle();
	assert.match(notices.at(-1) ?? '', /neither note now, and Undo is off/, 'the first notice is no longer right');
	assert.deepEqual(state(), ['changed', 'neither']);
	assert.equal(record.lines, '- [ ] Report ~12-22\n\t- detail\n');
	await app.plugin.undoDelete(record.id);
	assert.equal(app.disk(A), '# Work\n- [ ] Budget\n\n# Home\n');
	// The other way round: the old note was edited first, so it is told of without an Undo.
	const second = await moved({ [B]: 'source' });
	second.app.write(A, `${second.app.disk(A)}typed\n`);
	await second.app.settle();
	second.tabs[B]?.undo();
	assert.match(notices.at(-1) ?? '', /neither note now, and Undo is off/);
});

test('an entry only edited, or typed in again, where it was moved to is not taken for lost', async () => {
	const { tabs, state } = await moved({ [B]: 'source' });
	tabs[B]?.edit((tabs[B].getViewData() ?? '').replace('Report', 'Report v2'));
	assert.deepEqual(state(), ['changed', null]);
	const { tabs: again, state: now } = await moved({ [B]: 'source' });
	const after = again[B]?.getViewData() ?? '';
	again[B]?.undo();
	assert.deepEqual(now(), ['live', 'neither']);
	again[B]?.edit(`${after}typed\n`);
	assert.deepEqual(now(), ['changed', null]);
});

test('a note made for the move stays, as it was right after it was made', async () => {
	const { [B]: _made, ...notes } = files();
	const { app } = await moved({}, notes);
	await app.plugin.undoDelete();
	assert.equal(app.disk(A), files()[A]);
	assert.equal(app.disk(B), '# Work\n\n# Home\n', 'the template');
});

test('a move out of the last to-do takes its sub-heading along, and Undo brings both back; line breaks are kept', async () => {
	const crlf = '# Work\r\n- [ ] Budget\r\n\r\n###### To do\r\n- [ ] Report\r\n\r\n# Home\r\n';
	const notes = { ...files(), [A]: crlf };
	const { app } = await moved({}, notes);
	assert.doesNotMatch(app.disk(A) ?? '', /To do/);
	await app.plugin.undoDelete();
	assertBack(app, notes);
});

test('the same entry moved twice: the newer move is undone first, and only then the older', async () => {
	const { app, record, state } = await moved({ [B]: 'source' });
	await app.plugin.moveEntry(app.entry('Report'), WED, from);
	// The middle note now looks exactly as if Ctrl+Z had been pressed in it, but the entry is in the third.
	assert.equal(text(app, B), files()[B]);
	assert.deepEqual(state(), ['blocked', null]);
	await app.plugin.undoDelete(record.id);
	assert.match(notices.at(-1) ?? '', /Undo "Report" first/);
	await app.plugin.undoDelete();
	assert.deepEqual(state(), ['live', null]);
	await app.plugin.undoDelete();
	assertBack(app);
});

test('moved on, and that move can no longer be undone: the first is not offered and not called lost', async () => {
	for (const how of ['the third note is edited', 'the newer move is not kept', 'the newer move is not kept, and Ctrl+Z twice in the middle note']) {
		const { app, tabs, record, state } = await moved({ [B]: 'source' });
		await app.plugin.moveEntry(app.entry('Report'), WED, from);
		const newer = app.plugin.deletions.list()[0];
		assert.ok(newer && newer.id !== record.id);
		if (how.includes('edited')) {
			app.write(C, `${app.disk(C)}typed\n`);
			await app.settle();
		} else app.plugin.deletions.take(newer.id);
		assert.deepEqual(state(), ['changed', null], how);
		if (how.includes('Ctrl')) {
			tabs[B]?.undo();
			tabs[B]?.undo();
			assert.equal(text(app, B), files()[B]);
			assert.deepEqual(state(), ['changed', null], how);
		}
		await app.plugin.undoDelete(record.id);
		assert.doesNotMatch(app.disk(A) ?? '', /Report/, 'no second copy');
	}
});

test('moved twice, then Ctrl+Z in the last note and in the first: it is home, so nothing is called lost and nothing makes a second copy', async () => {
	const { app, tabs } = await moved({ [A]: 'source', [C]: 'source' });
	await app.plugin.moveEntry(app.entry('Report'), WED, from);
	tabs[C]?.undo();
	const newer = app.plugin.deletions.list()[0];
	assert.ok(newer);
	assert.equal(app.plugin.deletions.trouble(newer.id), 'neither');
	tabs[A]?.undo();
	assert.equal(app.plugin.deletions.trouble(newer.id), null);
	assert.equal(app.plugin.deletions.state(newer.id), 'changed');
	await app.plugin.undoDelete(newer.id);
	assert.deepEqual([A, B, C].map((path) => text(app, path)), [A, B, C].map((path) => files()[path]));
});

test('moved back by hand: the row of the first move closes without a notice, that of the second can be undone', async () => {
	const last = { ...files(), [A]: '# Work\n- [ ] Budget\n- [ ] Report\n\n# Home\n' };
	const { app } = await moved({}, last);
	const there = [app.disk(A), app.disk(B)];
	await app.plugin.moveEntry(app.entry('Report'), MON, from);
	assert.equal(app.disk(A), last[A]);
	assert.equal(app.plugin.deletions.list().length, 1);
	assert.equal(notices.filter((said) => said.includes('already')).length, 0);
	await app.plugin.undoDelete();
	assert.deepEqual([app.disk(A), app.disk(B)], there);
});

test('a delete, or another move, that touches one of the two notes goes first; one elsewhere does not', async () => {
	const { app, state } = await moved();
	await app.plugin.removeEntry(app.entry('There'), from);
	assert.deepEqual(state(), ['blocked', null]);
	await app.plugin.undoDelete();
	await app.plugin.moveEntry(app.entry('Budget'), WED, from);
	assert.deepEqual(state(), ['blocked', null]);
	await app.plugin.undoDelete();
	assert.deepEqual(state(), ['live', null]);
	await app.plugin.undoDelete();
	assertBack(app);
	// Of two moves that share no note neither waits.
	const other = await startPlugin({ ...files(), '2026-12-24.md': '# Work\n- [ ] Far\n' });
	await other.plugin.moveEntry(other.entry('Far'), '2026-12-25', from);
	await other.plugin.moveEntry(other.entry('Report'), TUE, from);
	assert.deepEqual([...other.plugin.deletions.states().values()], ['live', 'live']);
});

test('the moved entry deleted where it went: undone in turn, and once that row is dismissed the move is not offered', async () => {
	const { app, state } = await moved();
	await app.plugin.removeEntry(app.entry('Report'), from);
	assert.deepEqual(state(), ['blocked', null], 'deleted on purpose, not lost');
	const deleted = app.plugin.deletions.list()[0];
	app.plugin.dismissDeleted(deleted?.id ?? 0);
	assert.deepEqual(state(), ['changed', null]);
	assert.deepEqual(notices, []);
});

test('a newer move that Ctrl+Z undid by half still goes first', async () => {
	const { app, tabs, state } = await moved({ [A]: 'source' });
	await app.plugin.moveEntry(app.entry('Budget'), WED, from);
	tabs[A]?.undo();
	assert.deepEqual(state(), ['blocked', null], 'undoing it now would leave the newer one no way back');
	await app.plugin.undoDelete();
	await app.plugin.undoDelete();
	assertBack(app);
});

test('a second note that cannot be written leaves both as they were', async () => {
	const { app, state } = await moved();
	const before = [app.disk(A), app.disk(B)];
	const process = app.app.vault.process.bind(app.app.vault);
	app.app.vault.process = async (file, fn) => {
		if (file.path === B) throw new Error('EPERM');
		return process(file, fn);
	};
	await app.plugin.undoDelete();
	assert.deepEqual([app.disk(A), app.disk(B)], before);
	assert.match(notices.at(-1) ?? '', /Could not undo the move of "Report".*EPERM/);
	app.app.vault.process = process;
	assert.deepEqual(state(), ['live', null]);
	await app.plugin.undoDelete();
	assertBack(app);
});

test('a note that is gone, and one renamed', async () => {
	const { app, record, deletions, state } = await moved();
	deletions.rename(B, 'Archive/b.md');
	assert.equal(record.target?.path, 'Archive/b.md');
	assert.deepEqual(state(), ['live', null]);
	deletions.noteChanged('Archive/b.md', null);
	assert.deepEqual(state(), ['missing', null]);
	await app.plugin.undoDelete(record.id);
	assert.match(notices.at(-1) ?? '', /Archive\/b\.md was not found/);
	assert.doesNotMatch(app.disk(A) ?? '', /Report/);
});

test('a start dragged to another day is undone like any move, and a move from a note\'s own menu has its Undo in the notice', async () => {
	const app = await startPlugin(files());
	await app.plugin.changeEntryDates(app.entry('Report'), TUE, WED, from);
	assert.match(app.disk(B) ?? '', /Report ~12-23/);
	await app.plugin.undoDelete();
	assertBack(app);
	await app.plugin.moveEntry(app.entry('Report'), TUE);
	assert.match(notices.at(-1) ?? '', /^Moved "Report".*\| Undo$/);
});

test('Ctrl+Z in a note that Undo wrote to brings the row back, with the way out', async () => {
	const { app, tabs, record, state } = await moved({ [A]: 'source', [B]: 'source' });
	await app.plugin.undoDelete();
	assert.equal(app.plugin.deletions.list().length, 0);
	tabs[A]?.undo();
	assert.equal(app.plugin.deletions.list()[0]?.id, record.id);
	assert.deepEqual(state(), ['live', 'neither']);
	assert.match(notices.at(-1) ?? '', /in neither note now/);
	await app.plugin.undoDelete();
	assertBack(app);
	tabs[B]?.undo();
	assert.deepEqual(state(), ['live', 'both']);
	await app.plugin.undoDelete();
	assertBack(app);
	// Moved the same way again: only the new move has a row, also once that is dismissed.
	await app.plugin.moveEntry(app.entry('Report'), TUE, from);
	assert.equal(app.plugin.deletions.list().length, 1);
	app.plugin.dismissDeleted(app.plugin.deletions.list()[0]?.id ?? 0);
	assert.equal(app.plugin.deletions.list().length, 0);
});

test('moved there and back, both undone, then Ctrl+Z: still told of, whatever was typed in the other note', async () => {
	const { app, tabs } = await moved({ [A]: 'source', [B]: 'source' });
	await app.plugin.moveEntry(app.entry('Report'), MON, from);
	await app.plugin.undoDelete();
	await app.plugin.undoDelete();
	assertBack(app);
	tabs[B]?.edit(`${tabs[B].getViewData()}typed\n`);
	tabs[A]?.undo();
	assert.doesNotMatch(text(app, A) ?? '', /Report/);
	assert.equal(app.plugin.deletions.list()[0]?.title, 'Report', 'its row, with its lines, is there');
});

test('the row of a move leaves with the next move, or when another day is selected, and says nothing; deletions stay', async () => {
	const { app, record } = await moved();
	const titles = () => app.plugin.deletions.list().map((row) => row.title);
	await app.plugin.moveEntry(app.entry('Budget'), WED, from);
	assert.deepEqual(titles(), ['Budget']);
	await app.plugin.removeEntry(app.entry('There'), from);
	assert.deepEqual(titles(), ['There', 'Budget'], 'a delete is no move');
	notices.length = 0;
	app.plugin.daySelected();
	app.plugin.reconcileDeletions();
	assert.deepEqual(titles(), ['There']);
	assert.deepEqual(notices, []);
	// The command still goes back through all of it, the newest first, and a notice shows what had no row.
	await app.plugin.undoDelete();
	assert.deepEqual(notices, []);
	await app.plugin.undoDelete();
	assert.match(notices.at(-1) ?? '', /^Moved "Budget" back to/);
	assert.equal(app.plugin.deletions.newestLive()?.id, record.id);
	await app.plugin.undoDelete();
	assertBack(app);
	assert.equal(notices.length, 2);
});

test('a row that left is back when Ctrl+Z leaves the entry in neither note, or in both, and stays until that is over', async () => {
	for (const [path, trouble, said] of [[B, 'neither', /in neither note now\. Undo/], [A, 'both', /in both notes now\. Undo/]] as const) {
		const { app, tabs, record, deletions, state } = await moved({ [A]: 'source', [B]: 'source' });
		app.plugin.daySelected();
		assert.equal(deletions.list().length, 0);
		const before = tabs[path]?.getViewData() ?? '';
		tabs[path]?.undo();
		await app.settle();
		assert.deepEqual([deletions.list()[0]?.id, ...state()], [record.id, 'live', trouble]);
		assert.equal(notices.length, 1);
		assert.match(notices[0] ?? '', said);
		app.plugin.daySelected();
		assert.equal(deletions.list().length, 1, 'whatever day is selected');
		tabs[path]?.edit(before);
		await app.settle();
		assert.equal(deletions.list().length, 0, 'the note as the move left it again');
		tabs[path]?.undo();
		await app.settle();
		assert.equal(notices.length, 2, 'told again');
		await app.plugin.undoDelete(record.id);
		assertBack(app);
	}
});

test('back in the old note after typing in the new one: in both, without an Undo, and that is said', async () => {
	const { app, tabs, record, deletions, state } = await moved({ [A]: 'source', [B]: 'source' });
	tabs[B]?.edit(`${tabs[B].getViewData()}typed\n`);
	app.plugin.daySelected();
	assert.equal(deletions.list().length, 0);
	tabs[A]?.undo();
	await app.settle();
	assert.deepEqual([deletions.list()[0]?.id, ...state()], [record.id, 'changed', 'both']);
	assert.match(notices.at(-1) ?? '', /in both notes now, and Undo is off/);
});

test('a deletion that waits for a move whose row has left says so, and moves never push its row out', async () => {
	const app = await startPlugin(files());
	const { deletions } = app.plugin;
	await app.plugin.removeEntry(app.entry('Budget'), from);
	const deleted = deletions.list()[0]?.id ?? 0;
	await app.plugin.moveEntry(app.entry('Report'), TUE, from);
	const first = () => deletions.undoFirst().get(deleted);
	assert.deepEqual([deletions.state(deleted), first()?.title, deletions.list().includes(first() as DeletionRecord)], ['blocked', 'Report', true]);
	app.plugin.daySelected();
	assert.deepEqual([deletions.state(deleted), first()?.title, deletions.list().includes(first() as DeletionRecord)], ['blocked', 'Report', false]);
	await app.plugin.undoDelete();
	assert.deepEqual([deletions.state(deleted), first()], ['live', undefined]);
	for (let i = 0; i < 110; i++) await app.plugin.moveEntry(app.entry('There'), i % 2 ? TUE : WED, from);
	assert.ok(deletions.find(deleted), 'kept');
	assert.equal(deletions.list().length, 2);
});

test('a move whose old note cannot be written leaves the entry in both notes: said, with a row that takes it out of the new one', async () => {
	for (const open of [{}, { [B]: 'source' }] as Record<string, Mode>[]) {
		const app = await startPlugin(files());
		for (const [path, mode] of Object.entries(open)) app.open(path, mode);
		const process = app.app.vault.process.bind(app.app.vault);
		app.app.vault.process = async (file, fn) => {
			if (file.path !== A) return process(file, fn);
			fn(app.disk(A) ?? '');
			throw new Error('EBUSY');
		};
		notices.length = 0;
		await app.plugin.moveEntry(app.entry('Report'), TUE, from);
		assert.equal(app.disk(A), files()[A]);
		assert.match(text(app, B) ?? '', /Report/);
		assert.equal(notices.length, 2);
		assert.match(notices[0] ?? '', /in both notes now\. Undo/);
		assert.match(notices[1] ?? '', /Could not move "Report": .*EBUSY/);
		const row = app.plugin.deletions.list()[0];
		assert.deepEqual([app.plugin.deletions.state(row?.id ?? 0), app.plugin.deletions.trouble(row?.id ?? 0)], ['live', 'both']);
		app.plugin.daySelected();
		assert.equal(app.plugin.deletions.list().length, 1);
		await app.plugin.undoDelete(row?.id);
		assertBack(app);
		// Written after all, with an error only afterwards: an ordinary move.
		app.app.vault.process = async (file, fn) => {
			await process(file, fn);
			if (file.path === A) throw new Error('late');
			return '';
		};
		notices.length = 0;
		await app.plugin.moveEntry(app.entry('Report'), TUE, from);
		assert.deepEqual(notices.filter((said) => /both|Could not/.test(said)), []);
		assert.equal(app.plugin.deletions.trouble(app.plugin.deletions.list()[0]?.id ?? 0), null);
	}
});

test('a dismissed move with nothing amiss is watched on; dismissing its warning ends that', async () => {
	const { app, tabs, record, deletions } = await moved({ [A]: 'source', [B]: 'source' });
	const before = tabs[B]?.getViewData() ?? '';
	app.plugin.dismissDeleted(record.id);
	assert.equal(deletions.list().length, 0);
	assert.equal(deletions.newestLive()?.id, record.id, 'the command still reaches it');
	tabs[B]?.undo();
	await app.settle();
	assert.equal(deletions.list()[0]?.id, record.id);
	assert.match(notices.at(-1) ?? '', /in neither note now/);
	app.plugin.dismissDeleted(record.id);
	assert.deepEqual([deletions.list().length, deletions.find(record.id)], [0, null]);
	const told = notices.length;
	tabs[B]?.edit(before);
	tabs[B]?.undo();
	await app.settle();
	assert.deepEqual([deletions.list().length, notices.length], [0, told]);
});

test('two entries moved to one day, then Ctrl+Z twice there: each can be put back, in either order, also after a dismiss', async () => {
	for (const how of ['newest first', 'oldest first', 'the older dismissed', 'one jump']) {
		// From two notes, so neither waits for the other.
		const app = await startPlugin({ ...files(), [C]: '# Work\n- [ ] Call\n\n# Home\n' });
		const tab = app.open(B, 'source');
		const { deletions } = app.plugin;
		await app.plugin.moveEntry(app.entry('Report'), TUE, from);
		await app.plugin.moveEntry(app.entry('Call'), TUE, from);
		const [call, report] = [deletions.newestLive(), deletions.find(1)];
		assert.ok(call && report);
		if (how === 'one jump') tab.edit(files()[B] ?? '');
		else {
			tab.undo();
			tab.undo();
		}
		await app.settle();
		assert.deepEqual([call, report].map(({ id }) => [deletions.state(id), deletions.trouble(id)]), [['live', 'neither'], ['live', 'neither']], how);
		if (how === 'the older dismissed') app.plugin.dismissDeleted(report.id);
		for (const { id } of how === 'oldest first' ? [report, call] : [call, report]) await app.plugin.undoDelete(id);
		assert.equal(app.disk(C), '# Work\n- [ ] Call\n\n# Home\n', how);
		assert.equal(app.disk(A), how === 'the older dismissed' ? '# Work\n- [ ] Budget\n\n# Home\n' : files()[A], how);
		assert.equal(tab.getViewData(), files()[B], how);
		assert.equal(deletions.list().length, 0, how);
	}
});

test('put back in the old note alone only while the entry is surely in no form in the new one', async () => {
	const two = async (between: (app: Running, tab: ReturnType<Running['open']>) => Promise<void>, after: (tab: ReturnType<Running['open']>) => void) => {
		const app = await startPlugin({ ...files(), [C]: '# Work\n- [ ] Call\n\n# Home\n' });
		const tab = app.open(B, 'source');
		await app.plugin.moveEntry(app.entry('Report'), TUE, from);
		await between(app, tab);
		await app.plugin.moveEntry(app.entry('Call'), TUE, from);
		const call = app.plugin.deletions.newestLive()?.id ?? 0;
		after(tab);
		await app.settle();
		await app.plugin.undoDelete(call);
		return app.disk(C);
	};
	const nothing = async () => {};
	const off = '# Work\n\n# Home\n';
	const twice = (tab: ReturnType<Running['open']>) => void (tab.undo(), tab.undo());
	assert.match(await two(nothing, twice) ?? '', /Call/, 'the plain case');
	assert.equal(await two(nothing, (tab) => (twice(tab), tab.edit(`${tab.getViewData()}- [ ] Phone\n`))), off, 'something typed since, perhaps the entry in other words');
	assert.equal(await two(nothing, (tab) => tab.edit(tab.getViewData().replace('Call', 'Phone'))), off, 'retitled there');
	assert.equal(await two(async (_app, tab) => tab.edit(`${tab.getViewData()}typed\n`), (tab) => (twice(tab), tab.undo())), off, 'a change by hand between the two moves');
	assert.equal(await two(async (app) => app.plugin.removeEntry(app.entry('There'), from), twice), off, 'a delete there before: its undoing brings lines back');
});

test('an entry moved away and back to a day, then lost there: one row and one notice, and dismissing it brings up no other', async () => {
	const { app, tabs, deletions } = await moved({ [B]: 'source' });
	await app.plugin.moveEntry(app.entry('Report'), WED, from);
	await app.plugin.moveEntry(app.entry('Report'), TUE, from);
	notices.length = 0;
	tabs[B]?.undo();
	await app.settle();
	assert.deepEqual(deletions.list().map((row) => [row.path, deletions.trouble(row.id)]), [[C, 'neither']]);
	assert.equal(notices.length, 1);
	app.plugin.dismissDeleted(deletions.list()[0]?.id ?? 0);
	assert.equal(deletions.list().length, 0);
	assert.equal(notices.length, 1);
});

test('the command always says what it undid, and of a move whose row had left in a notice that stays', async () => {
	const { app, record } = await moved();
	await app.plugin.removeEntry(app.entry('Budget'), from);
	await app.plugin.moveEntry(app.entry('There'), WED, from);
	const press = () => app.plugin.undoDelete(app.plugin.deletions.newestLive()?.id, true);
	const says = async (what: RegExp, lasting: boolean) => {
		notices.length = durations.length = 0;
		await press();
		assert.equal(notices.length, 1);
		assert.match(notices[0] ?? '', what);
		assert.equal(durations[0] === 0, lasting, String(what));
	};
	await says(/^Moved "There" back to/, false);
	await says(/^Restored "Budget"/, false);
	assert.equal(app.plugin.deletions.newestLive()?.id, record.id);
	await says(/^Moved "Report" back to/, true);
	assertBack(app);
});

test('a refused Undo of a move says what is left to do in each state', async () => {
	const refusal = async (change: (tabs: Awaited<ReturnType<typeof moved>>['tabs']) => void) => {
		const { app, tabs, record } = await moved({ [A]: 'source', [B]: 'source' });
		change(tabs);
		await app.settle();
		await app.plugin.undoDelete(record.id);
		return notices.at(-1) ?? '';
	};
	const type = (tab?: { getViewData(): string; edit(text: string): void }) => tab?.edit(`${tab.getViewData()}typed\n`);
	assert.match(await refusal((tabs) => type(tabs[B])), /nothing was written\. To take it back, move it yourself\.$/);
	assert.match(await refusal((tabs) => (type(tabs[B]), tabs[A]?.undo())), /in both notes; remove the one/);
	assert.match(await refusal((tabs) => (tabs[B]?.undo(), type(tabs[B]))), /in neither note; its row has a button to copy the lines/);
});

/** A small repeatable generator of random numbers. */
function random(seed: number) {
	let state = seed;
	return (below: number) => {
		state = (Math.imul(state, 1103515245) + 12345) >>> 0;
		return (state >>> 8) % below;
	};
}

test('random moves, deletes, Ctrl+Z, edits, dismissals and undos: Undo never loses an entry or adds a copy, and "in neither note" is always true', async () => {
	const NAMES = ['e1', 'e2', 'e3'];
	let returned = 0;
	let undone = 0;
	let lost = 0;
	for (let seed = 1; seed <= 150; seed++) {
		const pick = random(seed);
		const app = await startPlugin({ [A]: `# Work\n${NAMES.map((name) => `- [ ] ${name}\n`).join('')}\n# Home\n`, [B]: '# Work\n\n# Home\n', [C]: '# Work\n\n# Home\n' });
		for (const path of [A, B, C]) if (pick(3) > 0) app.open(path, 'source');
		const { deletions } = app.plugin;
		const copies = (name: string) => [A, B, C].reduce((sum, path) => sum + (text(app, path) ?? '').split(`] ${name}\n`).length - 1, 0);
		const steps: string[] = [];
		const dismissed = new Set<string>();
		let doubled = false;
		for (let step = 0; step < 14; step++) {
			const entries = app.plugin.eventStore.getEvents();
			const entry = entries[pick(Math.max(1, entries.length))];
			const tab = app.tabs[pick(Math.max(1, app.tabs.length))];
			const what = pick(10);
			if (what < 4 && entry) {
				const to = DAYS[pick(3)] ?? MON;
				const fails = pick(10) === 0;
				steps.push(`move ${entry.title} ${entry.start} > ${to}${fails ? ', the old note locked' : ''}`);
				const process = app.app.vault.process;
				if (fails) {
					app.app.vault.process = async (file, fn) => {
						if (file.path !== entry.path) return process(file, fn);
						if (step % 2) fn(app.disk(file.path) ?? '');
						throw new Error('EBUSY');
					};
				}
				await app.plugin.moveEntry(entry, to, from);
				app.app.vault.process = process;
			} else if (what === 4 && entry) {
				steps.push(`delete ${entry.title} ${entry.start}`);
				await app.plugin.removeEntry(entry, from);
				// Its row leaves for good once undone, as the note itself then shows what Ctrl+Z does.
				dismissed.add(entry.title);
			} else if (what < 7 && tab) {
				steps.push(`Ctrl+Z ${tab.file.path}`);
				tab.undo();
			} else if (what === 7 && tab && pick(3) === 0) {
				steps.push(`type ${tab.file.path}`);
				tab.edit(`${tab.getViewData()}typed ${step}\n`);
			} else if (what === 8 && pick(2) === 0) {
				steps.push('another day');
				app.plugin.daySelected();
				app.plugin.reconcileDeletions();
				assert.ok(deletions.list().every((row) => row.target === null || deletions.trouble(row.id) !== null), steps.join('; '));
			} else if (what === 9 && pick(3) === 0) {
				const row = deletions.list()[pick(Math.max(1, deletions.list().length))];
				steps.push(`dismiss ${row?.title}`);
				if (row) {
					// With nothing amiss it is only the row that goes.
					if (row.target === null || deletions.trouble(row.id) !== null) dismissed.add(row.title);
					app.plugin.dismissDeleted(row.id);
				}
			} else {
				const rows = deletions.list();
				const row = rows[pick(Math.max(1, rows.length))];
				if (!row) continue;
				const state = deletions.state(row.id);
				const trouble = deletions.trouble(row.id);
				const before = NAMES.map(copies);
				const texts = [A, B, C].map((path) => text(app, path));
				steps.push(`undo ${row.title} ${row.path} > ${row.target?.path} (${state}, ${trouble})`);
				await app.plugin.undoDelete(row.id);
				const says = `seed ${seed}: ${steps.join('; ')}`;
				if (state !== 'live') {
					assert.deepEqual([A, B, C].map((path) => text(app, path)), texts, says);
					continue;
				}
				undone++;
				NAMES.forEach((name, i) => {
					const had = before[i] ?? 0;
					const expected = name !== row.title ? had : row.target === null || trouble === 'neither' ? had + 1 : trouble === 'both' ? had - 1 : had;
					assert.equal(copies(name), expected, `${name}, ${says}`);
				});
				assert.ok(copies(row.title) >= 1, says);
			}
			const says = `seed ${seed}: ${steps.join('; ')}`;
			const fine = deletions.list().filter((row) => row.target !== null && deletions.trouble(row.id) === null);
			assert.ok(fine.length <= 1, `one row at most of a move with nothing amiss, ${says}`);
			if (steps.at(-2) === 'another day' && steps.at(-1)?.startsWith('Ctrl+Z') && deletions.list().some((row) => row.target !== null)) returned++;
			doubled ||= NAMES.some((name) => copies(name) > 1);
			for (const row of deletions.list()) {
				if (deletions.trouble(row.id) !== 'neither') continue;
				lost++;
				// Two identical lines cannot be told apart: one of them is gone, and the other still there.
				// Moved twice, it may be back in the first of three notes: the rows, undone in turn, end there.
				if (!doubled && !dismissed.has(row.title) && deletions.list().filter((other) => other.title === row.title).length === 1) assert.equal(copies(row.title), 0, `said to be in neither note, ${says}`);
			}
			for (const name of NAMES) {
				if (copies(name) > 0 || dismissed.has(name)) continue;
				assert.ok(deletions.list().some((row) => row.title === name), `${name} is nowhere, and no row has its lines, ${says}`);
			}
		}
		// Every Undo there is, in the order the rows offer: no entry that has a way back is lost on it.
		const there = NAMES.map(copies);
		const ends = [];
		for (let row = deletions.newestLive(); row; row = deletions.newestLive()) {
			ends.push(`${row.title} ${row.path} > ${row.target?.path}`);
			assert.ok(ends.length < 40, `undoing all never ends, seed ${seed}: ${steps.join('; ')} || ${ends.slice(0, 8).join('; ')}`);
			await app.plugin.undoDelete(row.id);
		}
		NAMES.forEach((name, i) => assert.ok(copies(name) >= Math.min(1, there[i] ?? 0), `${name} lost by undoing all, seed ${seed}: ${steps.join('; ')}`));
	}
	assert.ok(undone > 100 && lost > 30 && returned > 5, `the sequences reach the cases: ${undone} undone, ${lost} in neither note, ${returned} rows came back`);
});
