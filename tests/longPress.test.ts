import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLongPress, isFling, LIST_HOLD_MS, LONG_PRESS_MS, swipeStep, SWIPE_PX, Timers, TOUCH_SLOP_PX } from '../src/ui/longPress';

/** A clock that runs only when told, so a hold can be timed exactly. */
function fakeTimers(): Timers & { advance: (ms: number) => void } {
	let now = 0;
	let next = 1;
	const pending = new Map<number, { at: number; fn: () => void }>();
	return {
		set: (fn, ms) => {
			pending.set(next, { at: now + ms, fn });
			return next++;
		},
		clear: (id) => void pending.delete(id),
		advance: (ms) => {
			now += ms;
			for (const [id, { at, fn }] of [...pending]) {
				if (at > now) continue;
				pending.delete(id);
				fn();
			}
		},
	};
}

test('a touch held still fires once the hold time has passed', () => {
	const timers = fakeTimers();
	let held = 0;
	createLongPress({ x: 0, y: 0 }, timers, () => held++);
	timers.advance(LONG_PRESS_MS - 1);
	assert.equal(held, 0);
	timers.advance(1);
	assert.equal(held, 1);
	timers.advance(LONG_PRESS_MS);
	assert.equal(held, 1);
});

test('a finger that wobbles within the slop still holds', () => {
	const timers = fakeTimers();
	let held = 0;
	const press = createLongPress({ x: 10, y: 10 }, timers, () => held++);
	assert.equal(press.move({ x: 10 + TOUCH_SLOP_PX, y: 10 }), true);
	timers.advance(LONG_PRESS_MS);
	assert.equal(held, 1);
});

test('a swipe before the hold fires is left to the browser as a scroll', () => {
	const timers = fakeTimers();
	let held = 0;
	const press = createLongPress({ x: 0, y: 0 }, timers, () => held++);
	assert.equal(press.move({ x: 0, y: TOUCH_SLOP_PX + 1 }), false);
	timers.advance(LONG_PRESS_MS);
	assert.equal(held, 0);
	assert.equal(press.move({ x: 0, y: 0 }), false);
});

test('a touch lifted early never fires', () => {
	const timers = fakeTimers();
	let held = 0;
	const press = createLongPress({ x: 0, y: 0 }, timers, () => held++);
	timers.advance(LONG_PRESS_MS / 2);
	press.cancel();
	timers.advance(LONG_PRESS_MS);
	assert.equal(held, 0);
});

test('a press can ask for a longer hold, as a list row does', () => {
	const timers = fakeTimers();
	let held = 0;
	createLongPress({ x: 0, y: 0 }, timers, () => held++, LIST_HOLD_MS);
	timers.advance(600);
	assert.equal(held, 0, 'a thumb resting 0.6 s while reading');
	timers.advance(LIST_HOLD_MS - 600);
	assert.equal(held, 1);
});

test('a finger lifted while still moving fast was flicking; one that slowed or stopped first was putting down', () => {
	const fast = [0, 16, 32, 48, 64, 80].map((t) => ({ x: 100, y: 500 - 2 * t, t }));
	assert.equal(isFling(fast, { x: 100, y: 340, t: 96 }), true, '2 px per ms up to the lift, which reports the last move');
	assert.equal(isFling(fast, { x: 100, y: 340, t: 300 }), false, 'held still for 200 ms before lifting');
	// Moves 45 ms apart, as a busy phone or a remote driver sends them: 32 px each.
	const spaced = [0, 45, 90, 135].map((t, i) => ({ x: 100, y: 500 - 32 * i, t }));
	assert.equal(isFling(spaced, { x: 100, y: 404, t: 195 }), true, 'the lift 60 ms after the last move');
	const slow = [0, 50, 100, 150].map((t) => ({ x: 100 + t / 5, y: 200, t }));
	assert.equal(isFling(slow, { x: 132, y: 200, t: 160 }), false, 'dragged at 0.2 px per ms');
	const settling = [0, 16, 32, 48].map((t) => ({ x: 140 + t / 16, y: 200, t }));
	assert.equal(isFling(settling, { x: 143, y: 200, t: 60 }), false, 'a finger settling onto its day, a pixel a frame');
	assert.equal(isFling([], { x: 0, y: 0, t: 10 }), false, 'never moved');
});

test('a sideways swipe steps a week the way a page turns; a short or slanting one does not', () => {
	assert.equal(swipeStep({ x: 200, y: 100 }, { x: 200 - SWIPE_PX, y: 110 }), 1, 'left: the next week');
	assert.equal(swipeStep({ x: 100, y: 100 }, { x: 100 + SWIPE_PX, y: 90 }), -1, 'right: the week before');
	assert.equal(swipeStep({ x: 200, y: 100 }, { x: 200 - SWIPE_PX + 1, y: 100 }), 0, 'too short');
	assert.equal(swipeStep({ x: 200, y: 100 }, { x: 120, y: 160 }), 0, 'more down than across');
});
