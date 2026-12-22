import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import { relative } from 'node:path';
import { beforeEach, test } from 'node:test';
import ts from 'typescript';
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

/** The methods of Obsidian's (and CodeMirror's) classes that can change a note or a file. */
const WRITERS = /^(process|modify|append|create|write|trash|delete|remove|rmdir|mkdir|rename|copy|processFrontMatter|replace|set(Line|Value|ViewData)|transaction|exec|undo|redo|dispatch)/;
const CLASSES = ['Vault', 'DataAdapter', 'FileSystemAdapter', 'CapacitorAdapter', 'FileManager', 'Editor', 'MarkdownView', 'MarkdownEditView', 'TextFileView', 'EditorView'];

/**
 * Every call in the plugin's source that can write, as `file: Class.method`, and every method of a
 * class that calls `rewriteNote` or `rewriteLine`. Read with the compiler, so neither how a call is
 * laid out nor what its receiver is named matters; a write on a value of type `any` counts too.
 */
function writesIn(sources: Record<string, string> = {}): { raw: string[]; callers: string[] } {
	const config = ts.parseJsonConfigFileContent(ts.readConfigFile('tsconfig.json', (path) => ts.sys.readFile(path)).config, ts.sys, '.');
	const host = ts.createCompilerHost(config.options);
	const read = host.readFile.bind(host);
	host.readFile = (path) => sources[relative('src', path).replace(/\\/g, '/')] ?? read(path);
	const program = ts.createProgram(['src/main.ts'], { ...config.options, noEmit: true }, host);
	const checker = program.getTypeChecker();
	const raw = new Set<string>();
	const callers = new Set<string>();
	for (const file of program.getSourceFiles()) {
		const name = relative('src', file.fileName).replace(/\\/g, '/');
		if (name.startsWith('..')) continue;
		const visit = (node: ts.Node): void => {
			if (ts.isIdentifier(node) && ['rewriteNote', 'rewriteLine'].includes(node.text) && name !== 'data/noteWrites.ts' && !ts.isImportSpecifier(node.parent)) {
				const member = ts.findAncestor(node, ts.isClassElement);
				callers.add(member?.name && name === 'main.ts' ? member.name.getText(file) : `${name}: outside a method`);
			}
			// Named, not only called: `const { process } = vault` or passing it on would go unseen.
			const method = ts.isPropertyAccessExpression(node) ? node.name : ts.isBindingElement(node) ? node.propertyName ?? node.name : null;
			if (method && ts.isIdentifier(method) && WRITERS.test(method.text)) {
				const of = checker.getNonNullableType(checker.getTypeAtLocation(ts.isPropertyAccessExpression(node) ? node.expression : node.parent));
				const owners = (of.getProperty(method.text)?.declarations ?? []).map((declaration) => (declaration.parent as Partial<ts.ClassDeclaration>).name?.text ?? '');
				if ((of.flags & ts.TypeFlags.Any) !== 0) raw.add(`${name}: any.${method.text}`);
				for (const owner of owners) if (CLASSES.includes(owner)) raw.add(`${name}: ${owner}.${method.text}`);
			}
			if (ts.isElementAccessExpression(node) && CLASSES.includes(checker.getNonNullableType(checker.getTypeAtLocation(node.expression)).symbol?.name ?? '')) raw.add(`${name}: ${node.getText(file)}`);
			ts.forEachChild(node, visit);
		};
		visit(file);
	}
	return { raw: [...raw].sort(), callers: [...callers].sort() };
}

const RAW = [
	'data/DailyNotes.ts: FileManager.trashFile',
	'data/DailyNotes.ts: Vault.create',
	'data/DailyNotes.ts: Vault.createFolder',
	'data/noteWrites.ts: Editor.replaceRange',
	'data/noteWrites.ts: Editor.setLine',
	'data/noteWrites.ts: Vault.process',
	'main.ts: DataAdapter.copy',
	'main.ts: EditorView.dispatch',
];

test('no way to write to a note is missing above: each goes through rewriteNote or rewriteLine, called by an edit in the list', () => {
	const { raw, callers } = writesIn();
	assert.deepEqual(raw, RAW, 'a note is made, or a new one trashed, in DailyNotes; a damaged data.json is copied, and the cursor put on the line right-clicked, in main');
	const listed = new Set(PATHS.map(([name]) => name));
	assert.deepEqual(callers.filter((name) => !listed.has(name)), [], 'an edit that writes is not tested above');
	assert.ok(callers.length >= 10, `the calls are found: ${callers.join(', ')}`);
});

test('that check sees a write however it is written', () => {
	const main = readFileSync('src/main.ts', 'utf8').replace(/\r\n/g, '\n');
	const added = `	async sneak(
		path: string,
	): Promise<void> {
		await rewriteNote(this.app, path, (text) => text);
		await this.app.vault.adapter.write(path, '');
		await this.app.vault.adapter.writeBinary(path, new ArrayBuffer(0));
		const ed = openEditor(this.app, path);
		ed?.setValue('');
		const { modify } = this.app.vault;
		void modify;
		await (this.app as any).vault.adapter.append(path, '');
	}
`;
	const at = main.indexOf('	async addEntry(');
	assert.ok(at > 0);
	const doc = main.lastIndexOf('	/**', at);
	const { raw, callers } = writesIn({ 'main.ts': main.slice(0, doc) + added + main.slice(doc) });
	assert.ok(callers.includes('sneak'));
	assert.deepEqual(raw.filter((write) => !RAW.includes(write)), ['main.ts: DataAdapter.write', 'main.ts: DataAdapter.writeBinary', 'main.ts: Editor.setValue', 'main.ts: Vault.modify', 'main.ts: any.append']);
});
