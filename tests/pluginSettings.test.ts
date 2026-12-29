import assert from 'node:assert/strict';
import { register } from 'node:module';
import { beforeEach, test } from 'node:test';
import type * as Mock from './helpers/obsidian-mock';
import { DEFAULT_SETTINGS, mergeSettings, sanitizeSettings } from '../src/settingsData';

// `obsidian` exists only inside the app; map it to the test double before loading the code under test.
register('./helpers/obsidian-hooks.ts', import.meta.url);
const { notices } = (await import('obsidian')) as unknown as typeof Mock;
const { DATA, DIR, startPlugin } = await import('./helpers/pluginApp');

const NOTE = { '2026-12-21.md': '# Work\n- [ ] Report\n' };
const kinds = (work: string, home = 'blue') => [
	{ name: 'Work', enabled: true, color: work },
	{ name: 'Home', enabled: true, color: home },
];
const SETTINGS = { settingsLanguage: 'en', weekStart: 0, kinds: kinds('green'), templateH1s: ['Work', 'Home'] };

beforeEach(() => {
	notices.length = 0;
});

test('settings changed on another device are taken up while the plugin runs, and nothing is written back', async () => {
	const app = await startPlugin(NOTE, SETTINGS);
	const { settings } = app.plugin;
	const theirs = JSON.stringify({ ...app.saved(), settingsLanguage: 'ko', weekStart: 1, kinds: kinds('red') });
	app.data.set(DATA, theirs);
	await app.plugin.onExternalSettingsChange();
	assert.equal(app.plugin.settings, settings, 'the same object, which open views hold on to');
	assert.equal(settings.settingsLanguage, 'ko');
	assert.equal(settings.weekStart, 1);
	assert.equal(app.plugin.activeKinds()[0]?.color, 'red');
	assert.equal(app.data.get(DATA), theirs);
});

test('a save takes up what changed in the file before Obsidian told of it, and writes only what changed here', async () => {
	const app = await startPlugin(NOTE, SETTINGS);
	app.data.set(DATA, JSON.stringify({ ...app.saved(), weekStart: 1, kinds: kinds('red') }));
	app.plugin.settings.lastKind = 'Home';
	const home = app.plugin.settings.kinds[1];
	assert.ok(home);
	home.color = 'purple';
	await app.plugin.saveSettings();
	const saved = app.saved();
	assert.equal(saved.weekStart, 1);
	assert.equal(saved.lastKind, 'Home');
	assert.deepEqual(saved.kinds, kinds('red', 'purple'));
	assert.equal(app.plugin.settings.weekStart, 1);
});

test('two devices whose templates differ do not answer each other for ever: taking settings up saves nothing', async () => {
	const app = await startPlugin(NOTE, SETTINGS);
	const theirs = JSON.stringify({ ...app.saved(), templateH1s: ['Work', 'Home', 'New'], kinds: [...kinds('green'), { name: 'New', enabled: true, color: 'red' }] });
	app.data.set(DATA, theirs);
	await app.plugin.onExternalSettingsChange();
	await app.plugin.refresh();
	assert.equal(app.data.get(DATA), theirs);
	assert.deepEqual(app.plugin.activeKinds().map((k) => k.name), ['Work', 'Home'], 'this device still follows its own template');
});

test('merging settings: a kind deleted there goes, one deleted here stays deleted, one new there comes', () => {
	const of = (names: string[]) => sanitizeSettings({ kinds: names.map((name) => ({ name, enabled: true, color: 'red' })) });
	const merged = mergeSettings(of(['A', 'B', 'C']), of(['A', 'B', 'Mine']), of(['A', 'C', 'Theirs']));
	assert.deepEqual(merged.kinds.map((k) => k.name), ['A', 'Mine', 'Theirs']);
	assert.equal(DEFAULT_SETTINGS.kinds.length, 0);
});

const copies = (data: Map<string, string>) => [...data.keys()].filter((path) => path !== DATA);

for (const [what, bad] of [['cut short', '{"weekStart":1,"kinds":[{"name":"Work",'], ['empty', ''], ['a list', '[1]']] as const) {
	test(`a damaged data.json (${what}) is copied beside itself before anything is written, and a notice says where`, async () => {
		const app = await startPlugin(NOTE, bad);
		for (let i = 0; i < 40 && app.data.get(DATA) === bad; i++) await app.settle();
		const [copy, ...more] = copies(app.data);
		assert.ok(copy !== undefined && copy.startsWith(`${DIR}/data-damaged-`));
		assert.deepEqual(more, []);
		assert.equal(app.data.get(copy), bad);
		assert.equal(notices.length, 1);
		assert.ok(notices[0]?.includes(copy));
		assert.equal(app.saved().weekStart, 0, 'a sound file is in its place');
	});
}

test('a data.json damaged while the plugin runs is copied by the next save, which keeps the settings in use', async () => {
	const app = await startPlugin(NOTE, SETTINGS);
	app.data.set(DATA, '{"week');
	await app.plugin.onExternalSettingsChange();
	assert.equal(app.data.get(DATA), '{"week');
	await app.plugin.saveSettings();
	await app.plugin.saveSettings();
	const [copy, ...more] = copies(app.data);
	assert.equal(app.data.get(copy ?? ''), '{"week');
	assert.deepEqual(more, []);
	assert.equal(notices.length, 1);
	assert.deepEqual(app.saved().kinds, kinds('green'));
});

test('a damaged data.json that cannot be copied is never written over, and that is said once', async () => {
	const app = await startPlugin(NOTE, SETTINGS);
	app.data.set(DATA, '{"week');
	app.blocked.copy = true;
	await app.plugin.saveSettings();
	await app.plugin.saveSettings();
	assert.equal(app.data.get(DATA), '{"week');
	assert.equal(notices.length, 1);
	assert.match(notices[0] ?? '', /ENOSPC/);
	app.blocked.copy = false;
	await app.plugin.saveSettings();
	assert.equal(copies(app.data).length, 1);
	assert.deepEqual(app.saved().kinds, kinds('green'));
});

test('a file that is only half written by a sync is read again, not taken for damaged', async () => {
	const app = await startPlugin(NOTE, SETTINGS);
	const theirs = JSON.stringify({ ...app.saved(), weekStart: 1 });
	app.data.set(DATA, theirs.slice(0, 20));
	const saving = app.plugin.saveSettings();
	app.data.set(DATA, theirs);
	await saving;
	assert.equal(app.saved().weekStart, 1);
	assert.deepEqual([copies(app.data), notices], [[], []]);
});

test('a first install starts the week as Obsidian\'s locale does; settings there are, sound or damaged, see no change', async () => {
	const { moment } = (await import('obsidian')) as unknown as { moment: { localeData: () => { firstDayOfWeek: () => number } } };
	const real = moment.localeData;
	try {
		for (const [first, start] of [[1, 1], [0, 0], [6, 0]] as const) {
			moment.localeData = () => ({ firstDayOfWeek: () => first });
			assert.equal((await startPlugin(NOTE)).plugin.settings.weekStart, start, `locale starting on ${first}`);
			assert.equal((await startPlugin(NOTE, { weekStart: 1 })).plugin.settings.weekStart, 1);
			assert.equal((await startPlugin(NOTE, { weekStart: 0 })).plugin.settings.weekStart, 0);
			assert.equal((await startPlugin(NOTE, { barStyle: 'line' })).plugin.settings.weekStart, 0, 'saved before by a version that left it out');
			assert.equal((await startPlugin(NOTE, '{"week')).plugin.settings.weekStart, 0);
		}
	} finally {
		moment.localeData = real;
	}
});

test('a change whose save failed is kept, and saved by the next one', async () => {
	const app = await startPlugin(NOTE, SETTINGS);
	const write = app.app.vault.adapter.write;
	app.app.vault.adapter.write = async () => {
		throw new Error('EBUSY');
	};
	app.plugin.settings.maxLanes = 5;
	await assert.rejects(app.plugin.persistSettings(), /EBUSY/);
	app.app.vault.adapter.write = write;
	await app.plugin.persistSettings();
	assert.deepEqual([app.plugin.settings.maxLanes, app.saved().maxLanes], [5, 5]);
});
