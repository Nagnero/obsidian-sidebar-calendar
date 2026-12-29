import { addDays, DayKey, diffDays } from '../date/dayKey';
import type { CalendarEvent } from '../types';
import { createLongPress, HOLD_BUZZ_MS, isFling, LONG_PRESS_MS, LongPress, Sample, swipeStep, TOUCH_SLOP_PX } from './longPress';

const DAY_SELECTOR = '.sidebar-calendar__day';
const BAR_SELECTOR = '.sidebar-calendar__bar';
/** A press must travel this far before it becomes a move, so a click never flashes the preview. */
const MOVE_THRESHOLD_PX = 4;
/** How far above or below the weeks a held drag slides them, and how long each week takes. */
const EDGE_BAND_PX = 36;
const EDGE_STEP_MS = 600;

export interface DayDragHandlers {
	/** A range of days was dragged across, or one day double-clicked outside its bars (or held, on touch). */
	onSelect: (start: DayKey, end: DayKey) => void;
	/**
	 * An entry's start or end handle was dragged to another day: the entry is to run from `start`
	 * to `end`, one of which is its own, and `start` is never after `end`.
	 */
	onResize: (event: CalendarEvent, start: DayKey, end: DayKey) => void;
	/** An entry was dragged so that it starts on `start`, a day other than its own. */
	onMove: (event: CalendarEvent, start: DayKey) => void;
	/** Text for the range an entry would cover, shown on the drag preview. */
	describe: (start: DayKey, end: DayKey) => string;
	/**
	 * A drag was held just above (-1) or below (1) the weeks: show the week before or after, the
	 * way the wheel does, which a finger cannot do while it drags.
	 */
	onEdge: (direction: -1 | 1) => void;
	/**
	 * A finger swiped across the weeks before its hold fired: show the week after (1, swiped left)
	 * or before (-1), as the wheel does.
	 */
	onSwipe: (direction: -1 | 1) => void;
	/** A drag began. */
	onBegin: () => void;
	/** The drag left where it was pressed: a move shows its preview, a range or a handle left its day. */
	onSpread: () => void;
	/**
	 * A drag ended; `acted` is false when it was cancelled or changed nothing. `dropDay` is the day
	 * a move was released on, which the entry now covers, or null.
	 */
	onEnd: (acted: boolean, dropDay: DayKey | null) => void;
}

export interface DayDrag {
	/**
	 * Makes `weeksEl` the grid that drags read and highlight. Called on every render, so a drag in
	 * progress carries on into a newly shown month.
	 */
	attach: (weeksEl: HTMLElement) => void;
	/**
	 * Starts dragging the entry's first day (`start`, the handle at a bar's left end) or its last.
	 * A mouse drags it at once. A finger holds the handle first, as it holds the rest of the bar:
	 * the press goes on to the bar's `startMove`, whose hold then drags this end instead of the
	 * entry, so a scroll or a swipe that starts on a handle stays one, and a hold lifted there opens
	 * the entry's menu.
	 */
	startResize: (event: CalendarEvent, evt: PointerEvent, edge: Edge) => void;
	/**
	 * Starts moving an entry from a press on its bar or its row in the day list. On touch the press
	 * must be held still for `holdMs` first, and a hold released without moving calls `onMenu`
	 * instead, because a long press is the only way to reach the entry's menu where `contextmenu`
	 * never fires (iOS).
	 */
	startMove: (event: CalendarEvent, evt: PointerEvent, onMenu?: (evt: MouseEvent) => void, holdMs?: number) => void;
	/** Whether a drag is under way, which Escape cancels. */
	active: () => boolean;
	/** Drops any drag or pending touch hold without acting, and removes its window listeners. */
	cancel: () => void;
}

/** Which end of an entry a handle drags: its first day or its last. */
export type Edge = 'start' | 'end';

/** The card that follows the pointer with an entry's title and the days it would cover. */
interface Card {
	color: string;
	/** The text color that reads on `color`; see `barTextColor`. */
	text: string;
	preview: HTMLElement | null;
}

/** A press on a day that may become a range, or a press on one of an entry's handles. */
type Drag =
	| { kind: 'select'; anchor: DayKey; current: DayKey }
	/**
	 * `current` is the day the dragged `edge` is on. `from` is where the handle was pressed, and
	 * `moved` is set once the pointer has left it: a mouse's card shows only then, and a finger's
	 * hold lifted before then opens the menu.
	 */
	| ({ kind: 'resize'; edge: Edge; event: CalendarEvent; current: DayKey; from: { x: number; y: number }; moved: boolean } & Card)
	/**
	 * `anchor` is the day pressed, which lands on `current`; null while off the grid. `moved` is set
	 * once the press has travelled far enough to be a move. `preview` is the card at the pointer,
	 * created then, or for a finger as soon as its hold picks the entry up.
	 * `stillAt` is where a move pressed off the grid (on a day-list row) became one: the grid may
	 * grow under that point when the drag spreads, and a day that slid under a pointer that has not
	 * moved since is not one the user chose, so it counts only once the pointer moves on.
	 */
	| ({
			kind: 'move';
			event: CalendarEvent;
			anchor: DayKey;
			current: DayKey | null;
			from: { x: number; y: number };
			moved: boolean;
			stillAt: { x: number; y: number } | null;
	  } & Card);

/** A drag that shows a card. */
type CardDrag = Extract<Drag, { kind: 'move' | 'resize' }>;

/**
 * A drag driven by a finger or pen: only `pointerId` moves it, `source` holds pointer capture and
 * shows it is held, and `onHold` is what releasing it where it started does.
 */
interface TouchDrag {
	pointerId: number;
	source: HTMLElement;
	onHold: ((evt: PointerEvent) => void) | null;
}

/**
 * Drags over the month grid's days, across weeks too. Pressing on a day and releasing on another
 * selects that range; double-clicking a day selects just that day; a press and release on the
 * same day is left alone so the day's own click handler runs. `startResize`, called from a bar's
 * start or end handle, drags the entry's first or last day to the day under the pointer instead,
 * never past its other end, and shows its new days on a card. `startMove`, from a bar
 * or a day-list row, drags the whole entry; a release off the grid or on its own place does
 * nothing, so the press stays a click. Escape cancels any of them. One instance lives as long as
 * the view, so a drag survives the re-render that shows another month.
 *
 * Touch keeps taps and swipes for the browser: a day, an entry or one of its handles becomes
 * draggable only after a still hold, which buzzes and lifts the entry into a card above the
 * finger, and then the page stops scrolling under the finger until it lifts. Holding a day and
 * lifting selects that day; holding an entry, or a handle, and lifting opens its menu. A finger
 * lifted while still flicking puts nothing down, so a hold that turns into a scroll never moves,
 * resizes or adds anything. A swipe across the weeks before the hold fires steps a week
 * (`onSwipe`); the weeks are marked so Obsidian does not take it for the drawer's own swipe. The
 * mouse path is unchanged.
 */
export function createDayDrag(handlers: DayDragHandlers): DayDrag {
	let weeksEl: HTMLElement | null = null;
	/** The window of the drag or press under way, and of the next one: set at each press, see `enter`. */
	let doc = activeDocument;
	let win = activeWindow;
	let drag: Drag | null = null;
	let touch: TouchDrag | null = null;
	/** A touch waiting to be held long enough, with the listeners that drop it. */
	let press: { hold: LongPress; pointerId: number; stop: () => void } | null = null;
	/** A finger's press on a handle, on its way to the bar's `startMove`; see `startResize`. */
	let handlePress: { evt: PointerEvent; begin: () => Drag } | null = null;

	/** Where the pointer was last seen during a drag, to find the day under it after a re-render. */
	let pointer: { clientX: number; clientY: number } | null = null;
	/** The edge band a drag is held in, and the timer that slides the weeks while it stays there. */
	let edge: { direction: -1 | 1; timer: number } | null = null;
	/** Whether `onSpread` was called for the current drag. */
	let spreading = false;
	/** Where a finger dragging has been lately, oldest first, to tell a drop from a flick. */
	let samples: Sample[] = [];
	/**
	 * The day under the first click of what may become a double-click. That click selects the day,
	 * and the render after it can shift the grid under a still pointer (the pane's scrollbar coming
	 * or going widens every day), so the second click is meant for this day, not the one under it now.
	 */
	let firstClick: DayKey | null = null;

	// Cells span every row of their week, so the cell is under the pointer even over a bar.
	const dayAt = (at: { clientX: number; clientY: number }): DayKey | null => {
		const cell = (weeksEl?.ownerDocument ?? doc).elementsFromPoint(at.clientX, at.clientY).find((el) => el.matches(DAY_SELECTOR));
		return cell?.instanceOf(HTMLElement) && weeksEl?.contains(cell) ? (cell.dataset.date ?? null) : null;
	};

	const range = (d: Drag): [DayKey, DayKey] | null => {
		switch (d.kind) {
			case 'select':
				return ordered(d.anchor, d.current);
			case 'resize':
				return d.edge === 'end'
					? [d.event.start, d.current < d.event.start ? d.event.start : d.current]
					: [d.current > d.event.end ? d.event.end : d.current, d.event.end];
			case 'move': {
				if (d.current === null) return null;
				const start = addDays(d.event.start, diffDays(d.anchor, d.current));
				return [start, addDays(start, diffDays(d.event.start, d.event.end))];
			}
		}
	};

	const highlight = () => {
		if (!weeksEl) return;
		const shown = drag?.kind !== 'move' || drag.moved;
		const [from, to] = (drag && shown && range(drag)) || ['', ''];
		weeksEl.toggleClass('is-resizing', drag?.kind === 'resize');
		weeksEl.toggleClass('is-moving', drag?.kind === 'move' && shown);
		weeksEl.querySelectorAll<HTMLElement>(DAY_SELECTOR).forEach((cell) => {
			const day = cell.dataset.date ?? '';
			cell.toggleClass('is-in-range', from <= day && day <= to);
		});
		if (drag?.kind === 'move' && drag.preview) {
			weeksEl.setCssProps({ '--sidebar-calendar-drag-color': drag.color || 'var(--interactive-accent)' });
			sources(drag.event).forEach((el) => el.addClass('is-drag-source'));
		}
		// A finger holding an entry, or one of its ends, outlines all of it, every week's bar and its
		// row, not just what it is on.
		if (touch && drag && drag.kind !== 'select') sources(drag.event).forEach((el) => el.addClass('is-held'));
	};

	/** The entry's rows and bars, faded while it is being moved and outlined while a finger holds it. */
	const sources = (event: CalendarEvent) =>
		doc.querySelectorAll<HTMLElement>(`.sidebar-calendar [data-event="${CSS.escape(event.id)}"]`);

	const showPreview = (d: CardDrag) => {
		const card = doc.body.createDiv({ cls: 'sidebar-calendar__drag-preview' });
		// Above a finger, which would cover a card beside it; see `updatePreview`.
		card.toggleClass('is-touch', touch !== null);
		if (d.color) card.setCssProps({ '--sidebar-calendar-bar-color': d.color });
		if (d.text) card.setCssProps({ '--sidebar-calendar-bar-text': d.text });
		card.createDiv({ cls: 'sidebar-calendar__drag-preview-title', text: d.event.title });
		card.createDiv({ cls: 'sidebar-calendar__drag-preview-range' });
		d.preview = card;
		// A handle keeps its own cursor (`is-resizing`).
		if (d.kind === 'move') doc.body.addClass('sidebar-calendar-is-moving');
	};

	const updatePreview = (d: CardDrag, evt: { clientX: number; clientY: number }) => {
		if (!d.preview) return;
		d.preview.setCssStyles({ left: `${evt.clientX}px`, top: `${evt.clientY}px` });
		const target = range(d);
		// Faded over no day, once it is on its way: a card just picked up from the list is not.
		d.preview.toggleClass('is-off-grid', target === null && d.kind === 'move' && d.moved);
		const rangeEl = d.preview.find('.sidebar-calendar__drag-preview-range');
		if (rangeEl) showRange(rangeEl, target);
		if (touch) {
			// Centred over the finger, and kept inside the window.
			const half = d.preview.offsetWidth / 2;
			const x = Math.min(Math.max(evt.clientX, half + 8), win.innerWidth - half - 8);
			d.preview.setCssStyles({ left: `${x}px` });
			return;
		}
		// The sidebar sits at the window's right edge, so the card opens to the left when it would not fit.
		d.preview.toggleClass('is-flipped', evt.clientX + d.preview.offsetWidth + 16 > win.innerWidth);
	};

	/**
	 * Writes the days a drag would cover on the card with each date kept whole (`-date`, which does
	 * not wrap), so a narrow card breaks a range after the dash between its dates, never inside one
	 * as in "12월 19일 (토) – 12" / "월 20일 (일)". The dates are read from `describe` one day at a time.
	 */
	const showRange = (el: HTMLElement, target: [DayKey, DayKey] | null) => {
		el.empty();
		if (!target) return;
		const [start, end] = target;
		const whole = handlers.describe(start, end);
		const first = handlers.describe(start, start);
		const last = handlers.describe(end, end);
		if (start === end) {
			el.createSpan({ cls: 'sidebar-calendar__drag-preview-date', text: whole });
		} else if (whole.length > first.length + last.length && whole.startsWith(first) && whole.endsWith(last)) {
			const dash = whole.slice(first.length, -last.length).trimEnd();
			el.createSpan({ cls: 'sidebar-calendar__drag-preview-date', text: first + dash });
			el.appendText(whole.slice(first.length + dash.length, -last.length));
			el.createSpan({ cls: 'sidebar-calendar__drag-preview-date', text: last });
		} else {
			el.setText(whole);
		}
	};

	const hidePreview = (d: Drag) => {
		if (d.kind === 'select' || !d.preview) return;
		d.preview.remove();
		if (d.kind !== 'move') return;
		sources(d.event).forEach((el) => el.removeClass('is-drag-source'));
		doc.body.removeClass('sidebar-calendar-is-moving');
	};

	/** The edge band the pointer is in: above the weeks, below them, or neither. */
	const edgeAt = (at: { clientX: number; clientY: number }): -1 | 0 | 1 => {
		const rect = weeksEl?.getBoundingClientRect();
		if (!rect || at.clientX < rect.left || at.clientX > rect.right) return 0;
		if (at.clientY < rect.top && at.clientY >= rect.top - EDGE_BAND_PX) return -1;
		if (at.clientY > rect.bottom && at.clientY <= rect.bottom + EDGE_BAND_PX) return 1;
		return 0;
	};

	const stopEdge = () => {
		if (edge) win.clearInterval(edge.timer);
		edge = null;
		showEdge();
	};

	/** Marks the side of the weeks a held drag slides toward, so the band is seen to do something. */
	const showEdge = () => {
		weeksEl?.toggleClass('is-sliding-up', edge?.direction === -1);
		weeksEl?.toggleClass('is-sliding-down', edge?.direction === 1);
	};

	/**
	 * Slides a week per `EDGE_STEP_MS` while the drag stays in an edge band. The first week also
	 * waits that long, so a drag that only passes through, as one from the day list does, slides
	 * nothing. A move counts once it has moved, so a press on a list row does not slide either.
	 */
	const trackEdge = (at: { clientX: number; clientY: number }) => {
		const direction = drag && (drag.kind !== 'move' || drag.moved) ? edgeAt(at) : 0;
		if (direction === (edge?.direction ?? 0)) return;
		stopEdge();
		if (direction !== 0) edge = { direction, timer: win.setInterval(() => handlers.onEdge(direction), EDGE_STEP_MS) };
		showEdge();
	};

	/** Tells the view, once per drag, that the drag is under way. */
	const spread = () => {
		if (spreading) return;
		spreading = true;
		handlers.onSpread();
	};

	/** How far a pointer travels before it counts as moved, rather than a still press or finger. */
	const slop = () => (touch ? TOUCH_SLOP_PX : MOVE_THRESHOLD_PX);

	/**
	 * Follows the pointer. `spread()` may re-render the grid, and the re-render reads the day under
	 * the pointer again through `attach`, so nothing read before it is used after it.
	 */
	const onMove = (evt: { clientX: number; clientY: number }) => {
		if (!drag) return;
		pointer = { clientX: evt.clientX, clientY: evt.clientY };
		trackEdge(evt);
		if (drag.kind === 'move') {
			if (drag.moved) {
				place(drag, evt);
				return;
			}
			if (Math.hypot(evt.clientX - drag.from.x, evt.clientY - drag.from.y) < slop()) return;
			drag.moved = true;
			if (!drag.preview) showPreview(drag);
			if (drag.current === null) drag.stillAt = { x: evt.clientX, y: evt.clientY };
			place(drag, evt);
			highlight();
			spread();
			return;
		}
		if (drag.kind === 'resize' && !drag.moved) {
			// Until the pointer leaves the handle the end stays where it was: a handle pressed by the
			// day's edge, or a finger held there that rolls a few pixels across it, is still a click or a
			// hold, not a new day. A mouse's card shows only then, so a click on it flashes nothing.
			if (Math.hypot(evt.clientX - drag.from.x, evt.clientY - drag.from.y) < slop()) {
				updatePreview(drag, evt);
				return;
			}
			drag.moved = true;
			if (!drag.preview) showPreview(drag);
		}
		const day = dayAt(evt);
		const changed = day !== null && day !== drag.current;
		if (changed) {
			drag.current = day;
			highlight();
		}
		if (drag.kind === 'resize') updatePreview(drag, evt);
		// Off the grid, the drag has left the pressed day: in the one-week view the weeks it may be
		// headed for must open before the edge band below the one row starts sliding it away.
		if (day === null || changed) spread();
	};

	/** Puts a move's target on the day under the pointer and its preview card at the pointer. */
	const place = (d: Extract<Drag, { kind: 'move' }>, evt: { clientX: number; clientY: number }) => {
		if (d.stillAt && Math.hypot(evt.clientX - d.stillAt.x, evt.clientY - d.stillAt.y) >= slop()) d.stillAt = null;
		const day = d.stillAt ? null : dayAt(evt);
		if (day !== d.current) {
			d.current = day;
			highlight();
		}
		updatePreview(d, evt);
	};

	/** Another finger on the screen must not steer a touch drag. */
	const onPointerMove = (evt: PointerEvent) => {
		if (touch && evt.pointerId !== touch.pointerId) return;
		if (touch) samples = [...samples.slice(-11), { x: evt.clientX, y: evt.clientY, t: evt.timeStamp }];
		onMove(evt);
	};

	// The click that ends a drag must not also select a day or open a bar's note.
	const swallowNextClick = () => {
		const swallow = (click: MouseEvent) => click.stopPropagation();
		win.addEventListener('click', swallow, { capture: true });
		win.setTimeout(() => win.removeEventListener('click', swallow, { capture: true }), 0);
	};

	/** While a finger holds or drags, the page must not scroll or pan under it. */
	const blockScroll = (evt: TouchEvent) => {
		if (evt.cancelable) evt.preventDefault();
	};

	/** Android's own long-press menu would fire mid-hold; the hold opens ours on release instead. */
	const blockContextMenu = (evt: MouseEvent) => {
		evt.preventDefault();
		evt.stopPropagation();
	};

	const removeWindowListeners = () => {
		win.removeEventListener('pointermove', onPointerMove);
		win.removeEventListener('pointerup', finish);
		win.removeEventListener('pointercancel', finish);
		win.removeEventListener('keydown', finish, { capture: true });
		win.removeEventListener('contextmenu', blockContextMenu, { capture: true });
		doc.removeEventListener('touchmove', blockScroll, { capture: true });
	};

	const releaseTouch = (held: TouchDrag | null, done: Drag | null) => {
		if (!held) return;
		held.source.removeClass('is-held');
		if (done && done.kind !== 'select') sources(done.event).forEach((el) => el.removeClass('is-held'));
		held.source.removeEventListener('touchmove', blockScroll);
		if (held.source.hasPointerCapture(held.pointerId)) held.source.releasePointerCapture(held.pointerId);
	};

	/** Ends the drag. A pointer release may act on it; Escape, a cancelled pointer or null never do. */
	const finish = (evt: PointerEvent | KeyboardEvent | null) => {
		// `type`, not `instanceof`: events from a popout window come from that window's constructors.
		const key = evt?.type === 'keydown' ? (evt as KeyboardEvent) : null;
		const up = evt?.type === 'pointerup' ? (evt as PointerEvent) : null;
		if (key && key.key !== 'Escape') return;
		if (touch && evt && !key && (evt as PointerEvent).pointerId !== touch.pointerId) return;
		// A finger still flicking when it lifts was scrolling; what it carried is not put down.
		const flung = up !== null && touch !== null && isFling(samples, { x: up.clientX, y: up.clientY, t: up.timeStamp });
		// The release point decides the day, even if no move event reported it.
		if (up) onMove(up);
		const done = drag;
		const held = touch;
		drag = null;
		touch = null;
		pointer = null;
		spreading = false;
		samples = [];
		stopEdge();
		highlight();
		if (done) hidePreview(done);
		releaseTouch(held, done);
		removeWindowListeners();
		if (!done) return;
		let act = up && !flung ? action(done, up) : null;
		// The day a moved entry was put down on; a menu opened by a hold puts nothing down.
		const dropDay = act && done.kind === 'move' ? done.current : null;
		const onHold = held?.onHold;
		// A hold lifted where it started: the menu of an entry, or of an end, that was not dragged, or that one day.
		if (!act && up && !flung && onHold && (done.kind === 'select' ? done.anchor === done.current : !done.moved)) {
			act = () => onHold(up);
		}
		if (key) {
			key.stopPropagation();
			// The button is still down on a cancelled resize or move; its release must not open the note.
			if (done.kind === 'resize' || (done.kind === 'move' && done.moved)) {
				win.addEventListener('pointerup', swallowNextClick, { capture: true, once: true });
			}
		}
		if (act) swallowNextClick();
		handlers.onEnd(act !== null, dropDay);
		act?.();
	};

	/** What a released drag does, or null when it does nothing and the release stays a plain click. */
	const action = (done: Drag, evt: PointerEvent): (() => void) | null => {
		if (evt.type !== 'pointerup') return null;
		switch (done.kind) {
			case 'move': {
				const moved = done.moved ? range(done) : null;
				return moved && moved[0] !== done.event.start ? () => handlers.onMove(done.event, moved[0]) : null;
			}
			case 'resize': {
				if (!done.moved) return null;
				const [start, end] = range(done) ?? [done.event.start, done.event.end];
				return start !== done.event.start || end !== done.event.end ? () => handlers.onResize(done.event, start, end) : null;
			}
			case 'select':
				return done.anchor !== done.current ? () => handlers.onSelect(...ordered(done.anchor, done.current)) : null;
		}
	};

	const start = (next: Drag, held: TouchDrag | null = null) => {
		cancelPress();
		// A mouse released outside the window never sent its release; that drag ends here, with its card.
		if (drag) finish(null);
		drag = next;
		touch = held;
		samples = [];
		handlers.onBegin();
		// A held entry, or an end of one, is lifted into its card at once, above the finger that hides the bar or row.
		if (held && next.kind !== 'select') {
			showPreview(next);
			updatePreview(next, { clientX: next.from.x, clientY: next.from.y });
		}
		highlight();
		win.addEventListener('pointermove', onPointerMove);
		win.addEventListener('pointerup', finish);
		win.addEventListener('pointercancel', finish);
		win.addEventListener('keydown', finish, { capture: true });
		if (!held) return;
		held.source.addClass('is-held');
		// Keeps the finger's events coming here even when it leaves the bar or the bar is re-rendered.
		try {
			held.source.setPointerCapture(held.pointerId);
		} catch {
			// The finger already lifted; its pointerup ends the drag.
		}
		win.addEventListener('contextmenu', blockContextMenu, { capture: true });
		doc.addEventListener('touchmove', blockScroll, { capture: true, passive: false });
		// A re-render detaches the pressed element, and the finger's touch events keep going to it
		// without reaching the document, so it blocks the scroll itself too.
		held.source.addEventListener('touchmove', blockScroll, { passive: false });
	};

	const cancelPress = () => {
		press?.hold.cancel();
		press?.stop();
		press = null;
	};

	/** Says, where the device can, that a hold has picked something up. */
	const buzz = () => {
		const nav = win.navigator;
		if (typeof nav.vibrate === 'function') nav.vibrate(HOLD_BUZZ_MS);
	};

	/**
	 * Starts `begin`'s drag once the touch in `evt` has been held still for `ms`. Lifting or
	 * swiping before then leaves the gesture to the browser, so a tap stays a click and a swipe
	 * still scrolls; a swipe across the weeks steps them a week instead, and they follow the finger
	 * a little while it goes. A longer hold than `LONG_PRESS_MS` (a day-list row's) still calls
	 * `onHold` when lifted still after `LONG_PRESS_MS`, as a bar's does, rather than let the release
	 * be a tap that opens the note.
	 */
	const holdThen = (evt: PointerEvent, source: HTMLElement, onHold: TouchDrag['onHold'], begin: () => Drag, ms = LONG_PRESS_MS) => {
		cancelPress();
		const { pointerId } = evt;
		const from = { x: evt.clientX, y: evt.clientY };
		const grid = weeksEl !== null && weeksEl.contains(source) ? weeksEl : null;
		let swiping = false;
		// No buzz: a thumb resting on the list while reading would get one every time.
		let held = false;
		const heldTimer = onHold && ms > LONG_PRESS_MS ? win.setTimeout(() => (held = true), LONG_PRESS_MS) : null;
		const hold = createLongPress(
			from,
			{ set: (fn, ms) => win.setTimeout(fn, ms), clear: (id) => win.clearTimeout(id) },
			() => {
				buzz();
				start(begin(), { pointerId, source, onHold });
			},
			ms,
		);
		const follow = (e: PointerEvent) => {
			const dx = e.clientX - from.x;
			grid?.setCssStyles({ transform: Math.abs(dx) > Math.abs(e.clientY - from.y) ? `translateX(${Math.round(dx / 3)}px)` : '' });
		};
		const onPressMove = (e: PointerEvent) => {
			if (e.pointerId !== pointerId) return;
			if (swiping) follow(e);
			else if (hold.move({ x: e.clientX, y: e.clientY })) return;
			else if (grid) {
				swiping = true;
				follow(e);
			} else cancelPress();
		};
		const onPressEnd = (e: PointerEvent) => {
			if (e.pointerId !== pointerId) return;
			const step = swiping && e.type === 'pointerup' ? swipeStep(from, { x: e.clientX, y: e.clientY }) : 0;
			cancelPress();
			if (step !== 0) handlers.onSwipe(step);
			// Still within the slop, or the press would have been dropped as a scroll.
			if (held && !swiping && e.type === 'pointerup' && onHold) {
				swallowNextClick();
				onHold(e);
			}
		};
		win.addEventListener('pointermove', onPressMove);
		win.addEventListener('pointerup', onPressEnd);
		win.addEventListener('pointercancel', onPressEnd);
		win.addEventListener('contextmenu', blockContextMenu, { capture: true });
		press = {
			hold,
			pointerId,
			stop: () => {
				if (heldTimer !== null) win.clearTimeout(heldTimer);
				grid?.setCssStyles({ transform: '' });
				win.removeEventListener('pointermove', onPressMove);
				win.removeEventListener('pointerup', onPressEnd);
				win.removeEventListener('pointercancel', onPressEnd);
				if (!touch) win.removeEventListener('contextmenu', blockContextMenu, { capture: true });
			},
		};
	};

	/**
	 * Takes the window the weeks are in now, where a press on the view is heard. The view may have been
	 * moved to another since it was drawn. A drag left behind in the old one ends there.
	 */
	const enter = () => {
		const now = weeksEl?.ownerDocument;
		if (!now || now === doc) return;
		cancelPress();
		if (drag) finish(null);
		doc = now;
		win = doc.defaultView ?? activeWindow;
	};

	const listen = (el: HTMLElement) => {
		el.addEventListener('pointerdown', (evt) => {
			enter();
			const day = evt.button === 0 ? dayAt(evt) : null;
			if (day === null) return;
			const begin = (): Drag => ({ kind: 'select', anchor: day, current: day });
			if (evt.pointerType === 'mouse') start(begin());
			else holdThen(evt, el, () => handlers.onSelect(day, day), begin);
		});

		// Not `dblclick`: the first click re-renders the grid, so `dblclick` would target a detached
		// cell. The second click itself carries the count, and stopping it here keeps the day from
		// being selected (and its note opened) a second time. A double-click on an entry's bar is
		// meant for the entry, which its first click opened, not for the day under it.
		el.addEventListener(
			'click',
			(evt) => {
				if (evt.detail === 1) firstClick = dayAt(evt);
				const day = evt.detail === 2 ? (firstClick ?? dayAt(evt)) : null;
				if (day === null) return;
				evt.stopPropagation();
				if (!(evt.target as HTMLElement | null)?.closest?.(BAR_SELECTOR)) handlers.onSelect(day, day);
			},
			{ capture: true },
		);
	};

	return {
		active: () => drag !== null,
		attach: (el) => {
			weeksEl = el;
			// A drag carried across a re-render keeps its listeners on the window it started in.
			if (!drag && !press) enter();
			listen(el);
			highlight();
			showEdge();
			// The grid under a still pointer changed, so read the day under it again.
			if (drag && pointer) onMove(pointer);
		},
		startResize: (event, evt, edge) => {
			if (evt.button !== 0) return;
			enter();
			// The bar the pressed handle is on carries the entry's colors.
			const style = (evt.currentTarget as HTMLElement).parentElement?.style;
			const from = { x: evt.clientX, y: evt.clientY };
			const begin = (): Drag => ({
				kind: 'resize',
				edge,
				event,
				current: edge === 'end' ? event.end : event.start,
				from,
				moved: false,
				color: style?.getPropertyValue('--sidebar-calendar-bar-color') ?? '',
				text: style?.getPropertyValue('--sidebar-calendar-bar-text') ?? '',
				preview: null,
			});
			if (evt.pointerType !== 'mouse') {
				handlePress = { evt, begin };
				return;
			}
			// Keeps the grid's own pointerdown, and the bar's, from starting a range select or a move as well.
			evt.stopPropagation();
			evt.preventDefault();
			start(begin());
		},
		startMove: (event, evt, onMenu, holdMs = LONG_PRESS_MS) => {
			if (evt.button !== 0) return;
			// Keeps the grid's own pointerdown from starting a range select as well.
			evt.stopPropagation();
			// A finger that pressed one of the bar's handles drags that end once it has held.
			const resize = handlePress?.evt === evt ? handlePress.begin : null;
			handlePress = null;
			// The bar or row that was pressed, which carries the entry's colors.
			const source = evt.currentTarget as HTMLElement;
			enter();
			const day = dayAt(evt);
			const color = source.style.getPropertyValue('--sidebar-calendar-bar-color');
			const text = source.style.getPropertyValue('--sidebar-calendar-bar-text');
			const from = { x: evt.clientX, y: evt.clientY };
			const begin = resize ?? ((): Drag => ({ kind: 'move', event, anchor: day ?? event.start, current: day, from, color, text, moved: false, preview: null, stillAt: null }));
			if (evt.pointerType === 'mouse') start(begin());
			else holdThen(evt, source, onMenu ?? null, begin, holdMs);
		},
		cancel: () => {
			handlePress = null;
			cancelPress();
			if (drag) finish(null);
		},
	};
}

function ordered(a: DayKey, b: DayKey): [DayKey, DayKey] {
	return a <= b ? [a, b] : [b, a];
}
