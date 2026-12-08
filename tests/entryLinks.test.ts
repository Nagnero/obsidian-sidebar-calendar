import assert from 'node:assert/strict';
import { test } from 'node:test';
import { linkEntries } from '../src/ui/entryLinks';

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
	return { links, draw, send, lit, point, focus };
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

test('a finger lights up nothing: its hold outlines the entry instead', () => {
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
