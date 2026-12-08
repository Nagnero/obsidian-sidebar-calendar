const ENTRY_SELECTOR = '[data-event]';
const LINKED = 'is-linked';
/**
 * A finger lights its entry up once it has stayed down this long, or lifted sooner: a press that
 * the page takes for a scroll before then lights nothing up on its way.
 */
export const TOUCH_LINK_MS = 100;

export interface EntryLinks {
	/**
	 * The view was drawn again: what is pointed at or focused lights up in its new bars and rows.
	 * What a finger lit up goes dark.
	 */
	refresh: () => void;
	/** While a drag is under way nothing else lights up, so only the drag's own highlights show. */
	pause: (paused: boolean) => void;
}

/**
 * Lights up together every bar segment of the entry under the mouse and its row in the day list,
 * and the bars of a row pointed at or focused from the keyboard, so an entry that runs over
 * several week rows reads as one. Only classes change; nothing is drawn again. With no hover on a
 * touch screen (which keeps the last tap as hovered, so a finger's `pointerover` is ignored), a
 * tap or a hold on any part of an entry lights it up the same way, until a tap elsewhere in the
 * view or the next render.
 */
export function linkEntries(root: HTMLElement): EntryLinks {
	let hovered: string | null = null;
	let focused: string | null = null;
	let touched: string | null = null;
	/** A finger down, and what it will light up once it has stayed down long enough or lifts. */
	let press: { pointerId: number; entry: string | null; timer: number } | null = null;
	let paused = false;

	const entryOf = (target: EventTarget | null): string | null => {
		const el = (target as Element | null)?.closest?.<HTMLElement>(ENTRY_SELECTOR);
		return el && root.contains(el) ? (el.dataset.event ?? null) : null;
	};

	/** Only a focus the keyboard moved: a row clicked keeps the focus, but not the pointer's interest. */
	const focusedEntry = (el: Element | null): string | null =>
		el !== null && root.contains(el) && el.matches(':focus-visible') ? entryOf(el) : null;

	const apply = () => {
		const ids = paused ? [] : [hovered, focused, touched].filter((id): id is string => id !== null);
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

	const drop = () => {
		if (press) root.win.clearTimeout(press.timer);
		press = null;
	};

	/** The finger stayed down or lifted: what it pressed lights up, and anything else, a day too, goes dark. */
	const land = () => {
		const entry = press?.entry ?? null;
		drop();
		if (entry === touched) return;
		touched = entry;
		apply();
	};

	root.addEventListener('pointerover', (evt) => {
		if (evt.pointerType !== 'touch') set(entryOf(evt.target), focused);
	});
	root.addEventListener('pointerleave', () => set(null, focused));
	root.addEventListener('focusin', (evt) => set(hovered, focusedEntry(evt.target as Element | null)));
	root.addEventListener('focusout', () => set(hovered, null));
	// Captured, since a bar or a row keeps its press from going further: it may start a drag.
	root.addEventListener(
		'pointerdown',
		(evt) => {
			if (evt.pointerType !== 'touch') return;
			drop();
			press = { pointerId: evt.pointerId, entry: entryOf(evt.target), timer: root.win.setTimeout(land, TOUCH_LINK_MS) };
		},
		{ capture: true },
	);
	root.addEventListener(
		'pointerup',
		(evt) => {
			if (evt.pointerId === press?.pointerId) land();
		},
		{ capture: true },
	);
	// The page took the press for a scroll: what the last tap lit up stays lit.
	root.addEventListener(
		'pointercancel',
		(evt) => {
			if (evt.pointerId === press?.pointerId) drop();
		},
		{ capture: true },
	);

	return {
		refresh: () => {
			focused = focusedEntry(root.doc.activeElement);
			touched = null;
			apply();
		},
		pause: (pause) => {
			if (pause === paused) return;
			paused = pause;
			apply();
		},
	};
}
