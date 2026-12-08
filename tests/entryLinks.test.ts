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
		send(type, { pointerType, pointerId, target: part ? el(part) : { closest: () => null } });
	const tap = (part: Part | null) => {
		finger(part, 'pointerdown');
		finger(part, 'pointerup');
	};
	return { links, draw, send, lit, point, focus, finger, tap };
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
