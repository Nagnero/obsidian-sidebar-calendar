import type { App, Editor, MarkdownView, TFile } from 'obsidian';
import { LocalizedError } from '../i18n';

/**
 * Writes to notes the way an edit from the calendar should: a note open in an editor is changed in
 * that editor, so the change can be undone there, is never overwritten by the editor's pending
 * save, and reaches the calendar through `editor-change` at once; a closed note is changed on disk.
 */

/** The editor of a view that has the note at `path` open, if any. */
export function openEditor(app: App, path: string): Editor | null {
	for (const leaf of app.workspace.getLeavesOfType('markdown')) {
		// A leaf not shown since startup holds a placeholder view without an editor.
		const { file, editor } = leaf.view as Partial<MarkdownView>;
		if (file?.path === path && editor) return editor;
	}
	return null;
}

/** The note's current text, from its editor when it is open; null when there is no such note. */
export async function noteText(app: App, path: string): Promise<string | null> {
	const editor = openEditor(app, path);
	if (editor) return editor.getValue();
	const file = app.vault.getFileByPath(path);
	return file ? app.vault.read(file) : null;
}

/**
 * Replaces the note's text with `rewrite` of it; an open editor gets only the changed span.
 * Returns false when `rewrite` gave null, so nothing was written. Throws when the note is gone.
 */
export async function rewriteNote(app: App, path: string, rewrite: (text: string) => string | null): Promise<boolean> {
	const editor = openEditor(app, path);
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
 * `rewrite` gives null when the note no longer has the entry the calendar showed there (a sync
 * or an edit moved it); that throws, like a missing note, so the edit queue says why instead of
 * the edit doing nothing without a word.
 */
export async function rewriteLine(app: App, path: string, line: number, rewrite: (text: string) => string | null): Promise<void> {
	const changed = new LocalizedError((m) => m.noteChanged(path));
	const editor = openEditor(app, path);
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
