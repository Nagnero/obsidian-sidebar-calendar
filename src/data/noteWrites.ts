import type { App, Editor, MarkdownView, TFile } from 'obsidian';
import { LocalizedError } from '../i18n';
import { assertEditable } from './editQueue';

/**
 * Writes to notes the way an edit from the calendar should: a note being edited in a tab (Live
 * Preview or Source mode) is changed in that editor, so the change can be undone there, is never
 * overwritten by the editor's pending save, and reaches the calendar through `editor-change` at
 * once; a note that is closed, or open only in reading view, is changed on disk.
 *
 * Every write to an existing note goes through `rewriteNote` or `rewriteLine`, which refuse one with
 * an unclosed code block or front matter (`assertEditable`), so no edit has to remember to.
 */

/** `saving` is not in the API's types, but every `TextFileView` has it: whether a save is under way. */
type NoteView = Partial<Omit<MarkdownView, 'data'>> & { saving?: boolean; data?: string | null };

/** How long an edit waits for a save of its note that is under way. */
const SAVE_WAIT_MS = 5_000;
const SAVE_POLL_MS = 10;

/**
 * Whether `view` shows its note in reading view. Such a view still has an `editor`, but a hidden
 * one: it may hold an older text than the file, and what is written into it is never saved.
 */
export function inReadingView(view: object): boolean {
	return (view as NoteView).getMode?.() === 'preview';
}

/**
 * Every note being edited in a tab, with its editor, by path. A tab still loading its note (`data`
 * is null) does not count: its editor is empty, and the text to come replaces what is written there.
 */
export function openEditors(app: App): Map<string, Editor> {
	const editors = new Map<string, Editor>();
	for (const leaf of app.workspace.getLeavesOfType('markdown')) {
		// A leaf not shown since startup holds a placeholder view without an editor.
		const { file, editor, data } = leaf.view as NoteView;
		if (file && editor && data !== null && !inReadingView(leaf.view) && !editors.has(file.path)) editors.set(file.path, editor);
	}
	return editors;
}

/** The editor the note at `path` is being edited in, if any; one open only in reading view has none. */
export function openEditor(app: App, path: string): Editor | null {
	return openEditors(app).get(path) ?? null;
}

/**
 * The editor to read and change the note at `path` in, or null for the file, once the two agree on
 * which it is. A tab saves before it switches to reading view, and an edit made in its editor during
 * that save would be dropped by the switch, so a save under way is waited for. A reading view saves
 * what was changed in it (a box ticked, a property) by itself; one whose save failed is saved again,
 * or its text would be lost to the write; if that fails too, the edit does.
 */
async function settledEditor(app: App, path: string): Promise<Editor | null> {
	const views = () => app.workspace.getLeavesOfType('markdown').map((leaf) => leaf.view as NoteView).filter((view) => view.file?.path === path);
	for (let waited = 0; views().some((view) => view.saving === true); waited += SAVE_POLL_MS) {
		if (waited >= SAVE_WAIT_MS) throw new LocalizedError((m) => m.noteBusy(path));
		await sleep(SAVE_POLL_MS);
	}
	if (openEditor(app, path) === null) {
		for (const view of views()) await view.save?.();
	}
	return openEditor(app, path);
}

/** The note's current text, from the editor it is being edited in, else from the file; null when there is no such note. */
export async function noteText(app: App, path: string): Promise<string | null> {
	const editor = await settledEditor(app, path);
	if (editor) return editor.getValue();
	const file = app.vault.getFileByPath(path);
	return file ? app.vault.read(file) : null;
}

/**
 * Replaces the note's text with `change` of it; an open editor gets only the changed span.
 * Returns false when `change` gave null, so nothing was written. Throws when the note is gone, or
 * must not be written to.
 */
export async function rewriteNote(app: App, path: string, change: (text: string) => string | null): Promise<boolean> {
	const rewrite = (text: string) => change(assertEditable(path, text));
	const editor = await settledEditor(app, path);
	if (editor) {
		const before = editor.getValue();
		const next = rewrite(before);
		if (next === null) return false;
		if (next === before) return true;
		let from = 0;
		while (from < before.length && from < next.length && before[from] === next[from]) from++;
		let tail = 0;
		while (tail < before.length - from && tail < next.length - from && before[before.length - 1 - tail] === next[next.length - 1 - tail]) tail++;
		editor.replaceRange(next.slice(from, next.length - tail), editor.offsetToPos(from), editor.offsetToPos(before.length - tail));
		return true;
	}
	const file = app.vault.getFileByPath(path);
	if (!file) throw new LocalizedError((m) => m.noteNotFound(path));
	return processNote(app, file, rewrite);
}

/**
 * Like `rewriteNote` for a change of the one 0-based `line`: an open editor gets just that line.
 * `change` gives null when the note no longer has the entry the calendar showed there (a sync
 * or an edit moved it); that throws, like a missing note, so the edit queue says why instead of
 * the edit doing nothing without a word.
 */
export async function rewriteLine(app: App, path: string, line: number, change: (text: string) => string | null): Promise<void> {
	const rewrite = (text: string) => change(assertEditable(path, text));
	const changed = new LocalizedError((m) => m.noteChanged(path));
	const editor = await settledEditor(app, path);
	if (editor) {
		const next = rewrite(editor.getValue());
		if (next === null) throw changed;
		editor.setLine(line, next.split(/\r?\n/)[line] ?? '');
		return;
	}
	const file = app.vault.getFileByPath(path);
	if (!file) throw new LocalizedError((m) => m.noteNotFound(path));
	if (!(await processNote(app, file, rewrite))) throw changed;
}

async function processNote(app: App, file: TFile, rewrite: (text: string) => string | null): Promise<boolean> {
	let written = true;
	await app.vault.process(file, (text) => {
		const next = rewrite(text);
		written = next !== null;
		return next ?? text;
	});
	return written;
}
