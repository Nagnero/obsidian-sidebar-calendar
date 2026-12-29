import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createWheelSteps, WheelInput } from '../src/ui/wheelSteps';

const event = (timeStamp: number, deltaY: number, more: Partial<WheelInput> = {}): WheelInput => ({ timeStamp, deltaY, deltaMode: 0, ctrlKey: false, wheelDeltaY: -deltaY * 3, ...more });
const notch = (timeStamp: number, deltaY = 100) => event(timeStamp, deltaY, { wheelDeltaY: deltaY > 0 ? -120 : 120 });

/** Weeks moved by the events, counted down the calendar. */
const weeks = (events: WheelInput[]) => {
	const step = createWheelSteps();
	return events.reduce((sum, evt) => sum + step(evt), 0);
};

/** A flick: `first` pixels in its first event, then a tail that dies away, an event every 16 ms. */
const flick = (first: number, decay = 0.93) => {
	const events: WheelInput[] = [];
	for (let delta = first, at = 0; delta > 1; delta *= decay, at += 16) events.push(event(at, delta));
	return events;
};

test('one notch of a mouse wheel is one week, however fast notches come, in both directions', () => {
	assert.equal(weeks([notch(0)]), 1);
	assert.equal(weeks([0, 80, 160].map((at) => notch(at))), 3);
	assert.equal(weeks([0, 10, 20, 30].map((at) => notch(at, -100))), -4);
	assert.equal(weeks([notch(0), notch(400), notch(500, -100)]), 1);
	assert.equal(weeks([event(0, 3, { deltaMode: 1, wheelDeltaY: undefined }), event(50, 3, { deltaMode: 1, wheelDeltaY: undefined })]), 2, 'scrolled in lines');
});

test('a flick on a trackpad moves a week or two, whatever its force and however long it takes to die away', () => {
	// d1-daily 4: this one, of about 830 px, moved 13 weeks.
	const light = weeks(flick(60));
	assert.ok(light >= 1 && light <= 2, `${light} weeks`);
	assert.equal(weeks(flick(60).map((evt) => ({ ...evt, wheelDeltaY: -120 }))), light, 'each event counted as a notch, as some drivers report them');
	const hard = weeks(flick(250, 0.96));
	assert.ok(hard >= 1 && hard <= 2, `${hard} weeks`);
	const slow = weeks(flick(250, 0.96).map((evt) => ({ ...evt, timeStamp: evt.timeStamp * 3 })));
	assert.ok(slow >= 1 && slow <= 2, `${slow} weeks over ${flick(250, 0.96).length * 48} ms`);
	const again = [...flick(60), ...flick(60).map((evt) => ({ ...evt, timeStamp: evt.timeStamp + 900 }))];
	assert.ok(weeks(again) > light, 'a second flick on top of the first moves on');
});

test('fingers that keep moving keep the calendar going, and a small move is a week', () => {
	assert.equal(weeks(Array.from({ length: 10 }, (_, i) => event(i * 16, 6))), 1);
	for (const speed of [() => 8, (i: number) => 8 + (i % 3), (i: number) => 8 + 4 * Math.sin(i / 7) + (i % 2)]) {
		const steady = weeks(Array.from({ length: 250 }, (_, i) => event(i * 16, speed(i))));
		assert.ok(steady >= 5 && steady <= 11, `${steady} weeks in 4 s`);
	}
});

test('turning back answers at once, and a pause starts a new scroll', () => {
	const down = Array.from({ length: 10 }, (_, i) => event(i * 16, 6));
	assert.equal(weeks([...down, ...down.map((evt) => ({ ...evt, timeStamp: evt.timeStamp + 160, deltaY: -6 }))]), 0);
	assert.equal(weeks([...down, ...down.map((evt) => ({ ...evt, timeStamp: evt.timeStamp + 600 }))]), 2);
	assert.equal(weeks([event(0, 30), event(400, 30)]), 0, 'distance left over from the last scroll is dropped');
});

test('in the middle of a trackpad\'s scroll an event as large as a notch is still the trackpad\'s', () => {
	assert.equal(weeks([event(0, 60), event(16, 40, { wheelDeltaY: -120 }), event(32, 80, { wheelDeltaY: -240 })]), 1);
});

test('Ctrl with the wheel, as a pinch sends it, moves nothing', () => {
	assert.equal(weeks([{ ...notch(0), ctrlKey: true }, event(20, 80, { ctrlKey: true })]), 0);
});
