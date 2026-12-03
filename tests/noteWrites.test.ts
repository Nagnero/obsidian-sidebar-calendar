import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { App } from 'obsidian';
import { noteText, rewriteLine, rewriteNote } from '../src/data/noteWrites';

/** Notes on disk by path, and the ones open in an editor (their text by path). */
function fakeApp(disk: Record<string, string>, open: Record<string, string> = {}) {
	const app = {
		vault: {
			getFileByPath: (path: string) => (path in disk ? { path } : null),
			read: async (file: { path: string }) => disk[file.path] ?? '',
			process: async (file: { path: string }, fn: (text: string) => string) => (disk[file.path] = fn(disk[file.path] ?? '')),
		},
		workspace: {
			getLeavesOfType: () => Object.keys(open).map((path) => ({
				view: {
					file: { path },
					editor: {
						getValue: () => open[path],
						setLine: (line: number, text: string) => {
							const lines = (open[path] ?? '').split('\n');
							lines[line] = text;
							open[path] = lines.join('\n');
						},
						offsetToPos: (offset: number) => offset,
						replaceRange: (text: string, from: number, to: number) => {
							const before = open[path] ?? '';
							open[path] = before.slice(0, from) + text + before.slice(to);
						},
					},
				},
			})),
		},
	} as unknown as App;
	return { app, disk, open };
}

test('a line edit that finds the entry changed says so instead of doing nothing, in an open note and on disk', async () => {
	const { app, disk, open } = fakeApp({ 'a.md': '# Work\n- [ ] A\n' }, { 'b.md': '# Work\n- [ ] B\n' });
	await assert.rejects(rewriteLine(app, 'a.md', 1, () => null), /a\.md changed since the calendar showed it\. Try again\./);
	assert.equal(disk['a.md'], '# Work\n- [ ] A\n');
	await assert.rejects(rewriteLine(app, 'b.md', 1, () => null), /b\.md changed/);
	await assert.rejects(rewriteLine(app, 'gone.md', 1, (text) => text), /gone\.md was not found/);

	await rewriteLine(app, 'a.md', 1, () => '# Work\n- [x] A\n');
	await rewriteLine(app, 'b.md', 1, () => '# Work\n- [x] B\n');
	assert.equal(disk['a.md'], '# Work\n- [x] A\n');
	assert.equal(open['b.md'], '# Work\n- [x] B\n');
});

test('a note rewrite reports whether it wrote, so a move can say when the source kept its copy', async () => {
	const { app, disk, open } = fakeApp({ 'a.md': 'x\n' }, { 'b.md': 'one\ntwo\n' });
	assert.equal(await rewriteNote(app, 'a.md', () => null), false);
	assert.equal(await rewriteNote(app, 'b.md', () => null), false);
	assert.equal(await rewriteNote(app, 'a.md', (text) => `${text}y\n`), true);
	assert.equal(await rewriteNote(app, 'b.md', () => 'one\n2\n'), true);
	assert.equal(disk['a.md'], 'x\ny\n');
	assert.equal(open['b.md'], 'one\n2\n');
	assert.equal(await noteText(app, 'b.md'), 'one\n2\n', 'an open note is read from its editor');
	await assert.rejects(rewriteNote(app, 'gone.md', (text) => text), /gone\.md was not found/);
});
