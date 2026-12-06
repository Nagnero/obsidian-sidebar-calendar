/** How long a finger must rest on an entry or day before it can drag it or open its menu. */
export const LONG_PRESS_MS = 500;
/**
 * The hold for a row of the day list, which on a phone is what the thumb scrolls: a thumb that
 * rests there while reading (about 0.6 s) and then swipes must scroll the list, not pick the entry up.
 */
export const LIST_HOLD_MS = 800;
/** A finger that travels this far before the hold fires is scrolling, not pressing. */
export const TOUCH_SLOP_PX = 10;
/** The buzz, where the device has one, that says a hold has picked something up. */
export const HOLD_BUZZ_MS = 15;
/**
 * A finger lifted while still moving faster than this, in pixels per millisecond, was flicking to
 * scroll, not putting a dragged entry or range down: a deliberate drop slows onto its day first.
 */
export const FLING_PX_PER_MS = 0.3;
/** How far back from its last move the finger's speed is measured; a finger still this long before lifting had stopped. */
const FLING_WINDOW_MS = 100;
/** A horizontal swipe over the weeks travels at least this far, and twice as far as it goes up or down. */
export const SWIPE_PX = 48;

export interface Point {
	x: number;
	y: number;
}

/** The window's timers, passed in so a popout window's own clock is used and tests can fake it. */
export interface Timers {
	set: (fn: () => void, ms: number) => number;
	clear: (id: number) => void;
}

export interface LongPress {
	/** Reports where the finger is now; returns true only while the press is still waiting to fire. */
	move: (to: Point) => boolean;
	/** Drops the press without firing. */
	cancel: () => void;
}

/**
 * Waits for a touch to be held still for `ms`, then calls `onHold` once. A touch that moves
 * farther than `TOUCH_SLOP_PX` first is left to the browser as a scroll, so swiping across the
 * calendar still scrolls the pane instead of selecting days.
 */
export function createLongPress(from: Point, timers: Timers, onHold: () => void, ms = LONG_PRESS_MS): LongPress {
	let timer: number | null = timers.set(() => {
		timer = null;
		onHold();
	}, ms);
	const cancel = () => {
		if (timer !== null) timers.clear(timer);
		timer = null;
	};
	return {
		move: (to) => {
			if (timer === null) return false;
			if (travelled(from, to) <= TOUCH_SLOP_PX) return true;
			cancel();
			return false;
		},
		cancel,
	};
}

export function travelled(from: Point, to: Point): number {
	return Math.hypot(to.x - from.x, to.y - from.y);
}

/** Where a pointer was at a moment, in the event's own milliseconds. */
export interface Sample extends Point {
	t: number;
}

/**
 * Whether a finger lifted at `up` was still flicking: it moved within `FLING_WINDOW_MS` of lifting,
 * and its moves (`samples`, oldest first) over that long before its last one went faster than
 * `FLING_PX_PER_MS`. A lift reports where the last move was, so the speed is read from the moves.
 * A finger that stopped first, or never moved, was not flicking.
 */
export function isFling(samples: readonly Sample[], up: Sample): boolean {
	const last = samples[samples.length - 1];
	if (!last || up.t - last.t > FLING_WINDOW_MS) return false;
	const within = samples.filter((s) => last.t - s.t <= FLING_WINDOW_MS);
	const from = within.length > 1 ? within[0] : samples[samples.length - 2];
	if (!from) return false;
	return travelled(from, last) / Math.max(last.t - from.t, 1) > FLING_PX_PER_MS;
}

/**
 * The week a swipe from `from` to `to` steps to: 1 (the next) for a finger moving left, -1 for
 * one moving right, as a page is turned; 0 for a move too short or too far off the horizontal.
 */
export function swipeStep(from: Point, to: Point): -1 | 0 | 1 {
	const dx = to.x - from.x;
	const dy = to.y - from.y;
	if (Math.abs(dx) < SWIPE_PX || Math.abs(dx) < 2 * Math.abs(dy)) return 0;
	return dx < 0 ? 1 : -1;
}
