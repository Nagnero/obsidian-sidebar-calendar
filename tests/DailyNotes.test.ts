import assert from 'node:assert/strict';
import { register } from 'node:module';
import { beforeEach, test } from 'node:test';
import type { App } from 'obsidian';
import type * as Mock from './helpers/obsidian-mock';

// `obsidian` exists only inside the app; map it to the test double before loading the code under test.
register('./helpers/obsidian-hooks.ts', import.meta.url);
const { mockApp, moment, notices, TFile } = (await import('obsidian')) as unknown as typeof Mock;
const { DailyNotes } = await import('../src/data/DailyNotes');
const { errorText, MESSAGE_STRINGS } = await import('../src/i18n');
const { confirmFormat, previousFormat } = await import('../src/settingsData');

type Setup = Parameters<typeof mockApp>[0];

/**
 * `previousFormat` is the date format the plugin saw before the current one; `kinds` the H1s the
 * template has or had. `changed` counts the calls saying the index changed without a vault event.
 */
function setup(opts: Setup, previousFormat = '', kinds: readonly string[] = []) {
	const mock = mockApp(opts);
	const changed = { count: 0 };
	const notes = new DailyNotes(mock.app as unknown as App, () => previousFormat, () => kinds, () => changed.count++);
	return { ...mock, notes, changed };
}

const file = (path: string) => new TFile(path) as unknown as import('obsidian').TFile;

beforeEach(() => {
	notices.length = 0;
	moment.locale('en');
});

test('a folder typed with backslashes, double slashes, ./ or a no-break space is read and written alike', async () => {
	for (const folder of ['Journal\\Daily', 'Journal//Daily', './Journal/Daily/', 'Journal/Daily ', '/Journal/Daily']) {
		const { notes, vault } = setup({ files: { 'Journal/Daily/2026-10-15.md': '' }, daily: { folder } });
		assert.equal(notes.dayOf(file('Journal/Daily/2026-10-15.md')), '2026-10-15', folder);
		assert.equal(notes.find('2026-10-15')?.path, 'Journal/Daily/2026-10-15.md', folder);
		const created = await notes.noteFor('2026-10-16');
		assert.ok(created);
		assert.equal(created.path, 'Journal/Daily/2026-10-16.md', folder);
		assert.equal(notes.dayOf(created), '2026-10-16', folder);
		assert.ok(vault.getAbstractFileByPath('Journal/Daily/2026-10-16.md'));
	}
	const nbsp = setup({ files: { 'My Daily/2026-10-15.md': '' }, daily: { folder: 'My\u00A0Daily' } });
	assert.equal(nbsp.notes.dayOf(file('My Daily/2026-10-15.md')), '2026-10-15');
});

test('a folder of . is the vault root', () => {
	const { notes } = setup({ files: { '2026-10-15.md': '' }, daily: { folder: '.' } });
	assert.equal(notes.dayOf(file('2026-10-15.md')), '2026-10-15');
	assert.equal(notes.find('2026-10-15')?.path, '2026-10-15.md');
});

test('names a Mac wrote decomposed (NFD) match a composed (NFC) setting, and the reverse', () => {
	const nfd = '일기'.normalize('NFD');
	const a = setup({ files: { [`${nfd}/2026-10-15.md`]: '' }, daily: { folder: '일기' } });
	assert.equal(a.notes.dayOf(file(`${nfd}/2026-10-15.md`)), '2026-10-15');
	assert.equal(a.notes.find('2026-10-15')?.path, `${nfd}/2026-10-15.md`);
	assert.deepEqual(a.notes.issues(), []);

	const b = setup({ files: { [`일기/${'2026년 10월 15일'.normalize('NFD')}.md`]: '' }, daily: { folder: nfd, format: 'YYYY년 MM월 DD일' } });
	assert.equal(b.notes.find('2026-10-15')?.name.normalize('NFC'), '2026년 10월 15일.md');
});

test('notes in sub-folders of the daily notes folder count, as in obsidian-daily-notes-interface', () => {
	const { notes } = setup({
		files: { 'Daily/2026/2026-10-15.md': '', 'Daily/2026/10/2026-10-16.md': '', 'Other/2026-10-17.md': '', 'Daily/2026/15.md': '' },
		daily: { folder: 'Daily' },
	});
	assert.equal(notes.dayOf(file('Daily/2026/2026-10-15.md')), '2026-10-15');
	assert.equal(notes.dayOf(file('Daily/2026/10/2026-10-16.md')), '2026-10-16');
	assert.equal(notes.dayOf(file('Other/2026-10-17.md')), null, 'outside the folder never counts');
	assert.equal(notes.find('2026-10-15')?.path, 'Daily/2026/2026-10-15.md');
});

test('a format with folders reads its own structure, and flat notes left from before still count', () => {
	const { notes } = setup({ files: {}, daily: { folder: 'Daily', format: 'YYYY/MM/YYYY-MM-DD' } });
	assert.equal(notes.dayOf(file('Daily/2026/10/2026-10-15.md')), '2026-10-15');
	assert.equal(notes.dayOf(file('Daily/2025-03-01.md')), '2025-03-01');
	const days = setup({ files: {}, daily: { folder: 'Daily', format: 'YYYY/MM/DD' } }).notes;
	assert.equal(days.dayOf(file('Daily/2026/10/15.md')), '2026-10-15');
	assert.equal(days.dayOf(file('Daily/15.md')), null, 'a basename without a year is not guessed');
});

test('recognition uses the current locale only, like the core plugin', () => {
	const { notes } = setup({ files: {}, folders: ['Daily'], daily: { folder: 'Daily', format: 'YYYY-MM-DD ddd' } });
	assert.equal(notes.dayOf(file('Daily/2026-10-15 Thu.md')), '2026-10-15');
	assert.equal(notes.dayOf(file('Daily/2026-10-15 목.md')), null);
	assert.deepEqual(notes.issues(), [{ kind: 'locale-format', format: 'YYYY-MM-DD ddd' }]);
});

test('a folder that differs only in case is not read, is warned about, and is written into rather than duplicated', async () => {
	for (const insensitiveFs of [false, true]) {
		const { notes, vault, contents } = setup({
			files: { 'daily/2026-10-15.md': '# Work\n' },
			daily: { folder: 'Daily' },
			insensitiveFs,
		});
		assert.equal(notes.dayOf(file('daily/2026-10-15.md')), null);
		assert.deepEqual(notes.issues(), [{ kind: 'folder-missing', folder: 'Daily', caseVariant: 'daily', elsewhere: 'daily' }]);
		assert.equal((await notes.noteFor('2026-10-15'))?.path, 'daily/2026-10-15.md');
		assert.equal((await notes.noteFor('2026-10-16'))?.path, 'daily/2026-10-16.md');
		assert.equal(vault.getAbstractFileByPath('Daily'), null, 'no second folder');
		assert.equal(contents.size, 2);
	}
});

test('a missing folder is reported with where notes named like daily notes are', () => {
	const { notes } = setup({ files: { 'Journal/2026-10-15.md': '', 'Journal/2026-10-16.md': '', 'x/2026-10-17.md': '' }, daily: { folder: 'Daily' } });
	assert.deepEqual(notes.issues(), [{ kind: 'folder-missing', folder: 'Daily', caseVariant: null, elsewhere: 'Journal' }]);
});

test('issues and lookups follow a change of the core options without a vault event', () => {
	const { notes, setDaily } = setup({ files: { 'Journal/2026-10-15.md': '' }, daily: { folder: 'Daily' } });
	const before = notes.signature();
	assert.equal(notes.find('2026-10-15'), null);
	setDaily({ folder: 'Journal' });
	assert.notEqual(notes.signature(), before);
	assert.equal(notes.find('2026-10-15')?.path, 'Journal/2026-10-15.md');
	assert.deepEqual(notes.issues(), []);
	setDaily(null);
	assert.equal(notes.isAvailable(), false);
	assert.equal(notes.find('2026-10-15'), null);
});

test('invalidate makes a note added since the last lookup findable', () => {
	const { notes, addFile } = setup({ files: {}, folders: ['Daily/2026'], daily: { folder: 'Daily' } });
	assert.equal(notes.find('2026-10-15'), null);
	addFile('Daily/2026/2026-10-15.md', '');
	notes.invalidate();
	assert.equal(notes.find('2026-10-15')?.path, 'Daily/2026/2026-10-15.md');
});

test('a date that has a note elsewhere in the folder is written there, not into a second note', async () => {
	const { notes, log } = setup({ files: { 'Daily/2026/2026-10-15.md': '' }, daily: { folder: 'Daily' } });
	assert.equal((await notes.noteFor('2026-10-15'))?.path, 'Daily/2026/2026-10-15.md');
	assert.deepEqual(log, []);
});

test('two adds to a missing note create it once', async () => {
	const { notes, log } = setup({ files: {}, folders: ['Daily'], daily: { folder: 'Daily' } });
	const [a, b] = await Promise.all([notes.noteFor('2026-10-15'), notes.noteFor('2026-10-15')]);
	assert.equal(a, b);
	assert.deepEqual(log, ['create Daily/2026-10-15.md']);
});

test('a note that appears between the lookup and the create (sync, the core plugin) is reused', async () => {
	const { notes, vault, addFile } = setup({ files: {}, folders: ['Daily'], daily: { folder: 'Daily' } });
	const create = vault.create.bind(vault);
	vault.create = async (path: string, text: string) => {
		addFile(path, 'from sync');
		return create(path, text);
	};
	assert.equal((await notes.noteFor('2026-10-15'))?.path, 'Daily/2026-10-15.md');
});

test('a note made for an edit that writes nothing, or fails, is trashed again; one that was there, or changed since, stays', async () => {
	const template = { 'T/Daily.md': '# Work\n' };
	const daily = { folder: 'Daily', template: 'T/Daily' };

	// The new note could not take the entry, so the move is refused.
	const refused = setup({ files: template, folders: ['Daily'], daily });
	await assert.rejects(refused.notes.withNote('2026-10-15', async () => {
		throw new Error('refused');
	}), /refused/);
	assert.deepEqual(refused.log, ['create Daily/2026-10-15.md', 'trash Daily/2026-10-15.md']);
	assert.equal(refused.notes.find('2026-10-15'), null);

	const unwritten = setup({ files: template, folders: ['Daily'], daily });
	assert.equal(await unwritten.notes.withNote('2026-10-15', async () => false), false);
	assert.deepEqual(unwritten.log, ['create Daily/2026-10-15.md', 'trash Daily/2026-10-15.md']);

	const written = setup({ files: template, folders: ['Daily'], daily });
	assert.equal(await written.notes.withNote('2026-10-15', async (note) => {
		written.contents.set(note.path, '# Work\n- [ ] Moved\n');
		return true;
	}), true);
	assert.deepEqual(written.log, ['create Daily/2026-10-15.md']);

	const existing = setup({ files: { ...template, 'Daily/2026-10-15.md': '' }, daily });
	assert.equal(await existing.notes.withNote('2026-10-15', async () => false), false);
	assert.deepEqual(existing.log, []);
	assert.ok(existing.notes.find('2026-10-15'));

	// Something filled the new note in before the edit gave up (a template plugin, a sync).
	const filled = setup({ files: template, folders: ['Daily'], daily });
	await assert.rejects(filled.notes.withNote('2026-10-15', async (note) => {
		filled.contents.set(note.path, 'written by another plugin');
		throw new Error('refused');
	}));
	assert.deepEqual(filled.log, ['create Daily/2026-10-15.md']);

	assert.equal(await setup({ files: {}, daily: null }).notes.withNote('2026-10-15', async () => true), null);
});

test('a template that leaves a code block or frontmatter open makes no note, and the error names the template', async () => {
	const cases: [string, string][] = [['# Work\n```\nnot closed\n', '```'], ['---\ntags: daily\n# Work\n', '---']];
	for (const [text, mark] of cases) {
		const { notes, log } = setup({ files: { 'T/Daily.md': text }, folders: ['Daily'], daily: { folder: 'Daily', template: 'T/Daily' } });
		let edited = false;
		const err = await notes.withNote('2026-10-15', async () => (edited = true)).catch((e: unknown) => e);
		assert.equal(edited, false, mark);
		assert.deepEqual(log, [], mark);
		assert.match(errorText(err), new RegExp(`template "T/Daily\\.md" leaves .*\\(${mark.replace(/[`-]/g, '\\$&')}\\) unclosed, so no daily note was made for 2026-10-15`), mark);
		assert.match(errorText(err, MESSAGE_STRINGS.ko), /템플릿 "T\/Daily\.md"에 닫히지 않은/, mark);
	}
});

test('a create that fails for another reason rejects with the path, for the caller to show', async () => {
	const { notes, vault } = setup({ files: {}, folders: ['Daily'], daily: { folder: 'Daily' } });
	vault.create = async () => {
		throw new Error('EPERM');
	};
	await assert.rejects(notes.noteFor('2026-10-15'), /Could not create Daily\/2026-10-15\.md: EPERM/);
});

test('the folders a nested format adds inside the configured folder are created, as the core plugin creates them', async () => {
	const { notes, log } = setup({ files: {}, folders: ['Daily'], daily: { folder: 'Daily', format: 'YYYY/MM/YYYY-MM-DD' } });
	assert.equal((await notes.noteFor('2026-10-15'))?.path, 'Daily/2026/10/2026-10-15.md');
	assert.deepEqual(log, ['mkdir Daily/2026', 'mkdir Daily/2026/10', 'create Daily/2026/10/2026-10-15.md']);
});

test('a file in the way of a folder is reported instead of failing obscurely', async () => {
	const { notes } = setup({ files: { 'Daily/2026': '' }, daily: { folder: 'Daily', format: 'YYYY/YYYY-MM-DD' } });
	await assert.rejects(notes.noteFor('2026-10-15'), /a file has that name/);
});

test('a new note is filled from the template', async () => {
	const ok = setup({ files: { 'T/Daily.md': '# {{title}}\n# Work\n' }, folders: ['Daily'], daily: { folder: 'Daily', template: 'T/Daily' } });
	const note = await ok.notes.noteFor('2026-10-15');
	assert.equal(ok.contents.get(note!.path), '# 2026-10-15\n# Work\n');
	assert.deepEqual(notices, []);
});

test('like the core plugin, no note is created while the template cannot be found or read, and the error says where to fix it', async () => {
	const missing = setup({ files: {}, folders: ['Daily'], daily: { folder: 'Daily', template: 'T/Gone' } });
	await assert.rejects(missing.notes.noteFor('2026-10-15'), /template "T\/Gone" was not found, so no daily note was made for 2026-10-15\. Fix the template in Settings → Daily notes/);
	await assert.rejects(missing.notes.noteFor('2026-10-15'), (err) => {
		assert.equal(errorText(err, MESSAGE_STRINGS.ko), '일일 노트 템플릿 "T/Gone" 파일을 찾을 수 없어 2026-10-15 일일 노트를 만들지 않았습니다. 설정 → 일일 노트에서 템플릿을 고치세요.');
		return true;
	}, 'said in Korean when shown in Korean');
	assert.deepEqual(missing.log, []);

	const nested = setup({ files: {}, folders: ['Daily'], daily: { folder: 'Daily', format: 'YYYY/YYYY-MM-DD', template: 'T/Gone' } });
	await assert.rejects(nested.notes.noteFor('2026-10-15'));
	assert.deepEqual(nested.log, [], 'not even the folders a nested format adds');

	const unsynced = setup({ files: { 'T/Daily.md': '# Work\n' }, folders: ['Daily'], daily: { folder: 'Daily', template: 'T/Daily' }, unreadable: ['T/Daily.md'] });
	await assert.rejects(unsynced.notes.noteFor('2026-10-15'), /template "T\/Daily\.md" could not be read \(EACCES\), so no daily note was made/);
	assert.deepEqual(unsynced.log, []);
});

test('the template is found by a normalized path, and an unreadable one counts as missing', async () => {
	const { notes } = setup({ files: { 'T/Daily.md': '# Work\n' }, daily: { template: '/T\\Daily' } });
	assert.deepEqual(await notes.templateHeadings(), { status: 'ok', path: 'T/Daily.md', h1s: ['Work'], subheadings: [], variableH1: false });
	const unreadable = setup({ files: { 'T/Daily.md': '# Work\n' }, daily: { template: 'T/Daily' }, unreadable: ['T/Daily.md'] });
	assert.deepEqual(await unreadable.notes.templateHeadings(), { status: 'missing', path: 'T/Daily.md', h1s: [] });
	const gone = setup({ files: {}, daily: { template: 'T/Daily' } });
	assert.equal((await gone.notes.templateHeadings()).status, 'missing');
});

test('with the core plugin off nothing is a daily note and nothing is created', async () => {
	const { notes, log } = setup({ files: { 'Daily/2026-10-15.md': '' }, daily: null });
	assert.equal(notes.dayOf(file('Daily/2026-10-15.md')), null);
	assert.equal(await notes.noteFor('2026-10-15'), null);
	assert.deepEqual(log, []);
	assert.deepEqual(notes.issues(), []);
});

test('with the vault root as the folder, only the path the format gives counts, where the core plugin creates it', async () => {
	const { notes, vault } = setup({ files: { 'Meetings/2026-10-15.md': '# Attendees\n', '2026-10-16.md': '' }, daily: { folder: '' } });
	assert.equal(notes.dayOf(file('Meetings/2026-10-15.md')), null);
	assert.equal(notes.dayOf(file('2026-10-16.md')), '2026-10-16');
	assert.equal(notes.find('2026-10-15'), null);
	assert.equal((await notes.noteFor('2026-10-15'))?.path, '2026-10-15.md');
	assert.equal(vault.getAbstractFileByPath('Meetings/2026-10-15.md') !== null, true);
	assert.deepEqual(notes.issues(), [], 'date-named notes in other folders are not warned about either');

	const nested = setup({ files: { '2026/10/2026-10-15.md': '' }, daily: { folder: '', format: 'YYYY/MM/YYYY-MM-DD' } });
	assert.equal(nested.notes.dayOf(file('2026/10/2026-10-15.md')), '2026-10-15', 'a format with folders still reads its own structure');
	assert.equal(nested.notes.dayOf(file('Old/2026-10-14.md')), null);
});

test('a renamed folder whose setting is not updated yet: an add creates nothing, says where to fix it, and the warning stays', async () => {
	const { notes, vault, log } = setup({ files: { 'Journal/2026-10-15.md': '# Work\n', 'Journal/2026-10-16.md': '' }, daily: { folder: 'Daily' } });
	await assert.rejects(notes.noteFor('2026-10-15'), /folder "Daily" does not exist.*in "Journal".*Settings → Daily notes/);
	await assert.rejects(notes.noteFor('2026-10-20'), /Settings → Daily notes/, 'a day without a note too: it would recreate the old folder');
	assert.deepEqual(log, []);
	assert.equal(vault.getAbstractFileByPath('Daily'), null);
	assert.deepEqual(notes.issues(), [{ kind: 'folder-missing', folder: 'Daily', caseVariant: null, elsewhere: 'Journal' }]);
	assert.deepEqual(notes.issues(), [{ kind: 'folder-missing', folder: 'Daily', caseVariant: null, elsewhere: 'Journal' }], 'not a one-time warning');

	// Each add looks again: once the folder exists (the user made it), adds go there.
	await vault.createFolder('Daily');
	assert.equal((await notes.noteFor('2026-10-20'))?.path, 'Daily/2026-10-20.md');
});

test('like the core plugin, a missing configured folder is never created, even in a vault with no daily notes yet', async () => {
	const { notes, log } = setup({ files: { 'Ideas.md': '' }, daily: { folder: 'Daily' } });
	await assert.rejects(notes.noteFor('2026-10-15'), /^Error: the daily notes folder "Daily" does not exist, so no note was made\. Fix the folder in Settings → Daily notes, or create "Daily"\.$/);
	assert.deepEqual(log, []);
	assert.deepEqual(notes.issues(), [{ kind: 'folder-missing', folder: 'Daily', caseVariant: null, elsewhere: null }]);
});

test('with the folder option empty, notes go where Obsidian puts new notes, and only the path the format gives counts there and at the root', async () => {
	const files = { 'Inbox/2026-10-15.md': '', 'Inbox/Old/2026-10-16.md': '', '2026-10-17.md': '' };
	const { notes, log } = setup({ files, daily: { folder: '' }, newFileFolder: 'Inbox' });
	assert.equal(notes.dayOf(file('Inbox/2026-10-15.md')), '2026-10-15');
	assert.equal(notes.dayOf(file('Inbox/Old/2026-10-16.md')), null, 'a shared folder: no sub-folders');
	assert.equal(notes.dayOf(file('2026-10-17.md')), '2026-10-17', 'the root, where the core plugin lists daily notes from (getFolder)');
	assert.equal(notes.folder(), '', 'no folder of its own to warn about when renamed');
	assert.equal((await notes.noteFor('2026-10-20'))?.path, 'Inbox/2026-10-20.md');
	assert.deepEqual(log, ['create Inbox/2026-10-20.md']);
	// A location for new notes that does not exist means the root, as in Obsidian.
	const root = setup({ files: { '2026-10-17.md': '' }, daily: { folder: '' }, newFileFolder: 'Gone' });
	assert.equal(root.notes.dayOf(file('2026-10-17.md')), '2026-10-17');
});

test('{{date}} is the date of the note, not the day it was created on', async () => {
	const { notes, contents } = setup({ files: { 'T.md': '{{date}} {{date:DD.MM}}\n' }, folders: ['Daily'], daily: { folder: 'Daily', template: 'T' } });
	const note = await notes.noteFor('2020-01-02');
	assert.equal(contents.get(note?.path ?? ''), '2020-01-02 02.01\n');
});

test('a note named in another app language is not read, but its day gets no second note, and the notes are counted in a warning', async () => {
	moment.locale('ko');
	const kst = setup({ files: { 'Daily/2026-10-15 Thu.md': '' }, folders: ['Daily'], daily: { folder: 'Daily', format: 'YYYY-MM-DD ddd' } });
	await assert.rejects(kst.notes.noteFor('2026-10-15'), /Daily\/2026-10-15 Thu\.md seems to be the daily note of 2026-10-15/, 'English names on a Korean app');
	moment.locale('en');

	const { notes, log } = setup({
		files: { 'Daily/2026-10-15 목.md': '# Work\n', 'Daily/2026-10-16 금.md': '', 'Daily/Ideas.md': '' },
		daily: { folder: 'Daily', format: 'YYYY-MM-DD ddd' },
	});
	assert.equal(notes.dayOf(file('Daily/2026-10-15 목.md')), null, 'recognition stays current-locale only');
	await assert.rejects(notes.noteFor('2026-10-15'), /Daily\/2026-10-15 목\.md seems to be the daily note of 2026-10-15.*"YYYY-MM-DD ddd"/);
	assert.deepEqual(log, []);
	assert.equal((await notes.noteFor('2026-10-17'))?.path, 'Daily/2026-10-17 Sat.md', 'a day without such a note is added as usual');
	assert.deepEqual(notes.issues(), [
		{ kind: 'locale-format', format: 'YYYY-MM-DD ddd' },
		{ kind: 'unrecognized-notes', folder: 'Daily', format: 'YYYY-MM-DD ddd', count: 2, example: 'Daily/2026-10-15 목.md' },
	]);
});

test('after a date format change, notes in the previous format get no second note and are counted in a warning', async () => {
	const files = { 'Daily/2026-10-15.md': '# Work\n- [ ] a\n', 'Daily/2026/2026-10-16.md': '' };
	const { notes, log } = setup({ files, daily: { folder: 'Daily', format: 'YYYY.MM.DD' } }, 'YYYY-MM-DD');
	assert.equal(notes.dayOf(file('Daily/2026-10-15.md')), null);
	await assert.rejects(notes.noteFor('2026-10-15'), /Daily\/2026-10-15\.md seems to be the daily note of 2026-10-15.*"YYYY\.MM\.DD".*Settings → Daily notes/);
	await assert.rejects(notes.noteFor('2026-10-16'), /Daily\/2026\/2026-10-16\.md/, 'in a sub-folder too');
	assert.equal((await notes.noteFor('2026-10-20'))?.path, 'Daily/2026.10.20.md');
	assert.deepEqual(log, ['create Daily/2026.10.20.md']);
	assert.deepEqual(notes.issues(), [{ kind: 'unrecognized-notes', folder: 'Daily', format: 'YYYY.MM.DD', count: 2, example: 'Daily/2026-10-15.md' }]);
});

test('without a known previous format, a common date name still keeps its day from a second note, unless it names two dates', async () => {
	const { notes } = setup({ files: { 'Daily/2026-10-15.md': '', 'Daily/03-04-2026.md': '', 'Daily/Plan 2026.md': '' }, daily: { folder: 'Daily', format: 'YYYY.MM.DD' } });
	await assert.rejects(notes.noteFor('2026-10-15'), /Daily\/2026-10-15\.md/);
	// 03-04-2026 is 3 April or 4 March: it is counted, but neither day is held back.
	assert.equal((await notes.noteFor('2026-03-04'))?.path, 'Daily/2026.03.04.md');
	assert.equal((await notes.noteFor('2026-04-03'))?.path, 'Daily/2026.04.03.md');
	const issue = notes.issues().find((i) => i.kind === 'unrecognized-notes');
	assert.equal(issue?.kind === 'unrecognized-notes' ? issue.count : 0, 2, '"Plan 2026" is not a date');
});

test('{{title}} is the formatted date, folders of a nested format included, as the core plugin fills it', async () => {
	const { notes, contents } = setup({ files: { 'T.md': '# {{title}}\n' }, folders: ['Daily'], daily: { folder: 'Daily', format: 'YYYY/MM/YYYY-MM-DD', template: 'T' } });
	const note = await notes.noteFor('2026-10-15');
	assert.equal(note?.path, 'Daily/2026/10/2026-10-15.md');
	assert.equal(contents.get(note?.path ?? ''), '# 2026/10/2026-10-15\n');
});

test('folder option empty, new notes in a folder: a daily note at the root counts, as core lists it, and gets no second note', async () => {
	const { notes, log } = setup({ files: { '2026-10-17.md': '# Work\n- old\n', 'Inbox/idea.md': '' }, daily: { folder: '' }, newFileFolder: 'Inbox' });
	assert.equal(notes.dayOf(file('2026-10-17.md')), '2026-10-17');
	assert.equal(notes.find('2026-10-17')?.path, '2026-10-17.md');
	assert.equal((await notes.noteFor('2026-10-17'))?.path, '2026-10-17.md');
	assert.deepEqual(log, []);
	// A note in either place is reused, and a stray at the root still holds its day back.
	const both = setup({ files: { 'Inbox/2026-10-15.md': '', '16.10.2026.md': '' }, daily: { folder: '' }, newFileFolder: 'Inbox' }, 'DD.MM.YYYY');
	assert.equal((await both.notes.noteFor('2026-10-15'))?.path, 'Inbox/2026-10-15.md');
	await assert.rejects(both.notes.noteFor('2026-10-16'), /^Error: 16\.10\.2026\.md seems to be the daily note of 2026-10-16/);
	assert.equal((await both.notes.noteFor('2026-10-17'))?.path, 'Inbox/2026-10-17.md');
	assert.deepEqual(both.log, ['create Inbox/2026-10-17.md']);
});

test('a previous format that does not name a day (caught mid-typing) never holds back monthly or yearly notes', async () => {
	const monthly = setup({ files: { 'Journal/2026-10-14.md': '', 'Journal/Monthly/2026-10.md': '' }, daily: { folder: 'Journal' } }, 'YYYY-MM');
	assert.equal((await monthly.notes.noteFor('2026-10-01'))?.path, 'Journal/2026-10-01.md');
	const yearly = setup({ files: { 'Journal/2026.md': '' }, daily: { folder: 'Journal' } }, 'YYYY');
	assert.equal((await yearly.notes.noteFor('2026-01-01'))?.path, 'Journal/2026-01-01.md');
});

test('typing a new format into the core settings box, as the 2 s poll sees it, keeps the real previous format', async () => {
	const files = { 'Journal/14.10.2026.md': '# Work\n', 'Journal/2026.md': '', 'Journal/Monthly/2026-10.md': '' };
	const history = { dailyNoteFormat: 'DD.MM.YYYY', previousDailyNoteFormat: '' };
	const mock = mockApp({ files, daily: { folder: 'Journal', format: 'DD.MM.YYYY' } });
	const notes = new DailyNotes(mock.app as unknown as App, (format) => previousFormat(history, format));
	const poll = () => confirmFormat(history, notes.format() ?? '', notes.noteCount());
	assert.equal(poll(), false, 'already confirmed');
	for (const format of ['Y', 'YY', 'YYYY', 'YYYY-MM', 'YYYY-MM-DD']) {
		mock.setDaily({ folder: 'Journal', format });
		poll();
	}
	assert.deepEqual(history, { dailyNoteFormat: 'DD.MM.YYYY', previousDailyNoteFormat: '' }, '"YYYY" and "YYYY-MM" recognized notes, but name no day');
	await assert.rejects(notes.noteFor('2026-10-14'), /Journal\/14\.10\.2026\.md seems to be the daily note of 2026-10-14/);
	assert.equal((await notes.noteFor('2026-10-01'))?.path, 'Journal/2026-10-01.md', 'the monthly note does not hold the 1st');
	assert.equal((await notes.noteFor('2026-01-01'))?.path, 'Journal/2026-01-01.md', 'nor the yearly note Jan 1');

	// Once notes exist in the new format it is confirmed, and the old one stays as the previous.
	notes.invalidate();
	assert.equal(poll(), true);
	assert.deepEqual(history, { dailyNoteFormat: 'YYYY-MM-DD', previousDailyNoteFormat: 'DD.MM.YYYY' });
	await assert.rejects(notes.noteFor('2026-10-14'), /14\.10\.2026/);
});

test('notes in another language are found for the day being added even when the index does not try that language', async () => {
	moment.locale('ko');
	moment.locale('en');
	const { notes, log } = setup({ files: { 'Daily/2026-10-15 목.md': '', 'Daily/2026-10-16 금.md': '' }, daily: { folder: 'Daily', format: 'YYYY-MM-DD ddd' } });
	assert.equal(notes.issues().find((i) => i.kind === 'unrecognized-notes'), undefined, 'the index alone tries English only');
	await assert.rejects(notes.noteFor('2026-10-16'), /2026-10-16 금\.md/);
	notes.invalidate();
	const issue = notes.issues().find((i) => i.kind === 'unrecognized-notes');
	assert.equal(issue?.kind === 'unrecognized-notes' ? issue.count : 0, 2, 'once found, the language is counted in the warning');
	assert.deepEqual(log, []);
});

test('a path is read as a daily note the way a file is, so a renamed note\'s old path can be checked', () => {
	const { notes } = setup({ files: {}, folders: ['Daily'], daily: { folder: 'Daily' } });
	assert.equal(notes.dayAt('Daily/2026-10-15.md'), '2026-10-15');
	assert.equal(notes.dayAt('Projects/2026-10-15.md'), null);
	assert.equal(setup({ files: {}, daily: null }).notes.dayAt('Daily/2026-10-15.md'), null);
});

test('folder option empty: notes named by date that hold a category H1 are moved daily notes, warned about by their folder, and their days get no second note', async () => {
	const files = {
		'일일 노트/2026-12-07.md': '# 업무\n',
		'일일 노트/2026-12-08.md': '',
		'일일 노트/2026-12-09.md': '# 업무\n- [ ] 회의\n',
		'Templates/Daily.md': '# 업무\n',
		'회의 메모.md': '',
	};
	const { notes, log, reads } = setup({ files, daily: { folder: '', template: 'Templates/Daily' } }, '', ['업무']);
	assert.equal(notes.dayOf(file('일일 노트/2026-12-09.md')), null, 'still not read, as the core plugin does not read it');
	assert.equal(notes.find('2026-12-09'), null);
	assert.deepEqual(notes.issues(), [{ kind: 'moved-notes', folders: ['일일 노트'], count: 2 }], 'the empty note has no category, so it is not one');
	await assert.rejects(
		notes.noteFor('2026-12-09'),
		/^Error: 일일 노트\/2026-12-09\.md seems to be the daily note of 2026-12-09 \(it has your template's headings\), but no daily notes folder is set.*kept in "일일 노트", set New file location to it in Settings → Daily notes\.$/,
	);
	assert.deepEqual(log, [], 'no second note at the root');
	assert.equal(reads.size, 0, 'the headings came from the metadata cache');
	assert.equal((await notes.noteFor('2026-12-08'))?.path, '2026-12-08.md', 'a note named by date without a category is not a daily note');
	assert.equal((await notes.noteFor('2026-12-20'))?.path, '2026-12-20.md', 'a day with no such note is added as before');

	// Filed by year and month, the notes add up to the folder above them; any H1 the template had counts.
	const nested = setup(
		{ files: { 'Journal/2026/11/2026-11-30.md': '# Work', 'Journal/2026/12/2026-12-01.md': '# Work', 'Journal/2026/12/2026-12-02.md': '# Life\n' }, daily: { folder: '' } },
		'',
		['Work', 'Life'],
	);
	assert.deepEqual(nested.notes.issues(), [{ kind: 'moved-notes', folders: ['Journal/2026'], count: 3 }]);
	await assert.rejects(nested.notes.noteFor('2026-11-30'), /Journal\/2026\/11\/2026-11-30\.md.*"Journal\/2026"/);
	assert.deepEqual(setup({ files: { 'Journal/2026-12-01.md': '# Work' }, daily: { folder: '' } }).notes.issues(), [], 'no categories known yet, so nothing looks like a daily note');
});

test('folder option empty: the moved days stay guarded however many daily notes the root gains', async () => {
	// v5-review: the count rule turned the guard off once adds on other days made as many root notes.
	const files: Record<string, string> = {
		'Daily notes/2026-12-07.md': '# Work\n',
		'Daily notes/2026-12-08.md': '# Work\n# Life\n',
		'Daily notes/2026-12-09.md': '# Work\n- [ ] Meeting\n',
		'Templates/Daily.md': '# Work\n# Life\n',
	};
	const { notes, log } = setup({ files, daily: { folder: '', template: 'Templates/Daily' } }, '', ['Work', 'Life']);
	const warned = [{ kind: 'moved-notes', folders: ['Daily notes'], count: 3 }];
	assert.deepEqual(notes.issues(), warned);
	// Entries added to days without a note, and core's own today's note, fill the root.
	for (const day of ['2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24']) {
		assert.equal((await notes.noteFor(day))?.path, `${day}.md`);
		notes.invalidate(); // what the plugin does on the vault's create event
	}
	assert.equal(notes.noteCount(), 5, 'the root now holds more daily notes than the folder');
	assert.deepEqual(notes.issues(), warned, 'still warned');
	await assert.rejects(notes.noteFor('2026-12-09'), /no daily notes folder is set/);
	assert.ok(!log.includes('create 2026-12-09.md'), 'no root duplicate of Daily notes/2026-12-09.md');
});

test('folder option empty: meeting notes named by date never warn and never block, however many there are', async () => {
	// v4-retest: 10 notes in 회의/ beside 4 root daily notes were taken for moved daily notes.
	const files: Record<string, string> = { 'Templates/Daily.md': '# 업무\n# 개인\n' };
	for (const day of ['2026-12-03', '2026-12-05', '2026-12-06', '2026-12-08']) files[`${day}.md`] = '# 업무\n';
	for (const day of ['11-03', '11-10', '11-17', '11-24', '12-01', '12-02', '12-03', '12-04', '12-07', '12-08']) files[`회의/2026-${day}.md`] = '## 참석자\n- 지현\n## 안건\n- 예산\n';
	files['회의/2026-12-01.md'] = '# 주간 회의\n- 안건\n';
	const { notes, log } = setup({ files, daily: { folder: '', template: 'Templates/Daily' } }, '', ['업무', '개인']);
	assert.deepEqual(notes.issues(), []);
	assert.equal((await notes.noteFor('2026-12-08'))?.path, '2026-12-08.md', 'a day with a daily note uses it');
	assert.equal((await notes.noteFor('2026-12-02'))?.path, '2026-12-02.md', 'a day with only a meeting note gets its daily note');
	assert.equal((await notes.noteFor('2026-12-01'))?.path, '2026-12-01.md', 'an H1 that is not a category does not make a daily note');
	assert.deepEqual(log, ['create 2026-12-02.md', 'create 2026-12-01.md']);
});

test('folder option empty: in each folder only the notes with a category count, and every such folder is named', async () => {
	const files = {
		'Notes/2026-12-01.md': '# Work\n- [ ] Send report\n',
		'Notes/2026-12-02.md': '## Agenda\n- Budget\n',
		'Archive/2025/2025-01-01.md': '# Life\n',
		'Archive/2025/2025-01-02.md': '---\ntags: [daily]\n---\n# Life\n- Gym\n',
		'Archive/2025/2025-01-03.md': '# Life\n',
		'2026-12-05.md': '# Work\n',
	};
	const { notes, log } = setup({ files, daily: { folder: '' } }, '', ['Work', 'Life']);
	assert.deepEqual(notes.issues(), [{ kind: 'moved-notes', folders: ['Archive/2025', 'Notes'], count: 4 }], 'most notes first');
	await assert.rejects(notes.noteFor('2025-01-02'), /Archive\/2025\/2025-01-02\.md.*kept in "Archive\/2025"/);
	await assert.rejects(notes.noteFor('2026-12-01'), /Notes\/2026-12-01\.md.*kept in "Notes"/);
	assert.equal((await notes.noteFor('2026-12-02'))?.path, '2026-12-02.md', 'the meeting note beside them is not a daily note');
	assert.equal((await notes.noteFor('2026-12-05'))?.path, '2026-12-05.md');
	assert.deepEqual(log, ['create 2026-12-02.md']);
});

test('a note the metadata cache has not indexed yet is read from its file: its day gets no second note, and the warning follows', async () => {
	const files = { 'Daily/2026-12-07.md': '# Work\n', 'Daily/2026-12-09.md': '# Work\n- [ ] Meeting\n', 'Meetings/2026-12-10.md': '## Agenda\n' };
	const mock = setup({ files, daily: { folder: '' }, uncached: Object.keys(files) }, '', ['Work']);
	const { notes } = mock;
	assert.deepEqual(notes.issues(), [], 'not known yet');
	await assert.rejects(notes.noteFor('2026-12-09'), /Daily\/2026-12-09\.md seems to be the daily note of 2026-12-09/, 'read at once, not after the cache');
	assert.equal((await notes.noteFor('2026-12-10'))?.path, '2026-12-10.md', 'a meeting note read from its file is not one');
	assert.ok(mock.changed.count >= 1, 'the calendar is told once the files were read');
	assert.deepEqual(notes.issues(), [{ kind: 'moved-notes', folders: ['Daily'], count: 2 }]);
	const reads = mock.reads.get('Daily/2026-12-07.md');
	notes.invalidate();
	notes.issues();
	assert.equal(mock.reads.get('Daily/2026-12-07.md'), reads, 'read once, not on every rebuild');

	// Once the cache has the note, its headings decide, and a change of them is picked up.
	mock.contents.set('Daily/2026-12-07.md', '## Notes\n');
	mock.index('Daily/2026-12-07.md');
	assert.equal(notes.headingsChanged(file('Daily/2026-12-07.md')), true);
	assert.deepEqual(notes.issues(), [{ kind: 'moved-notes', folders: ['Daily'], count: 1 }]);
	assert.equal(notes.headingsChanged(file('Daily/2026-12-07.md')), false, 'nothing changed since');
	assert.equal(notes.headingsChanged(file('Meetings/2026-12-10.md')), false);
});

test('folder set: daily notes left at the root when it was set are warned about, and their days get no second note in it', async () => {
	// v4-retest: an add while the moved-notes warning showed made a root note, which the folder later
	// left out, and "Create note" then made a second note for that day inside the folder.
	const files = {
		'일일 노트/2026-12-07.md': '# 업무\n',
		'2026-12-16.md': '# 업무\n- 다른 날 일정\n',
		'2026-12-17.md': '회의록\n',
		'Projects/2026-12-18.md': '# 업무\n',
		'Inbox/2026-12-19.md': '# 업무\n',
	};
	const { notes, log } = setup({ files, daily: { folder: '일일 노트' }, newFileFolder: 'Inbox' }, '', ['업무']);
	assert.deepEqual(notes.issues(), [{ kind: 'notes-outside', folder: '일일 노트', places: ['', 'Inbox'], count: 2 }]);
	await assert.rejects(
		notes.noteFor('2026-12-16'),
		/^Error: 2026-12-16\.md seems to be the daily note of 2026-12-16 \(it has your template's headings\), but it is outside the daily notes folder "일일 노트".* Move it into "일일 노트"\.$/,
	);
	await assert.rejects(notes.noteFor('2026-12-19'), /Inbox\/2026-12-19\.md/, 'the location for new notes, where they went too');
	assert.equal((await notes.noteFor('2026-12-17'))?.path, '일일 노트/2026-12-17.md', 'no category, no daily note');
	assert.equal((await notes.noteFor('2026-12-18'))?.path, '일일 노트/2026-12-18.md', 'another folder is not where daily notes were left');
	assert.deepEqual(log, ['create 일일 노트/2026-12-17.md', 'create 일일 노트/2026-12-18.md']);

	const old = setup({ files: { 'Daily/2026-10-01.md': '', 'Old/2026-10-15.md': '# Work', 'Old/2026-10-16.md': '# Work', 'Old/2026-10-17.md': '# Work' }, daily: { folder: 'Daily' } }, '', ['Work']);
	assert.deepEqual(old.notes.issues(), [], 'notes filed in another folder never count');
});

test('folder set, format with folders: daily notes left where the format put them under the root or the location for new notes are guarded', async () => {
	// g3-gate: with `YYYY/MM/YYYY-MM-DD` the core plugin put notes at `2026/12/2026-12-16.md` while the
	// option was empty; once it was set, that note's day got a second note in the folder.
	const files = {
		'Daily/2026/12/2026-12-07.md': '# Work\n',
		'2026/12/2026-12-16.md': '# Work\n- [ ] Added on another day\n',
		'Inbox/2026/12/2026-12-17.md': '# Work\n',
		'2026-12-18.md': '# Work\n',
		'Projects/Q4/2026-12-19.md': '# Work\n',
		'2026/12/meeting 2026-12-20.md': '# Work\n',
	};
	const { notes, log } = setup({ files, daily: { folder: 'Daily', format: 'YYYY/MM/YYYY-MM-DD' }, newFileFolder: 'Inbox' }, '', ['Work']);
	assert.deepEqual(notes.issues(), [{ kind: 'notes-outside', folder: 'Daily', places: ['', '2026/12', 'Inbox/2026/12'], count: 3 }]);
	await assert.rejects(notes.noteFor('2026-12-16'), /^Error: 2026\/12\/2026-12-16\.md seems to be the daily note of 2026-12-16/);
	await assert.rejects(notes.noteFor('2026-12-17'), /Inbox\/2026\/12\/2026-12-17\.md/);
	await assert.rejects(notes.noteFor('2026-12-18'), /2026-12-18\.md/, 'a note directly in the root still counts');
	assert.equal((await notes.noteFor('2026-12-19'))?.path, 'Daily/2026/12/2026-12-19.md', 'not where the format puts notes');
	assert.equal((await notes.noteFor('2026-12-20'))?.path, 'Daily/2026/12/2026-12-20.md', 'not named by the format');
	assert.deepEqual(log.filter((line) => line.startsWith('create')), ['create Daily/2026/12/2026-12-19.md', 'create Daily/2026/12/2026-12-20.md']);
	assert.equal(notes.find('2026-12-07')?.path, 'Daily/2026/12/2026-12-07.md', 'the notes in the folder are read as before');
});

test('all() lists every daily note the format recognizes, and none with the core plugin off', () => {
	const { notes } = setup({ files: { 'Daily/2026-10-15.md': '', 'Daily/2026/2026-10-16.md': '', 'Daily/Ideas.md': '', 'Other/2026-10-17.md': '' }, daily: { folder: 'Daily' } });
	assert.deepEqual(notes.all().map((f) => f.path).sort(), ['Daily/2026-10-15.md', 'Daily/2026/2026-10-16.md']);
	assert.deepEqual(setup({ files: { 'Daily/2026-10-15.md': '' }, daily: null }).notes.all(), []);
});
