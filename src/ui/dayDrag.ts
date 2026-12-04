import { addDays, DayKey, diffDays } from '../date/dayKey';
import type { CalendarEvent } from '../types';
import { createLongPress, LongPress, TOUCH_SLOP_PX } from './longPress';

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
	/** An entry's end handle was dragged to another day. `end` is never before the entry's start. */
	onResize: (event: CalendarEvent, end: DayKey) => void;
	/** An entry was dragged so that it starts on `start`, a day other than its own. */
	onMove: (event: CalendarEvent, start: DayKey) => void;
	/** Text for the range an entry would cover, shown on the drag preview. */
	describe: (start: DayKey, end: DayKey) => string;
	/**
	 * A drag was held just above (-1) or below (1) the weeks: show the week before or after, the
	 * way the wheel does, which a finger cannot do while it drags.
	 */
	onEdge: (direction: -1 | 1) => void;
	/** A drag began. */
	onBegin: () => void;
	/** The drag left where it was pressed: a move shows its preview, a range or an end left its day. */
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
	startResize: (event: CalendarEvent, evt: PointerEvent) => void;
	/**
	 * Starts moving an entry from a press on its bar or its row in the day list. On touch the press
	 * must be held first, and a hold released without moving calls `onMenu` instead, because a
	 * long press is the only way to reach the entry's menu where `contextmenu` never fires (iOS).
	 */
	startMove: (event: CalendarEvent, evt: PointerEvent, onMenu?: (evt: MouseEvent) => void) => void;
	/** Drops any drag or pending touch hold without acting, and removes its window listeners. */
	cancel: () => void;
}

/** A press on a day that may become a range, or a press on an entry's end handle. */
type Drag =
	| { kind: 'select'; anchor: DayKey; current: DayKey }
	| { kind: 'resize'; event: CalendarEvent; current: DayKey }
	/**
	 * `anchor` is the day pressed, which lands on `current`; null while off the grid. `preview` is
	 * the card under the pointer, created once the press has travelled far enough to be a move.
	 * `stillAt` is where a move pressed off the grid (on a day-list row) became one: the grid may
	 * grow under that point when the drag spreads, and a day that slid under a pointer that has not
	 * moved since is not one the user chose, so it counts only once the pointer moves on.
	 */
	| {
			kind: 'move';
			event: CalendarEvent;
			anchor: DayKey;
			current: DayKey | null;
			from: { x: number; y: number };
			color: string;
			/** The text color that reads on `color`; see `barTextColor`. */
			text: string;
			preview: HTMLElement | null;
			stillAt: { x: number; y: number } | null;
	  };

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
 * end handle, drags the entry's end to the day under the pointer instead. `startMove`, from a bar
 * or a day-list row, drags the whole entry; a release off the grid or on its own place does
 * nothing, so the press stays a click. Escape cancels any of them. One instance lives as long as
 * the view, so a drag survives the re-render that shows another month.
 *
 * Touch keeps taps and swipes for the browser: a day or entry becomes draggable only after a
 * still hold, and then the page stops scrolling under the finger until it lifts. Holding a day and
 * lifting selects that day; holding an entry and lifting opens its menu. End handles drag at once.
 * The mouse path is unchanged.
 */
export function createDayDrag(handlers: DayDragHandlers): DayDrag {
	let weeksEl: HTMLElement | null = null;
	let doc = activeDocument;
	let win = activeWindow;
	let drag: Drag | null = null;
	let touch: TouchDrag | null = null;
	/** A touch waiting to be held long enough, with the listeners that drop it. */
	let press: { hold: LongPress; pointerId: number; stop: () => void } | null = null;

	/** Where the pointer was last seen during a drag, to find the day under it after a re-render. */
	let pointer: { clientX: number; clientY: number } | null = null;
	/** The edge band a drag is held in, and the timer that slides the weeks while it stays there. */
	let edge: { direction: -1 | 1; timer: number } | null = null;
	/** Whether `onSpread` was called for the current drag. */
	let spreading = false;
	/**
	 * The day under the first click of what may become a double-click. That click selects the day,
	 * and the render after it can shift the grid under a still pointer (the pane's scrollbar coming
	 * or going widens every day), so the second click is meant for this day, not the one under it now.
	 */
	let firstClick: DayKey | null = null;

	// Cells span every row of their week, so the cell is under the pointer even over a bar.
	const dayAt = (at: { clientX: number; clientY: number }): DayKey | null => {
		const cell = doc.elementsFromPoint(at.clientX, at.clientY).find((el) => el.matches(DAY_SELECTOR));
		return cell?.instanceOf(HTMLElement) && weeksEl?.contains(cell) ? (cell.dataset.date ?? null) : null;
	};

	const range = (d: Drag): [DayKey, DayKey] | null => {
		switch (d.kind) {
			case 'select':
				return ordered(d.anchor, d.current);
			case 'resize':
				return [d.event.start, d.current < d.event.start ? d.event.start : d.current];
			case 'move': {
				if (d.current === null) return null;
				const start = addDays(d.event.start, diffDays(d.anchor, d.current));
				return [start, addDays(start, diffDays(d.event.start, d.event.end))];
			}
		}
	};

	const highlight = () => {
		if (!weeksEl) return;
		const shown = drag?.kind !== 'move' || drag.preview !== null;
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
	};

	/** The entry's rows and bars, faded while it is being moved. */
	const sources = (event: CalendarEvent) =>
		doc.querySelectorAll<HTMLElement>(`.sidebar-calendar [data-event="${CSS.escape(event.id)}"]`);

	const showPreview = (d: Extract<Drag, { kind: 'move' }>) => {
		const card = doc.body.createDiv({ cls: 'sidebar-calendar__drag-preview' });
		if (d.color) card.setCssProps({ '--sidebar-calendar-bar-color': d.color });
		if (d.text) card.setCssProps({ '--sidebar-calendar-bar-text': d.text });
		card.createDiv({ cls: 'sidebar-calendar__drag-preview-title', text: d.event.title });
		card.createDiv({ cls: 'sidebar-calendar__drag-preview-range' });
		d.preview = card;
		doc.body.addClass('sidebar-calendar-is-moving');
	};

	const updatePreview = (d: Extract<Drag, { kind: 'move' }>, evt: { clientX: number; clientY: number }) => {
		if (!d.preview) return;
		d.preview.setCssStyles({ left: `${evt.clientX}px`, top: `${evt.clientY}px` });
		const target = range(d);
		d.preview.toggleClass('is-off-grid', target === null);
		d.preview.find('.sidebar-calendar__drag-preview-range')?.setText(target ? handlers.describe(...target) : '');
		// The sidebar sits at the window's right edge, so the card opens to the left when it would not fit.
		d.preview.toggleClass('is-flipped', evt.clientX + d.preview.offsetWidth + 16 > win.innerWidth);
	};

	const hidePreview = (d: Drag) => {
		if (d.kind !== 'move' || !d.preview) return;
		d.preview.remove();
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
	 * nothing. A move counts once its preview shows, so a press on a list row does not slide either.
	 */
	const trackEdge = (at: { clientX: number; clientY: number }) => {
		const direction = drag && (drag.kind !== 'move' || drag.preview) ? edgeAt(at) : 0;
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
			if (drag.preview) {
				place(drag, evt);
				return;
			}
			if (Math.hypot(evt.clientX - drag.from.x, evt.clientY - drag.from.y) < slop()) return;
			showPreview(drag);
			if (drag.current === null) drag.stillAt = { x: evt.clientX, y: evt.clientY };
			place(drag, evt);
			spread();
			return;
		}
		const day = dayAt(evt);
		// Off the grid, the drag has left the pressed day: in the one-week view the weeks it may be
		// headed for must open before the edge band below the one row starts sliding it away.
		if (day === null) {
			spread();
			return;
		}
		if (day === drag.current) return;
		drag.current = day;
		highlight();
		spread();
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

	const releaseTouch = (held: TouchDrag | null) => {
		if (!held) return;
		held.source.removeClass('is-held');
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
		// The release point decides the day, even if no move event reported it.
		if (up) onMove(up);
		const done = drag;
		const held = touch;
		drag = null;
		touch = null;
		pointer = null;
		spreading = false;
		stopEdge();
		highlight();
		if (done) hidePreview(done);
		releaseTouch(held);
		removeWindowListeners();
		if (!done) return;
		let act = up ? action(done, up) : null;
		const onHold = held?.onHold;
		// A hold lifted where it started: the menu of an entry that was not dragged, or that one day.
		if (!act && up && onHold && (done.kind === 'move' ? done.preview === null : done.kind === 'select' && done.anchor === done.current)) {
			act = () => onHold(up);
		}
		if (key) {
			key.stopPropagation();
			// The button is still down on a cancelled resize or move; its release must not open the note.
			if (done.kind === 'resize' || (done.kind === 'move' && done.preview)) {
				win.addEventListener('pointerup', swallowNextClick, { capture: true, once: true });
			}
		}
		if (act) swallowNextClick();
		handlers.onEnd(act !== null, act && done.kind === 'move' ? done.current : null);
		act?.();
	};

	/** What a released drag does, or null when it does nothing and the release stays a plain click. */
	const action = (done: Drag, evt: PointerEvent): (() => void) | null => {
		if (evt.type !== 'pointerup') return null;
		switch (done.kind) {
			case 'move': {
				const moved = done.preview ? range(done) : null;
				return moved && moved[0] !== done.event.start ? () => handlers.onMove(done.event, moved[0]) : null;
			}
			case 'resize': {
				const [, end] = range(done) ?? [done.event.start, done.event.end];
				return end !== done.event.end ? () => handlers.onResize(done.event, end) : null;
			}
			case 'select':
				return done.anchor !== done.current ? () => handlers.onSelect(...ordered(done.anchor, done.current)) : null;
		}
	};

	const start = (next: Drag, held: TouchDrag | null = null) => {
		cancelPress();
		drag = next;
		touch = held;
		handlers.onBegin();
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

	/**
	 * Starts `begin`'s drag once the touch in `evt` has been held still. Lifting or swiping before
	 * then leaves the gesture to the browser, so a tap stays a click and a swipe still scrolls.
	 */
	const holdThen = (evt: PointerEvent, source: HTMLElement, onHold: TouchDrag['onHold'], begin: () => Drag) => {
		cancelPress();
		const { pointerId } = evt;
		const hold = createLongPress(
			{ x: evt.clientX, y: evt.clientY },
			{ set: (fn, ms) => win.setTimeout(fn, ms), clear: (id) => win.clearTimeout(id) },
			() => start(begin(), { pointerId, source, onHold }),
		);
		const onPressMove = (e: PointerEvent) => {
			if (e.pointerId === pointerId && !hold.move({ x: e.clientX, y: e.clientY })) cancelPress();
		};
		const onPressEnd = (e: PointerEvent) => {
			if (e.pointerId === pointerId) cancelPress();
		};
		win.addEventListener('pointermove', onPressMove);
		win.addEventListener('pointerup', onPressEnd);
		win.addEventListener('pointercancel', onPressEnd);
		win.addEventListener('contextmenu', blockContextMenu, { capture: true });
		press = {
			hold,
			pointerId,
			stop: () => {
				win.removeEventListener('pointermove', onPressMove);
				win.removeEventListener('pointerup', onPressEnd);
				win.removeEventListener('pointercancel', onPressEnd);
				if (!touch) win.removeEventListener('contextmenu', blockContextMenu, { capture: true });
			},
		};
	};

	const listen = (el: HTMLElement) => {
		el.addEventListener('pointerdown', (evt) => {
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
		attach: (el) => {
			weeksEl = el;
			// A drag carried across a re-render keeps its listeners on the window it started in.
			if (!drag && !press) {
				doc = el.ownerDocument;
				win = doc.defaultView ?? activeWindow;
			}
			listen(el);
			highlight();
			showEdge();
			// The grid under a still pointer changed, so read the day under it again.
			if (drag && pointer) onMove(pointer);
		},
		startResize: (event, evt) => {
			if (evt.button !== 0) return;
			// Keeps the grid's own pointerdown from starting a range select as well.
			evt.stopPropagation();
			evt.preventDefault();
			// The handle that was pressed; it keeps the finger's events while the end is dragged.
			const source = evt.currentTarget as HTMLElement;
			const held = evt.pointerType === 'mouse' ? null : { pointerId: evt.pointerId, source, onHold: null };
			start({ kind: 'resize', event, current: event.end }, held);
		},
		startMove: (event, evt, onMenu) => {
			if (evt.button !== 0) return;
			// Keeps the grid's own pointerdown from starting a range select as well.
			evt.stopPropagation();
			// The bar or row that was pressed, which carries the entry's colors.
			const source = evt.currentTarget as HTMLElement;
			const day = dayAt(evt);
			const color = source.style.getPropertyValue('--sidebar-calendar-bar-color');
			const text = source.style.getPropertyValue('--sidebar-calendar-bar-text');
			const from = { x: evt.clientX, y: evt.clientY };
			const begin = (): Drag => ({ kind: 'move', event, anchor: day ?? event.start, current: day, from, color, text, preview: null, stillAt: null });
			if (evt.pointerType === 'mouse') start(begin());
			else holdThen(evt, source, onMenu ?? null, begin);
		},
		cancel: () => {
			cancelPress();
			if (drag) finish(null);
		},
	};
}

function ordered(a: DayKey, b: DayKey): [DayKey, DayKey] {
	return a <= b ? [a, b] : [b, a];
}
