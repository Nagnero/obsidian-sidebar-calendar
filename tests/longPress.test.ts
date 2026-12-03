import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLongPress, LONG_PRESS_MS, Timers, TOUCH_SLOP_PX } from '../src/ui/longPress';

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
