import { editBlocker } from './parseSchedule';

/**
 * Runs edits one after another. Each one reads the note it changes when it runs, so a second edit
 * of the same entry sees the first one's result rather than the line it started from. A failed
 * edit is reported through `onError` with its own message and never rejects, so callers can fire
 * and forget, and the edits after it still run.
 */
export function createEditQueue(onError: (failure: string, err: unknown) => void) {
	let tail: Promise<void> = Promise.resolve();
	return (failure: string, edit: () => Promise<void>): Promise<void> => {
		tail = tail.then(edit).catch((err: unknown) => onError(failure, err));
		return tail;
	};
}

/**
 * `text` itself, or an error when writing into it could corrupt the note (see `editBlocker`). The
 * error ends the edit before anything is written, and the edit queue shows it as a notice.
 */
export function assertEditable(path: string, text: string): string {
	const blocker = editBlocker(text);
	if (blocker === null) return text;
	const what = blocker === 'unclosed-code-block' ? 'an unclosed code block (```)' : 'unclosed frontmatter (---)';
	throw new Error(`${path} has ${what}; fix it before adding entries to it`);
}
