import assert from 'node:assert/strict';
import { register } from 'node:module';
import { beforeEach, test } from 'node:test';
import type * as Mock from './helpers/obsidian-mock';
import type { EditOrigin } from '../src/main';

// `obsidian` exists only inside the app; map it to the test double before loading the code under test.
register('./helpers/obsidian-hooks.ts', import.meta.url);
const { notices } = (await import('obsidian')) as unknown as typeof Mock;
const { startPlugin } = await import('./helpers/pluginApp');

const DAY = '2026-12-21';
const NEXT = '2026-12-23';
const A = `${DAY}.md`;
const B = `${NEXT}.md`;
const TEXT = '# Work\n- [ ] Report\n\t- detail\n- [ ] Budget\n\n# Home\n';
const files = (): Record<string, string> => ({ [A]: TEXT, [B]: '# Work\n- [ ] There\n\n# Home\n' });

/** An edit made in a calendar that shows everything, so no notice with a button is needed. */
const from = { view: { shows: () => true, showsAny: () => true, showDay: () => {} } } as unknown as EditOrigin;

beforeEach(() => {
	notices.length = 0;
});

type Running = Awaited<ReturnType<typeof startPlugin>>;

/** How the note(s) are open while an edit is made. */
const PLACES: [string, (app: Running) => void][] = [
	['closed', () => {}],
	['in an editor', (app) => void [app.open(A, 'source'), app.open(B, 'source')]],
	['in reading view', (app) => void [app.open(A, 'preview'), app.open(B, 'preview')]],
	['in a reading tab, then an editing one', (app) => void [app.open(A, 'preview'), app.open(A, 'source'), app.open(B, 'preview'), app.open(B, 'source')]],
];

const EDITS: [string, (app: Running) => Promise<void>, { a?: string; b?: string }][] = [
	['add', (app) => app.plugin.addEntry({ title: 'New', start: DAY, end: DAY }, 'Work', true), { a: '# Work\n- [ ] Report\n\t- detail\n- [ ] Budget\n- [ ] New\n\n# Home\n' }],
	['check off', (app) => app.plugin.setEntryTask(app.entry('Budget'), true), { a: TEXT.replace('[ ] Budget', '[x] Budget') }],
	['retitle', (app) => app.plugin.setEntryTitle(app.entry('Budget'), 'Costs'), { a: TEXT.replace('Budget', 'Costs') }],
	['change duration', (app) => app.plugin.changeEntryDates(app.entry('Budget'), DAY, NEXT, from), { a: TEXT.replace('Budget', 'Budget ~12-23') }],
	['convert', (app) => app.plugin.convertEntry(app.entry('Budget'), true, from), { a: '# Work\n- [ ] Report\n\t- detail\n###### To do\n- [ ] Budget\n\n# Home\n' }],
	['change category', (app) => app.plugin.changeEntryKind(app.entry('Budget'), 'Home', from), { a: '# Work\n- [ ] Report\n\t- detail\n\n# Home\n- [ ] Budget\n' }],
	['move', (app) => app.plugin.moveEntry(app.entry('Report'), NEXT, from), { a: '# Work\n- [ ] Budget\n\n# Home\n', b: '# Work\n- [ ] There\n- [ ] Report\n\t- detail\n\n# Home\n' }],
	['copy', (app) => app.plugin.copyEntryTo(app.entry('Report'), NEXT, from), { b: '# Work\n- [ ] There\n- [ ] Report\n\t- detail\n\n# Home\n' }],
	['delete', (app) => app.plugin.removeEntry(app.entry('Report'), from), { a: '# Work\n- [ ] Budget\n\n# Home\n' }],
	['delete and undo', async (app) => {
		await app.plugin.removeEntry(app.entry('Report'), from);
		assert.equal(app.plugin.deletions.newestLive()?.title, 'Report');
		await app.plugin.undoDelete();
		assert.equal(app.plugin.deletions.list().length, 0);
	}, {}],
];

for (const [place, open] of PLACES) {
	for (const [name, edit, after] of EDITS) {
		test(`${name}, with the note ${place}: the file, every tab and the calendar agree`, async () => {
			const app = await startPlugin(files());
			open(app);
			await edit(app);
			// What Obsidian does about two seconds after an edit.
			for (const tab of app.tabs) await tab.save();
			await app.settle();

			const want: Record<string, string> = { [A]: after.a ?? TEXT, [B]: after.b ?? files()[B] ?? '' };
			for (const path of [A, B]) {
				assert.equal(app.disk(path), want[path]);
				for (const tab of app.tabs) if (tab.file.path === path) assert.equal(tab.getViewData(), want[path], `${tab.getMode()} tab of ${path}`);
			}
			const shown = app.titles();
			await app.plugin.reloadEvents();
			assert.deepEqual(shown, app.titles(), 'the calendar shows what is on disk');
			assert.deepEqual(notices.filter((said) => !/^(Moved|Copied|Made|"Budget")/.test(said)), [], 'only notices of what was done');
		});
	}
}

test('a move writes the new note first, then takes the entry out of the old one', async () => {
	const app = await startPlugin(files());
	await app.plugin.moveEntry(app.entry('Report'), NEXT, from);
	assert.deepEqual(app.writes, [B, A]);
});

test('a move whose source changed between its two writes leaves both copies and says so', async () => {
	const app = await startPlugin(files());
	const entry = app.entry('Report');
	const process = app.app.vault.process.bind(app.app.vault);
	app.app.vault.process = async (file, fn) => {
		const out = await process(file, fn);
		if (file.path === B) app.contents.set(A, `# Work\n- [ ] Synced\n${TEXT.slice(7)}`);
		return out;
	};
	await app.plugin.moveEntry(entry, NEXT, from);
	assert.match(app.disk(A) ?? '', /Report/);
	assert.match(app.disk(B) ?? '', /Report/);
	assert.equal(notices.length, 1);
	assert.match(notices[0] ?? '', /2026-12-23\.md.*2026-12-21\.md/s);
});

test('a move into a note that cannot be written to, or read, changes neither note', async () => {
	const app = await startPlugin({ ...files(), [B]: '# Work\n```\nopen\n' });
	await app.plugin.moveEntry(app.entry('Report'), NEXT, from);
	app.unreadable.add(B);
	await app.plugin.moveEntry(app.entry('Report'), NEXT, from);
	assert.deepEqual(app.writes, []);
	assert.equal(notices.length, 2);
	assert.match(notices[0] ?? '', /unclosed code block/);
	assert.match(notices[1] ?? '', /EACCES/);
});

test('an entry whose line now holds another one is left alone, by every edit', async () => {
	const app = await startPlugin(files());
	const entry = app.entry('Report');
	const changed = '# Work\n- [ ] Synced\n- [ ] Report\n\n# Home\n';
	app.contents.set(A, changed);
	const edits = [
		() => app.plugin.setEntryTask(entry, true),
		() => app.plugin.setEntryTitle(entry, 'X'),
		() => app.plugin.setEntryEnd(entry, NEXT),
		() => app.plugin.convertEntry(entry, true, from),
		() => app.plugin.changeEntryKind(entry, 'Home', from),
		() => app.plugin.moveEntry(entry, NEXT, from),
		() => app.plugin.copyEntryTo(entry, NEXT, from),
		() => app.plugin.removeEntry(entry, from),
	];
	for (const edit of edits) await edit();
	assert.equal(app.disk(A), changed);
	assert.deepEqual(app.writes, []);
	assert.equal(notices.length, edits.length, 'each says why');
});

test('Undo compares the text it will write to: a note changed in reading view since the delete is not touched', async () => {
	const app = await startPlugin(files());
	const tab = app.open(A, 'preview');
	await app.plugin.removeEntry(app.entry('Report'), from);
	const ticked = (app.disk(A) ?? '').replace('[ ] Budget', '[x] Budget');
	await tab.tick(ticked);
	await app.settle();
	assert.equal(app.plugin.deletions.newestLive(), null, 'the row has lost its Undo');
	await app.plugin.undoDelete(app.plugin.deletions.list()[0]?.id);
	assert.equal(app.disk(A), ticked);
});

test('a delete made in an editor is undone after the note was switched to reading view, and the other way round', async () => {
	const app = await startPlugin(files());
	const tab = app.open(A, 'source');
	await app.plugin.removeEntry(app.entry('Report'), from);
	await tab.setMode('preview');
	await app.plugin.undoDelete();
	assert.equal(app.disk(A), TEXT);
	await app.plugin.removeEntry(app.entry('Report'), from);
	await tab.setMode('source');
	await app.plugin.undoDelete();
	await tab.save();
	assert.equal(app.disk(A), TEXT);
});

test('an edit made while a tab saves and switches to reading view keeps both changes', async () => {
	const app = await startPlugin(files());
	const tab = app.open(A, 'source');
	const typed = TEXT.replace('# Home\n', '# Home\n- [ ] Typed\n');
	tab.edit(typed);
	const switching = tab.setMode('preview');
	await app.plugin.setEntryTask(app.entry('Budget'), true);
	await switching;
	assert.equal(app.disk(A), typed.replace('[ ] Budget', '[x] Budget'));
	assert.equal(tab.getViewData(), app.disk(A));
});

test('a box ticked in reading view whose save failed is saved before an edit, or the edit is refused', async () => {
	const app = await startPlugin(files());
	const tab = app.open(A, 'preview');
	const ticked = TEXT.replace('[ ] Report', '[x] Report');
	tab.failSaves = true;
	await assert.rejects(tab.tick(ticked));
	await app.plugin.setEntryTask(app.entry('Budget'), true);
	assert.equal(app.disk(A), TEXT);
	assert.match(notices[0] ?? '', /EBUSY/);
	tab.failSaves = false;
	await app.plugin.setEntryTask(app.entry('Budget'), true);
	assert.equal(app.disk(A), ticked.replace('[ ] Budget', '[x] Budget'));
});

test('a note open in reading view that changes outside Obsidian is shown as the file has it', async () => {
	const app = await startPlugin(files());
	app.open(A, 'preview');
	app.write(A, '# Work\n- [ ] From the phone\n');
	assert.deepEqual(app.titles(), [`${DAY} From the phone:open`, `${NEXT} There:open`]);
	await app.plugin.reloadEvents();
	assert.deepEqual(app.titles(), [`${DAY} From the phone:open`, `${NEXT} There:open`]);
});

test('a tab still loading its note does not count as the note: the calendar keeps its entries, and an edit goes to the file', async () => {
	const app = await startPlugin(files());
	const loaded = app.open(A, 'source').loading();
	app.write(A, TEXT);
	assert.equal(app.titles().length, 3);
	await app.plugin.reloadEvents();
	assert.equal(app.titles().length, 3);
	await app.plugin.addEntry({ title: 'New', start: DAY, end: DAY }, 'Work', true);
	loaded();
	assert.match(app.disk(A) ?? '', /- \[ \] New/);
	assert.equal(app.tabs[0]?.getViewData(), app.disk(A));
	assert.equal(app.titles().length, 4);
});

test('one note that cannot be read leaves the others shown, is named, and comes back by itself', async () => {
	const app = await startPlugin(files());
	app.unreadable.add(A);
	await app.plugin.reloadEvents();
	assert.deepEqual(app.titles(), [`${NEXT} There:open`]);
	assert.deepEqual(app.plugin.eventStore.unreadableNotes(), [A]);
	assert.equal(await app.plugin.eventStore.retryUnreadable(), false);
	app.unreadable.delete(A);
	assert.equal(await app.plugin.eventStore.retryUnreadable(), true);
	assert.equal(app.titles().length, 3);
	assert.deepEqual(app.plugin.eventStore.unreadableNotes(), []);
});
