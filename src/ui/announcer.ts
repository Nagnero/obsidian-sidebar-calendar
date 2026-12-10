/** How long the lines given must stay the same before a screen reader is told them. */
const SETTLED_MS = 700;

/**
 * An unseen line in `parent` that a screen reader reads out politely: the lines `say` was last given,
 * once nothing new has come for a moment, and only when they differ from those it read out last. A
 * dialog's preview changes on almost every digit typed into a date, through dates and refusals only
 * passed on the way, and read out as it changed it queued them all behind the field's own echo of
 * each digit, for seconds after the last. `stop` drops what waits, for a dialog that closes.
 */
export function announcer(parent: HTMLElement): { say: (lines: string[]) => void; stop: () => void } {
	const region = parent.createDiv({ cls: 'sidebar-calendar__sr-only', attr: { 'aria-live': 'polite', 'aria-atomic': 'true' } });
	let said = '';
	let timer: number | null = null;
	const stop = () => {
		if (timer !== null) parent.win.clearTimeout(timer);
		timer = null;
	};
	return {
		say: (lines) => {
			stop();
			timer = parent.win.setTimeout(() => {
				timer = null;
				const shown = lines.filter((line) => line !== '');
				if (shown.join('\n') === said) return;
				said = shown.join('\n');
				region.empty();
				for (const line of shown) region.createDiv({ text: line });
			}, SETTLED_MS);
		},
		stop,
	};
}
