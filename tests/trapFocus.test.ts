import assert from 'node:assert/strict';
import { test } from 'node:test';
import { trapFocus } from '../src/ui/trapFocus';

/**
 * A dialog whose controls are `names`, in order; `date` ones are date fields. Its title comes
 * before them and is focused but no Tab stop, as on a phone (see `DurationModal`).
 */
function setup(names: string[]) {
	const focused: string[] = [];
	const timers: (() => void)[] = [];
	(globalThis as Record<string, unknown>).Node ??= { DOCUMENT_POSITION_FOLLOWING: 4 };
	const title = {
		name: 'title',
		tagName: 'DIV',
		tabIndex: -1,
		disabled: false,
		isShown: () => true,
		// Every control follows it.
		compareDocumentPosition: () => 4,
		focus: () => focused.push('title'),
	};
	const controls = names.map((name) => ({
		name,
		tagName: name.startsWith('date') ? 'INPUT' : 'BUTTON',
		type: name.startsWith('date') ? 'date' : 'submit',
		tabIndex: 0,
		disabled: false,
		isShown: () => true,
		focus: () => focused.push(name),
	}));
	const outside = { name: 'behind', closest: () => null };
	let keydown: (evt: object) => void = () => {};
	let focusin: (evt: object) => void = () => {};
	const doc = {
		activeElement: null as unknown,
		defaultView: { setTimeout: (fn: () => void) => timers.push(fn) },
		addEventListener: (_: string, fn: (evt: object) => void) => (focusin = fn),
		removeEventListener: () => {},
	};
	const all = [title, ...controls];
	const modalEl = {
		doc,
		querySelectorAll: () => all,
		addEventListener: (_: string, fn: (evt: object) => void) => (keydown = fn),
		contains: (node: unknown) => all.includes(node as (typeof all)[number]),
	};
	trapFocus(modalEl as unknown as HTMLElement);
	/** Shift+Tab (or Tab) on `name`; whether the dialog took it over. */
	const tab = (name: string, shiftKey: boolean) => {
		doc.activeElement = all.find((c) => c.name === name);
		let prevented = false;
		keydown({ key: 'Tab', shiftKey, preventDefault: () => (prevented = true) });
		return prevented;
	};
	const leave = () => focusin({ target: outside });
	const tick = () => timers.splice(0).forEach((fn) => fn());
	return { tab, leave, tick, focused };
}

test('Shift+Tab on the first control wraps to the last, and Tab on the last to the first', () => {
	const { tab, focused } = setup(['minus', 'cancel', 'apply']);
	assert.equal(tab('minus', true), true);
	assert.equal(tab('apply', false), true);
	assert.deepEqual(focused, ['apply', 'minus']);
});

test('a date field first keeps Shift+Tab for its own parts, and wraps only when the focus leaves it', () => {
	const { tab, leave, tick, focused } = setup(['date-start', 'cancel', 'apply']);
	assert.equal(tab('date-start', true), false, 'the browser moves to the date\'s month');
	tick();
	assert.deepEqual(focused, []);
	assert.equal(tab('date-start', true), false);
	leave();
	assert.deepEqual(focused, ['apply'], 'out of the field, around to the last control');
	// Focus that lands behind the dialog otherwise goes back where it was, here to the first control.
	tick();
	leave();
	assert.deepEqual(focused, ['apply', 'date-start']);
});

test('Shift+Tab on the title a phone\'s dialog opens on wraps to the last control; Tab leaves it to the browser, which goes on to the first', () => {
	const { tab, focused } = setup(['date-start', 'cancel', 'apply']);
	assert.equal(tab('title', true), true);
	assert.deepEqual(focused, ['apply']);
	assert.equal(tab('title', false), false);
	assert.deepEqual(focused, ['apply']);
});
