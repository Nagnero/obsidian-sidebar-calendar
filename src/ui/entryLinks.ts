import { TOUCH_SLOP_PX } from './longPress';

const ENTRY_SELECTOR = '[data-event]';
const LINKED = 'is-linked';
/**
 * A finger lights its entry up once it has stayed down this long, or lifted sooner: a press that
 * the page takes for a scroll before then lights nothing up on its way. The page takes a press for
 * a scroll only once it has gone about 16 px, so a slow scroll is still a press at first; by this
 * time one of 20 px a second or more has gone farther than `TOUCH_STILL_PX`, and lights nothing.
 * It leaves a hold (`LONG_PRESS_MS`) time to show what it will pick up.
 */
export const TOUCH_LINK_MS = 200;
/**
 * A finger that has drifted farther than this by `TOUCH_LINK_MS` is more likely sliding into a
 * scroll than resting on the entry, so its light waits for the lift. One that goes farther than a
 * hold allows (`TOUCH_SLOP_PX`) is a scroll or a swipe: it lights nothing, or, slower than that, its
 * light goes again then, before the page takes it.
 */
const TOUCH_STILL_PX = 4;

export interface EntryLinks {
	/**
	 * The view was drawn again: what is pointed at or focused lights up in its new bars and rows.
	 * What a finger lit up goes dark.
	 */
	refresh: () => void;
	/** While a drag is under way nothing else lights up, so only the drag's own highlights show. */
	pause: (paused: boolean) => void;
}

/** A finger down: what it will light up, where it went down, and what was lit before it. */
interface Press {
	pointerId: number;
	entry: string | null;
	from: { x: number; y: number };
	/** How far it has gone from `from`, at most. */
	drift: number;
	/** The light before this press, which comes back if the page takes it for a scroll after all. */
	before: string | null;
	/** Whether it has lit its entry up. */
	lit: boolean;
	timer: number;
}

/**
 * Lights up together every bar segment of the entry under the mouse and its row in the day list,
 * and the bars of a row pointed at or focused from the keyboard, so an entry that runs over
 * several week rows reads as one. Only classes change; nothing is drawn again. With no hover on a
 * touch screen (which keeps the last tap as hovered, so a finger's `pointerover` is ignored), a
 * tap or a hold on any part of an entry lights it up the same way, until a tap elsewhere in the
 * view or the next render. A press the page turns into a scroll, however late, leaves lit what was
 * lit before it. Once the mouse or a pen is used, on a screen that has both, it alone lights entries.
 */
export function linkEntries(root: HTMLElement): EntryLinks {
	let hovered: string | null = null;
	let focused: string | null = null;
	let touched: string | null = null;
	let press: Press | null = null;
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

	const set = (hover: string | null, focus: string | null, touch: string | null = touched) => {
		if (hover === hovered && focus === focused && touch === touched) return;
		hovered = hover;
		focused = focus;
		touched = touch;
		apply();
	};

	const drop = () => {
		if (press) root.win.clearTimeout(press.timer);
		press = null;
	};

	/** The finger stayed down or lifted: what it pressed lights up, and anything else, a day too, goes dark. */
	const land = (p: Press) => {
		p.lit = true;
		set(hovered, focused, p.entry);
	};

	const ours = (evt: PointerEvent): Press | null => (press !== null && evt.pointerId === press.pointerId ? press : null);

	root.addEventListener('pointerover', (evt) => {
		// The mouse took over from a finger: what the finger lit goes dark.
		if (evt.pointerType !== 'touch') set(entryOf(evt.target), focused, null);
	});
	root.addEventListener('pointerleave', () => set(null, focused));
	root.addEventListener('focusin', (evt) => set(hovered, focusedEntry(evt.target as Element | null)));
	root.addEventListener('focusout', () => set(hovered, null));
	// Captured, since a bar or a row keeps its press from going further: it may start a drag.
	root.addEventListener(
		'pointerdown',
		(evt) => {
			if (evt.pointerType !== 'touch') {
				set(hovered, focused, null);
				return;
			}
			drop();
			const from = { x: evt.clientX, y: evt.clientY };
			const p: Press = { pointerId: evt.pointerId, entry: entryOf(evt.target), from, drift: 0, before: touched, lit: false, timer: 0 };
			p.timer = root.win.setTimeout(() => {
				if (p.drift <= TOUCH_STILL_PX) land(p);
			}, TOUCH_LINK_MS);
			press = p;
		},
		{ capture: true },
	);
	root.addEventListener(
		'pointermove',
		(evt) => {
			const p = ours(evt);
			if (!p) return;
			p.drift = Math.max(p.drift, Math.hypot(evt.clientX - p.from.x, evt.clientY - p.from.y));
			if (p.drift <= TOUCH_SLOP_PX) return;
			// On its way into a scroll or a swipe: it lights nothing, and what it lit goes again. A
			// hold that picked its entry up drags it, which shows on its own.
			drop();
			if (p.lit && !paused) set(hovered, focused, p.before);
		},
		{ capture: true },
	);
	root.addEventListener(
		'pointerup',
		(evt) => {
			const p = ours(evt);
			if (!p) return;
			drop();
			if (!p.lit) land(p);
		},
		{ capture: true },
	);
	// The page took the press for a scroll, perhaps only after it lit up: what was lit before it is again.
	root.addEventListener(
		'pointercancel',
		(evt) => {
			const p = ours(evt);
			if (!p) return;
			drop();
			if (p.lit) set(hovered, focused, p.before);
		},
		{ capture: true },
	);

	return {
		refresh: () => {
			focused = focusedEntry(root.doc.activeElement);
			touched = null;
			// What a press in progress would bring back went with the old bars and rows.
			if (press) press.before = null;
			apply();
		},
		pause: (pause) => {
			if (pause === paused) return;
			paused = pause;
			apply();
		},
	};
}
