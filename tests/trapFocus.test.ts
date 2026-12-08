import assert from 'node:assert/strict';
import { test } from 'node:test';
import { trapFocus } from '../src/ui/trapFocus';

/**
 * A dialog whose controls are `names`, in order; `date` ones are date fields. Its title comes
 * before them and is focused but no Tab stop, as on a phone (see `DurationModal`). The guards
 * `trapFocus` adds go before and after everything else, as `createSpan` puts them.
 */
function setup(names: string[]) {
	const focused: string[] = [];
	(globalThis as Record<string, unknown>).Node ??= { DOCUMENT_POSITION_FOLLOWING: 4 };
	const control = (name: string, extra: object = {}) => ({
		name,
		tagName: name.startsWith('date') ? 'INPUT' : 'BUTTON',
		type: name.startsWith('date') ? 'date' : 'submit',
		tabIndex: 0,
		disabled: false,
		isShown: () => true,
		focus: () => focused.push(name),
		remove: () => {},
		...extra,
	});
	// Every control follows the title.
	const title = control('title', { tagName: 'DIV', type: undefined, tabIndex: -1, compareDocumentPosition: () => 4 });
	const controls = names.map((name) => control(name));
	const outside = { name: 'behind', closest: () => null };
	let keydown: (evt: object) => void = () => {};
	let focusin: (evt: object) => void = () => {};
	const doc = {
		activeElement: null as unknown,
		addEventListener: (_: string, fn: (evt: object) => void) => (focusin = fn),
		removeEventListener: () => {},
	};
	const all: ReturnType<typeof control>[] = [title, ...controls];
	const modalEl = {
		doc,
		querySelectorAll: () => all,
		addEventListener: (_: string, fn: (evt: object) => void) => (keydown = fn),
		contains: (node: unknown) => all.includes(node as (typeof all)[number]),
		createSpan: ({ prepend, attr }: { prepend?: boolean; attr?: { tabindex?: number } }) => {
			const guard = control(prepend ? 'guard-before' : 'guard-after', { tagName: 'SPAN', type: undefined, tabIndex: attr?.tabindex ?? 0 });
			if (prepend) all.unshift(guard);
			else all.push(guard);
			return guard;
		},
	};
	trapFocus(modalEl as unknown as HTMLElement);
	const find = (name: string) => all.find((c) => c.name === name);
	/** Shift+Tab (or Tab) on `name`; whether the dialog took it over. */
	const tab = (name: string, shiftKey: boolean) => {
		doc.activeElement = find(name);
		let prevented = false;
		keydown({ key: 'Tab', shiftKey, preventDefault: () => (prevented = true) });
		return prevented;
	};
	/** The browser moved the focus to `name`. */
	const land = (name: string) => focusin({ target: find(name) ?? outside });
	/**
	 * Shift+Tab (or Tab) on `name`, from a date field's last part that way, and where the focus ends
	 * up. What the dialog leaves to the browser goes to the next stop that way in the dialog, or
	 * nowhere: Obsidian leaves nothing behind a dialog the browser can reach, so the focus stays.
	 */
	const press = (name: string, shiftKey: boolean) => {
		const before = focused.length;
		if (tab(name, shiftKey)) return focused.at(-1);
		const from = all.findIndex((c) => c.name === name);
		const way = shiftKey ? all.slice(0, from).reverse() : all.slice(from + 1);
		const next = way.find((c) => c.tabIndex >= 0);
		if (!next) return name;
		land(next.name);
		return focused.length > before ? focused.at(-1) : next.name;
	};
	/** Each guard's `tabIndex`, before and after. */
	const guards = () => [find('guard-before')?.tabIndex, find('guard-after')?.tabIndex];
	return { tab, land, press, guards, focused, all };
}

test('Shift+Tab on the first control wraps to the last, and Tab on the last to the first', () => {
	const { tab, focused } = setup(['days', 'cancel', 'apply']);
	assert.equal(tab('days', true), true);
	assert.equal(tab('apply', false), true);
	assert.deepEqual(focused, ['apply', 'days']);
});

test('a date field first keeps Shift+Tab for its own parts, and the guard before it passes the focus around to the last control', () => {
	// h2-phone, j1-review #3, j2-users #7: in Obsidian, Shift+Tab out of Starts had nowhere to go, and the
	// focus stayed in it for good. Its parts stay a Shift+Tab apart, as the keyboard path to its day needs.
	const { tab, press } = setup(['date-start', 'minus', 'cancel', 'apply']);
	assert.equal(tab('date-start', true), false, "the browser moves to the date's part before, or out of it");
	assert.equal(press('date-start', true), 'apply');
	assert.equal(press('apply', false), 'date-start');
});

test('a date field last keeps Tab for its own parts, and the guard after it passes the focus around to the first control', () => {
	const { tab, press } = setup(['cancel', 'apply', 'date-end']);
	assert.equal(tab('date-end', false), false);
	assert.equal(press('date-end', false), 'cancel');
	assert.equal(press('cancel', true), 'date-end');
});

test('the guards are no stops of their own: a control at either end next to one still wraps past it', () => {
	const { tab, focused, all } = setup(['days', 'apply']);
	assert.deepEqual(all.map((c) => c.name), ['guard-before', 'title', 'days', 'apply', 'guard-after']);
	assert.equal(tab('apply', false), true);
	assert.equal(tab('days', true), true);
	assert.deepEqual(focused, ['days', 'apply']);
});

test('focus that lands behind the dialog goes back to where it last was, or to its first control', () => {
	const { land, focused } = setup(['days', 'cancel', 'apply']);
	land('behind');
	assert.deepEqual(focused, ['days']);
	land('cancel');
	land('behind');
	assert.deepEqual(focused, ['days', 'cancel']);
});

test("Shift+Tab on the title a phone's dialog opens on wraps to the last control; Tab leaves it to the browser, which goes on to the first", () => {
	const { tab, focused } = setup(['date-start', 'cancel', 'apply']);
	assert.equal(tab('title', true), true);
	assert.deepEqual(focused, ['apply']);
	assert.equal(tab('title', false), false);
	assert.deepEqual(focused, ['apply']);
});

test('a guard is a Tab stop only for the key that may leave a date field at its end, so the focus Obsidian gives a dialog on opening passes it by', () => {
	// g5-code #1: Obsidian focuses the first focusable element once a dialog has opened; a guard there sent the focus to the last control.
	const { tab, land, guards, focused } = setup(['date-start', 'cancel', 'apply', 'date-end']);
	assert.deepEqual(guards(), [-1, -1], 'as the dialog opens');
	tab('cancel', false);
	assert.deepEqual(guards(), [-1, -1], 'a Tab between two buttons');
	tab('date-start', true);
	assert.deepEqual(guards(), [0, -1]);
	tab('date-end', false);
	assert.deepEqual(guards(), [-1, 0], 'a stop for one key only');
	land('guard-after');
	assert.deepEqual([guards(), focused], [[-1, -1], ['date-start']]);
});
