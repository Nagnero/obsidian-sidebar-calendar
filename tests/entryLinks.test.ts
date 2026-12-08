import assert from 'node:assert/strict';
import { test } from 'node:test';
import { linkEntries, TOUCH_LINK_MS } from '../src/ui/entryLinks';

interface Part {
	id: string;
	classes: Set<string>;
	/** Focused by the keyboard, so it matches `:focus-visible`. */
	keyboard: boolean;
}

/** A calendar's bars and rows, each `[data-event]` with its entry's id, and the events sent to its root. */
function page() {
	const listeners = new Map<string, (evt: object) => void>();
	let parts: Part[] = [];
	let active: Part | null = null;
	const el = (part: Part) => ({
		dataset: { event: part.id },
		addClass: (name: string) => part.classes.add(name),
		removeClass: (name: string) => part.classes.delete(name),
		closest: () => el(part),
		matches: (selector: string) => selector === ':focus-visible' && part.keyboard,
		part,
	});
	const root = {
		addEventListener: (type: string, fn: (evt: object) => void) => listeners.set(type, fn),
		contains: (node: { part?: Part } | null) => node?.part !== undefined && parts.includes(node.part),
		querySelectorAll: (selector: string) =>
			parts.filter((part) => (selector === '.is-linked' ? part.classes.has('is-linked') : selector === `[data-event="${part.id}"]`)).map(el),
		doc: {
			get activeElement() {
				return active ? el(active) : null;
			},
		},
		win: {
			setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms),
			clearTimeout: (id: number) => clearTimeout(id),
		},
	};
	(globalThis as Record<string, unknown>).CSS ??= { escape: (s: string) => s };
	const links = linkEntries(root as unknown as HTMLElement);
	/** Draws the bars and rows of `ids`, in place of the ones before. */
	const draw = (...ids: string[]) => (parts = ids.map((id) => ({ id, classes: new Set<string>(), keyboard: false })));
	const send = (type: string, evt: object) => listeners.get(type)?.(evt);
	const lit = () => parts.map((part) => part.classes.has('is-linked'));
	const point = (part: Part | null, pointerType = 'mouse') => send('pointerover', { pointerType, target: part ? el(part) : { closest: () => null } });
	const focus = (part: Part, keyboard: boolean) => {
		part.keyboard = keyboard;
		active = part;
		send('focusin', { target: el(part) });
	};
	/** A finger put down on `part`, or on a day outside any entry, and how it ends. */
	const finger = (part: Part | null, type: 'pointerdown' | 'pointerup' | 'pointercancel', pointerId = 1, pointerType = 'touch') =>
		send(type, { pointerType, pointerId, clientX: 0, clientY: 0, target: part ? el(part) : { closest: () => null } });
	/** The finger `pointerId`, put down at 0, 0, now at `x`, `y`. */
	const slide = (x: number, y: number, pointerId = 1) => send('pointermove', { pointerType: 'touch', pointerId, clientX: x, clientY: y });
	const tap = (part: Part | null) => {
		finger(part, 'pointerdown');
		finger(part, 'pointerup');
	};
	return { links, draw, send, lit, point, focus, finger, slide, tap };
}

test('pointing at one week of a bar lights up every week of it and its row, and nothing else', () => {
	const { draw, send, lit, point } = page();
	// Trip has a bar in two weeks and a row; Dentist one bar.
	const [tripWeek1, , dentist] = draw('trip', 'trip', 'dentist', 'trip');
	point(tripWeek1 ?? null);
	assert.deepEqual(lit(), [true, true, false, true]);
	point(dentist ?? null);
	assert.deepEqual(lit(), [false, false, true, false]);
	// Onto a day, outside any entry.
	point(null);
	assert.deepEqual(lit(), [false, false, false, false]);
	point(tripWeek1 ?? null);
	send('pointerleave', {});
	assert.deepEqual(lit(), [false, false, false, false], 'off the calendar');
});

test('a row focused from the keyboard lights up its bars; one focused by a click does not', () => {
	const { draw, send, lit, focus } = page();
	const [, , row] = draw('trip', 'trip', 'trip', 'dentist');
	focus(row as Part, true);
	assert.deepEqual(lit(), [true, true, true, false]);
	send('focusout', {});
	assert.deepEqual(lit(), [false, false, false, false]);
	focus(row as Part, false);
	assert.deepEqual(lit(), [false, false, false, false]);
});

test('a finger passing over a bar is no hover: a touch screen keeps the last tap as hovered', () => {
	const { draw, lit, point } = page();
	const [bar] = draw('trip', 'trip');
	point(bar ?? null, 'touch');
	assert.deepEqual(lit(), [false, false]);
});

test('a drag under way lights up nothing until it ends', () => {
	const { links, draw, lit, point } = page();
	const [bar, , other] = draw('trip', 'trip', 'dentist');
	point(bar ?? null);
	links.pause(true);
	assert.deepEqual(lit(), [false, false, false]);
	point(other ?? null);
	assert.deepEqual(lit(), [false, false, false], 'passing over another entry');
	links.pause(false);
	assert.deepEqual(lit(), [false, false, true]);
});

test('drawn again under a still pointer or focus, the entry lights up in its new bars and rows', () => {
	const { links, draw, lit, point, focus } = page();
	const [bar] = draw('trip', 'trip', 'dentist');
	point(bar ?? null);
	draw('dentist', 'trip', 'trip');
	links.refresh();
	assert.deepEqual(lit(), [false, true, true]);
	point(null);
	const [row] = draw('dentist', 'trip');
	focus(row as Part, true);
	draw('trip', 'dentist');
	links.refresh();
	assert.deepEqual(lit(), [false, false], 'the focus went with the old row');
});

test('a tap on any part of an entry lights up all of it, its row too, until another entry or a day is tapped', () => {
	const { draw, lit, tap } = page();
	const [tripWeek2, , dentist, tripRow] = draw('trip', 'dentist', 'dentist', 'trip', 'trip');
	tap(tripWeek2 ?? null);
	assert.deepEqual(lit(), [true, false, false, true, true]);
	tap(dentist ?? null);
	assert.deepEqual(lit(), [false, true, true, false, false]);
	tap(tripRow ?? null);
	assert.deepEqual(lit(), [true, false, false, true, true], 'from its row in the list');
	tap(null);
	assert.deepEqual(lit(), [false, false, false, false, false], 'a day');
});

test('a finger held on an entry lights it up before its hold picks it up, and a drag under way hides it', (t) => {
	t.mock.timers.enable({ apis: ['setTimeout'] });
	const { links, draw, lit, finger } = page();
	const [bar] = draw('trip', 'trip', 'dentist');
	finger(bar ?? null, 'pointerdown');
	t.mock.timers.tick(TOUCH_LINK_MS - 1);
	assert.deepEqual(lit(), [false, false, false]);
	t.mock.timers.tick(1);
	assert.deepEqual(lit(), [true, true, false]);
	links.pause(true);
	assert.deepEqual(lit(), [false, false, false]);
	links.pause(false);
	finger(bar ?? null, 'pointerup');
	assert.deepEqual(lit(), [true, true, false], 'a hold lifted where it was, to open the menu');
});

test('a press the page takes for a scroll lights nothing up, and leaves lit what the last tap lit', (t) => {
	t.mock.timers.enable({ apis: ['setTimeout'] });
	const { draw, lit, tap, finger } = page();
	const [trip, dentist] = draw('trip', 'dentist', 'trip');
	tap(trip ?? null);
	finger(dentist ?? null, 'pointerdown', 2);
	finger(dentist ?? null, 'pointercancel', 2);
	t.mock.timers.tick(TOUCH_LINK_MS * 2);
	assert.deepEqual(lit(), [true, false, true]);
	// A second finger's lift is not the first one's.
	finger(dentist ?? null, 'pointerdown', 3);
	finger(dentist ?? null, 'pointerup', 4);
	assert.deepEqual(lit(), [true, false, true]);
});

test('drawn again, what a finger lit goes dark; a mouse press lights nothing up', () => {
	const { links, draw, lit, tap, finger } = page();
	const [trip] = draw('trip', 'trip');
	tap(trip ?? null);
	draw('trip', 'trip');
	links.refresh();
	assert.deepEqual(lit(), [false, false]);
	const [bar] = draw('trip', 'trip');
	finger(bar ?? null, 'pointerdown', 1, 'mouse');
	finger(bar ?? null, 'pointerup', 1, 'mouse');
	assert.deepEqual(lit(), [false, false]);
});

test('on a screen with a mouse too, what a finger lit goes dark once the mouse points or clicks', () => {
	// j1-review #4: the touched entry stayed lit beside the one the mouse pointed at.
	const { draw, lit, tap, point, finger, send } = page();
	const [trip, , dentist] = draw('trip', 'trip', 'dentist');
	tap(trip ?? null);
	assert.deepEqual(lit(), [true, true, false]);
	point(dentist ?? null);
	assert.deepEqual(lit(), [false, false, true], 'only what the mouse points at');
	send('pointerleave', {});
	tap(trip ?? null);
	// A click elsewhere, one that opens a note and draws nothing again.
	finger(null, 'pointerdown', 7, 'mouse');
	finger(null, 'pointerup', 7, 'mouse');
	assert.deepEqual(lit(), [false, false, false]);
});

test('a press the page takes for a scroll only after it lit up gives back what was lit before it', (t) => {
	// j1-review #5, j2-users #6: a thumb rested on a row, then scrolled; the row stayed lit, and the last tap's light was gone.
	t.mock.timers.enable({ apis: ['setTimeout'] });
	const { draw, lit, tap, finger } = page();
	const [trip, , dentist] = draw('trip', 'trip', 'dentist');
	tap(trip ?? null);
	finger(dentist ?? null, 'pointerdown');
	t.mock.timers.tick(TOUCH_LINK_MS + 20);
	assert.deepEqual(lit(), [false, false, true], 'the resting thumb lights its row');
	finger(dentist ?? null, 'pointercancel');
	assert.deepEqual(lit(), [true, true, false]);
	tap(null);
	finger(dentist ?? null, 'pointerdown');
	t.mock.timers.tick(TOUCH_LINK_MS + 20);
	finger(dentist ?? null, 'pointercancel');
	assert.deepEqual(lit(), [false, false, false], 'with nothing lit before, nothing');
});

test('a finger already sliding when its light is due lights nothing until it lifts, and nothing at all once it goes as far as a scroll', (t) => {
	t.mock.timers.enable({ apis: ['setTimeout'] });
	const { draw, lit, finger, slide } = page();
	const [trip, , dentist] = draw('trip', 'trip', 'dentist');
	finger(trip ?? null, 'pointerdown');
	slide(3, 4);
	t.mock.timers.tick(TOUCH_LINK_MS);
	assert.deepEqual(lit(), [false, false, false], '5 px by then');
	finger(trip ?? null, 'pointerup');
	assert.deepEqual(lit(), [true, true, false], 'a tap that wobbled');
	// A week swipe starting on a bar, or a scroll starting on a row, that the page has not cancelled yet.
	finger(dentist ?? null, 'pointerdown');
	slide(6, 0);
	slide(30, 2);
	t.mock.timers.tick(TOUCH_LINK_MS);
	finger(dentist ?? null, 'pointerup');
	assert.deepEqual(lit(), [true, true, false], "the swipe lit nothing and left the last tap's light");
});

test('drawn again during a press, a scroll after it does not bring back a light from the old drawing', (t) => {
	t.mock.timers.enable({ apis: ['setTimeout'] });
	const { links, draw, lit, tap, finger } = page();
	const [trip, , dentist] = draw('trip', 'trip', 'dentist');
	tap(trip ?? null);
	finger(dentist ?? null, 'pointerdown');
	t.mock.timers.tick(TOUCH_LINK_MS);
	links.refresh();
	finger(dentist ?? null, 'pointercancel');
	assert.deepEqual(lit(), [false, false, false]);
});

test('a slow scroll lights nothing: by the time a light is due it has gone farther than a resting finger', (t) => {
	// g5-users L1: a list scrolled slowly from a row lit that row from 100 ms until the page took the press for a scroll.
	t.mock.timers.enable({ apis: ['setTimeout'] });
	const { draw, lit, tap, finger, slide } = page();
	const [trip, , dentist] = draw('trip', 'trip', 'dentist');
	tap(trip ?? null);
	finger(dentist ?? null, 'pointerdown');
	// 25 px a second, a move each 20 ms, until the page cancels it at about 16 px.
	const seen: boolean[][] = [];
	for (let ms = 20; ms <= 640; ms += 20) {
		t.mock.timers.tick(20);
		slide(0, ms / 40);
		seen.push(lit());
	}
	finger(dentist ?? null, 'pointercancel');
	for (const state of [...seen, lit()]) assert.deepEqual(state, [true, true, false], 'the last tap\'s light, all along');
});

test('a finger that lit its entry and then slides farther than a hold allows puts the earlier light back at once', (t) => {
	t.mock.timers.enable({ apis: ['setTimeout'] });
	const { links, draw, lit, tap, finger, slide } = page();
	const [trip, , dentist] = draw('trip', 'trip', 'dentist');
	tap(trip ?? null);
	finger(dentist ?? null, 'pointerdown');
	t.mock.timers.tick(TOUCH_LINK_MS);
	assert.deepEqual(lit(), [false, false, true], 'resting');
	slide(0, 8);
	assert.deepEqual(lit(), [false, false, true], 'as far as a hold allows');
	slide(0, 11);
	assert.deepEqual(lit(), [true, true, false], 'before the page cancels it');
	// A hold that picked its entry up and drags it keeps it lit when the drag ends where it began.
	finger(dentist ?? null, 'pointerdown', 2);
	t.mock.timers.tick(TOUCH_LINK_MS);
	links.pause(true);
	slide(0, 40, 2);
	links.pause(false);
	assert.deepEqual(lit(), [false, false, true]);
});
