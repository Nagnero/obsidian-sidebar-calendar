const ENTRY_SELECTOR = '[data-event]';
const LINKED = 'is-linked';

export interface EntryLinks {
	/** The view was drawn again: what is pointed at or focused lights up in its new bars and rows. */
	refresh: () => void;
	/** While a drag is under way nothing else lights up, so only the drag's own highlights show. */
	pause: (paused: boolean) => void;
}

/**
 * Lights up together every bar segment of the entry under the mouse and its row in the day list,
 * and the bars of a row pointed at or focused from the keyboard, so an entry that runs over
 * several week rows reads as one. Only classes change; nothing is drawn again. A finger gets the
 * hold's outline instead (`is-held`, see `DayDrag`): a touch screen keeps the last tap as hovered.
 */
export function linkEntries(root: HTMLElement): EntryLinks {
	let hovered: string | null = null;
	let focused: string | null = null;
	let paused = false;

	const entryOf = (target: EventTarget | null): string | null => {
		const el = (target as Element | null)?.closest?.<HTMLElement>(ENTRY_SELECTOR);
		return el && root.contains(el) ? (el.dataset.event ?? null) : null;
	};

	/** Only a focus the keyboard moved: a row clicked keeps the focus, but not the pointer's interest. */
	const focusedEntry = (el: Element | null): string | null =>
		el !== null && root.contains(el) && el.matches(':focus-visible') ? entryOf(el) : null;

	const apply = () => {
		const ids = paused ? [] : [hovered, focused].filter((id): id is string => id !== null);
		root.querySelectorAll<HTMLElement>(`.${LINKED}`).forEach((el) => {
			if (!ids.includes(el.dataset.event ?? '')) el.removeClass(LINKED);
		});
		for (const id of ids) root.querySelectorAll<HTMLElement>(`[data-event="${CSS.escape(id)}"]`).forEach((el) => el.addClass(LINKED));
	};

	const set = (hover: string | null, focus: string | null) => {
		if (hover === hovered && focus === focused) return;
		hovered = hover;
		focused = focus;
		apply();
	};

	root.addEventListener('pointerover', (evt) => {
		if (evt.pointerType !== 'touch') set(entryOf(evt.target), focused);
	});
	root.addEventListener('pointerleave', () => set(null, focused));
	root.addEventListener('focusin', (evt) => set(hovered, focusedEntry(evt.target as Element | null)));
	root.addEventListener('focusout', () => set(hovered, null));

	return {
		refresh: () => {
			focused = focusedEntry(root.doc.activeElement);
			apply();
		},
		pause: (pause) => {
			if (pause === paused) return;
			paused = pause;
			apply();
		},
	};
}
