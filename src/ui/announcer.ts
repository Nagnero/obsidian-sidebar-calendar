/** How long the lines given must stay the same before a screen reader is told them. */
const SETTLED_MS = 700;
/** How long lines read out stay in the unseen line before it is emptied. */
const HELD_MS = 1000;

/**
 * An unseen line in `parent` that a screen reader reads out politely: the lines `say` was last given,
 * once nothing new has come for a moment, and only when they differ from those it read out last. A
 * dialog's preview changes on almost every digit typed into a date, through dates and refusals only
 * passed on the way, and read out as it changed it queued them all behind the field's own echo of
 * each digit, for seconds after the last. `stop` drops what waits, for a dialog that closes.
 *
 * A moment after it is read out, the line is emptied again: kept, it put the preview in the dialog
 * twice for a screen reader reading the dialog through, once where it shows and once here. A polite
 * line reads out what comes into it, not what leaves, and what it read out last is still what new
 * lines are told apart from, so the same lines given again stay unread.
 */
export function announcer(parent: HTMLElement): { say: (lines: string[]) => void; stop: () => void } {
	const region = parent.createDiv({ cls: 'sidebar-calendar__sr-only', attr: { 'aria-live': 'polite', 'aria-atomic': 'true' } });
	let said = '';
	let settling: number | null = null;
	let holding: number | null = null;
	const cancel = (timer: number | null) => {
		if (timer !== null) parent.win.clearTimeout(timer);
		return null;
	};
	return {
		say: (lines) => {
			settling = cancel(settling);
			settling = parent.win.setTimeout(() => {
				settling = null;
				const shown = lines.filter((line) => line !== '');
				if (shown.join('\n') === said) return;
				said = shown.join('\n');
				region.empty();
				for (const line of shown) region.createDiv({ text: line });
				holding = cancel(holding);
				holding = parent.win.setTimeout(() => {
					holding = null;
					region.empty();
				}, HELD_MS);
			}, SETTLED_MS);
		},
		stop: () => {
			settling = cancel(settling);
			holding = cancel(holding);
		},
	};
}
