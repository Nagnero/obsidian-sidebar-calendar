/** How long a finger must rest on an entry or day before it can drag it or open its menu. */
export const LONG_PRESS_MS = 500;
/** A finger that travels this far before the hold fires is scrolling, not pressing. */
export const TOUCH_SLOP_PX = 10;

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
 * Waits for a touch to be held still for `LONG_PRESS_MS`, then calls `onHold` once. A touch that
 * moves farther than `TOUCH_SLOP_PX` first is left to the browser as a scroll, so swiping across
 * the calendar still scrolls the pane instead of selecting days.
 */
export function createLongPress(from: Point, timers: Timers, onHold: () => void): LongPress {
	let timer: number | null = timers.set(() => {
		timer = null;
		onHold();
	}, LONG_PRESS_MS);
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
