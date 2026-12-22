import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { register } from 'node:module';
import { join } from 'node:path';
import { beforeEach, test } from 'node:test';
import type * as Mock from './helpers/obsidian-mock';
import type { EditOrigin } from '../src/main';

// `obsidian` exists only inside the app; map it to the test double before loading the code under test.
register('./helpers/obsidian-hooks.ts', import.meta.url);
const { notices } = (await import('obsidian')) as unknown as typeof Mock;
const { startPlugin } = await import('./helpers/pluginApp');

const [MON, TUE] = ['2026-12-21', '2026-12-22'] as const;
const [A, B] = [`${MON}.md`, `${TUE}.md`];
const NOTES = { [A]: '# Work\n- [ ] Report ~12-23\n- [ ] Budget\n\n# Home\n', [B]: '# Work\n- [ ] There\n\n# Home\n' };
const from = { view: { shows: () => true, showsAny: () => true, showDay: () => {} } } as unknown as EditOrigin;

type Running = Awaited<ReturnType<typeof startPlugin>>;
type Path = [name: string, note: string, prepare: (app: Running) => Promise<() => Promise<void>>];

/** Every edit that writes to a note, with the note it writes to that is spoiled before it runs. The names are the methods of main.ts. */
const PATHS: Path[] = [
	['addEntry', A, async ({ plugin }) => () => plugin.addEntry({ title: 'New', start: MON, end: MON, task: true } as Parameters<typeof plugin.addEntry>[0], 'Work', true)],
	['setEntryTask', A, async ({ plugin, entry }) => ((e) => () => plugin.setEntryTask(e, true))(entry('Report'))],
	['setEntryTitle', A, async ({ plugin, entry }) => ((e) => () => plugin.setEntryTitle(e, 'X'))(entry('Report'))],
	['setEntryEnd', A, async ({ plugin, entry }) => ((e) => () => plugin.setEntryEnd(e, TUE))(entry('Report'))],
	['changeEntryDates', A, async ({ plugin, entry }) => ((e) => () => plugin.changeEntryDates(e, MON, TUE))(entry('Report'))],
	['convertEntry', A, async ({ plugin, entry }) => ((e) => () => plugin.convertEntry(e, false, from))(entry('Report'))],
	['changeEntryKind', A, async ({ plugin, entry }) => ((e) => () => plugin.changeEntryKind(e, 'Home', from))(entry('Report'))],
	['removeEntry', A, async ({ plugin, entry }) => ((e) => () => plugin.removeEntry(e, from))(entry('Report'))],
	['copyEntryTo', B, async ({ plugin, entry }) => ((e) => () => plugin.copyEntryTo(e, TUE, from))(entry('Report'))],
	['moveEntry', A, async ({ plugin, entry }) => ((e) => () => plugin.moveEntry(e, TUE, from))(entry('Report'))],
	['moveEntry', B, async ({ plugin, entry }) => ((e) => () => plugin.moveEntry(e, TUE, from))(entry('Report'))],
	['putBack', A, async ({ plugin, entry }) => {
		await plugin.removeEntry(entry('Report'), from);
		const id = plugin.deletions.list()[0]?.id;
		return () => plugin.undoDelete(id);
	}],
	['putBack', A, async ({ plugin, entry }) => {
		await plugin.moveEntry(entry('Report'), TUE, from);
		const id = plugin.deletions.list()[0]?.id;
		return () => plugin.undoDelete(id);
	}],
	['putBack', B, async ({ plugin, entry }) => {
		await plugin.moveEntry(entry('Report'), TUE, from);
		const id = plugin.deletions.list()[0]?.id;
		return () => plugin.undoDelete(id);
	}],
];

const SPOILS: [string, (text: string) => string, RegExp][] = [
	['an unclosed code block', (text) => `${text}\n\`\`\`\ncode\n`, /unclosed code block/],
	['unclosed front matter', (text) => `---\ntags: x\n${text}`, /unclosed frontmatter/],
];

beforeEach(() => {
	notices.length = 0;
});

for (const [what, spoil, reason] of SPOILS) {
	for (const place of ['closed', 'source', 'preview'] as const) {
		test(`every edit refuses a note with ${what}, ${place === 'closed' ? 'closed' : place === 'source' ? 'open in the editor' : 'in reading view'}`, async () => {
			for (const [name, note, prepare] of PATHS) {
				const app = await startPlugin(NOTES);
				const tabs = place === 'closed' ? [] : [A, B].map((path) => app.open(path, place));
				const edit = await prepare(app);
				for (const tab of tabs) await tab.save();
				const spoiled = spoil(app.disk(note) ?? '');
				if (place === 'source') tabs.find((tab) => tab.file.path === note)?.edit(spoiled);
				else app.write(note, spoiled);
				await app.settle();
				const seen = () => [A, B].map((path) => app.tabs.find((tab) => tab.file.path === path)?.getViewData() ?? app.disk(path));
				const before = seen();
				assert.ok(before.includes(spoiled), name);
				notices.length = 0;
				await edit();
				assert.deepEqual(seen(), before, `${name} wrote`);
				assert.equal(notices.length, 1, `${name} says so once`);
				// An Undo needs the note exactly as it was left, so it has its own words for any change of it.
				assert.match(notices[0] ?? '', name === 'putBack' ? /note changed since/ : reason, name);
			}
		});
	}
}

test('no way to write to a note is missing above: each goes through rewriteNote or rewriteLine, called by an edit in the list', () => {
	const files = readdirSync('src', { recursive: true, encoding: 'utf8' }).filter((file) => file.endsWith('.ts'));
	const code = new Map(files.map((file) => [file.replace(/\\/g, '/'), readFileSync(join('src', file), 'utf8')]));
	const having = (pattern: RegExp) => [...code].filter(([, text]) => pattern.test(text)).map(([file]) => file);
	assert.deepEqual(having(/\bvault\s*\.\s*(process|modify|append)\w*\(|\badapter\s*\.\s*(append|process)\(|\.(replaceRange|setLine|replaceSelection|processFrontMatter|transaction)\(|\beditor\??\.setValue\(/), ['data/noteWrites.ts']);
	assert.deepEqual(having(/\bvault\s*\.\s*create\(/), ['data/DailyNotes.ts'], 'a note is only made, from its template');
	assert.deepEqual(having(/\b(rewriteNote|rewriteLine)\(/).sort(), ['data/noteWrites.ts', 'main.ts']);

	const callers = new Set<string>();
	let method = '';
	for (const line of (code.get('main.ts') ?? '').split(/\r?\n/)) {
		method = /^\t(?:(?:private|public|async|static|override) )*(\w+)\(.*\{$/.exec(line)?.[1] ?? method;
		if (/\b(rewriteNote|rewriteLine)\(/.test(line)) callers.add(method);
	}
	const listed = new Set(PATHS.map(([name]) => name));
	assert.deepEqual([...callers].filter((name) => !listed.has(name)), [], 'an edit that writes is not tested above');
	assert.ok(callers.size >= 10, `the calls are found: ${[...callers].join(', ')}`);
});
