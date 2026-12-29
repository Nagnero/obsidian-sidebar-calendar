import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDayDrag, DayDragHandlers } from '../src/ui/dayDrag';
import { LIST_HOLD_MS, LONG_PRESS_MS } from '../src/ui/longPress';
import type { CalendarEvent } from '../src/types';

const ROW = 50;
type Listener = (evt: object) => void;

/**
 * A fake grid of `rows` weeks from y 100, seven 40 px days from x 0, the day list right under it,
 * and a window whose timers run only when `tick` is called.
 */
function setup() {
	const noop = () => {};
	const classes = new Map<string, boolean>();
	const offGrid: boolean[] = [];
	/** A card's range line: its text, with each `[date]` written in a span that does not wrap. */
	const rangeLine = () => {
		let text = '';
		return {
			text: () => text,
			empty: () => (text = ''),
			setText: (t: string) => (text = t),
			appendText: (t: string) => (text += t),
			createSpan: ({ text: t }: { text: string }) => (text += `[${t}]`),
		};
	};
	const el = (extra: object = {}): Record<string, unknown> => {
		const range = rangeLine();
		return {
			toggleClass: (name: string, on: boolean) => {
				classes.set(name, on);
				if (name === 'is-off-grid') offGrid.push(on);
			},
			addClass: noop,
			removeClass: noop,
			setCssProps: noop,
			setCssStyles: noop,
			remove: noop,
			offsetWidth: 100,
			range,
			find: () => range,
			createDiv: () => el(),
			...extra,
		};
	};
	const winListeners = new Map<string, Set<Listener>>();
	const intervals = new Map<number, () => void>();
	const timeouts = new Map<number, { fn: () => void; ms: number }>();
	const buzzes: number[] = [];
	const cards: unknown[] = [];
	let nextId = 1;
	const win = {
		innerWidth: 1000,
		navigator: { vibrate: (ms: number) => buzzes.push(ms) },
		addEventListener: (type: string, fn: Listener) => {
			const set = winListeners.get(type) ?? new Set<Listener>();
			winListeners.set(type, set.add(fn));
		},
		removeEventListener: (type: string, fn: Listener) => winListeners.get(type)?.delete(fn),
		setInterval: (fn: () => void) => {
			intervals.set(nextId, fn);
			return nextId++;
		},
		clearInterval: (id: number) => intervals.delete(id),
		setTimeout: (fn: () => void, ms: number) => {
			timeouts.set(nextId, { fn, ms });
			return nextId++;
		},
		clearTimeout: (id: number) => timeouts.delete(id),
	};
	let cells: Record<string, unknown>[][] = [];
	/** The bars and rows the page has for the entry, as `[data-event]` finds them. */
	let entryEls: { classes: Set<string> }[] = [];
	/** Draws `count` bars and rows of the entry, in place of the ones before. */
	const entry = (count: number) => {
		entryEls = Array.from({ length: count }, () => {
			const classes = new Set<string>();
			return { classes, addClass: (name: string) => classes.add(name), removeClass: (name: string) => classes.delete(name) };
		});
		return entryEls;
	};
	const doc = {
		defaultView: win,
		body: el({
			createDiv: () => {
				const card = el();
				cards.push(card);
				return card;
			},
		}),
		addEventListener: noop,
		removeEventListener: noop,
		querySelectorAll: (selector: string) => (selector.includes('data-event') ? entryEls : []),
		elementsFromPoint: (x: number, y: number) => {
			const row = cells[Math.floor((y - 100) / ROW)];
			return y >= 100 && row && x >= 0 && x < 280 ? [row[Math.floor(x / 40)]] : [];
		},
	};
	const gridListeners = new Map<string, Listener>();
	/** A grid of `rows` weeks starting on December `firstDay`, 2026. */
	const grid = (rows: number, firstDay: number) => {
		cells = Array.from({ length: rows }, (_, r) => Array.from({ length: 7 }, (_, c) => el({
			dataset: { date: `2026-12-${String(firstDay + r * 7 + c).padStart(2, '0')}` },
			matches: () => true,
			instanceOf: () => true,
		})));
		const all = cells.flat();
		const gridEl: Record<string, unknown> = el({
			ownerDocument: doc,
			// A cell, a bar (marked `inGrid`) or the grid itself.
			contains: (node: unknown) => node === gridEl || all.includes(node as Record<string, unknown>) || (node as { inGrid?: boolean }).inGrid === true,
			querySelectorAll: () => all,
			getBoundingClientRect: () => ({ left: 0, right: 280, top: 100, bottom: 100 + rows * ROW }),
			addEventListener: (type: string, fn: Listener) => gridListeners.set(type, fn),
			removeEventListener: noop,
			setPointerCapture: noop,
			releasePointerCapture: noop,
			hasPointerCapture: () => false,
		});
		return gridEl as unknown as HTMLElement;
	};
	const globals = globalThis as Record<string, unknown>;
	globals.activeDocument = doc;
	globals.activeWindow = win;
	globals.HTMLElement ??= class {};
	globals.CSS ??= { escape: (s: string) => s };
	const fire = (type: string, evt: object) =>
		[...(winListeners.get(type) ?? [])].forEach((fn) => fn({ type, pointerId: 1, pointerType: 'mouse', button: 0, ...evt }));
	const tick = () => [...intervals.values()].forEach((fn) => fn());
	/** Runs the timeouts due within `ms` of being set, as a finger held that long would. */
	const hold = (ms: number) => {
		for (const [id, timeout] of [...timeouts]) {
			if (timeout.ms > ms) continue;
			timeouts.delete(id);
			timeout.fn();
		}
	};
	return { doc, grid, gridListeners, fire, tick, hold, intervals, offGrid, classes, buzzes, cards, entry, winListeners, timeouts };
}

function handlers(log: string[], extra: Partial<DayDragHandlers> = {}): DayDragHandlers {
	return {
		onSelect: (start, end) => log.push(`select ${start}..${end}`),
		onResize: (_, start, end) => log.push(`resize ${start}..${end}`),
		onMove: (_, start) => log.push(`move to ${start}`),
		describe: () => '',
		onEdge: (direction) => log.push(`edge ${direction}`),
		onSwipe: (direction) => log.push(`swipe ${direction}`),
		onBegin: () => log.push('begin'),
		onSpread: () => log.push('spread'),
		onEnd: (acted, dropDay) => log.push(`end ${acted} ${dropDay}`),
		...extra,
	};
}

const event = { id: 'x', title: 'Dentist', start: '2026-12-08', end: '2026-12-08' } as CalendarEvent;
const press = (x: number, y: number) =>
	({ button: 0, pointerType: 'mouse', pointerId: 1, clientX: x, clientY: y, currentTarget: { style: { getPropertyValue: () => '' } }, stopPropagation() {}, preventDefault() {} }) as unknown as PointerEvent;

test('one-week view: a list row nudged and released where it is moves nothing, and the preview says so', () => {
	const { grid, fire, offGrid } = setup();
	const log: string[] = [];
	// What the view does when a drag spreads in the one-week view: three rows, under the still pointer.
	const drag = createDayDrag(handlers(log, { onSpread: () => drag.attach(grid(3, 6)) }));
	drag.attach(grid(1, 6));
	drag.startMove(event, press(60, 190));
	fire('pointermove', { clientX: 60, clientY: 196 });
	assert.equal(offGrid.at(-1), true, 'the day that slid under the pointer is not shown as the target');
	fire('pointerup', { clientX: 60, clientY: 196 });
	assert.deepEqual(log, ['begin', 'end false null']);
});

test('one-week view: once the pointer moves on from where the grid grew, the day under it counts', () => {
	const { grid, fire, offGrid } = setup();
	const log: string[] = [];
	const drag = createDayDrag(handlers(log, { onSpread: () => drag.attach(grid(3, 6)) }));
	drag.attach(grid(1, 6));
	drag.startMove(event, press(60, 190));
	fire('pointermove', { clientX: 60, clientY: 196 });
	fire('pointermove', { clientX: 140, clientY: 230 });
	assert.equal(offGrid.at(-1), false);
	fire('pointerup', { clientX: 140, clientY: 230 });
	assert.deepEqual(log, ['begin', 'end true 2026-12-23', 'move to 2026-12-23']);
});

test('a bar moved without the grid growing under it still drops where it is released', () => {
	const { grid, fire } = setup();
	const log: string[] = [];
	const drag = createDayDrag(handlers(log));
	drag.attach(grid(1, 6));
	drag.startMove(event, press(100, 125));
	fire('pointermove', { clientX: 140, clientY: 125 });
	fire('pointerup', { clientX: 140, clientY: 125 });
	assert.deepEqual(log, ['begin', 'spread', 'end true 2026-12-09', 'move to 2026-12-09']);
});

test('one-week view: a range or an end dragged straight down opens the rows before the weeks slide', () => {
	for (const kind of ['select', 'resize'] as const) {
		const { grid, gridListeners, fire, tick } = setup();
		const log: string[] = [];
		const drag = createDayDrag(handlers(log));
		drag.attach(grid(1, 6));
		if (kind === 'select') gridListeners.get('pointerdown')?.({ button: 0, pointerType: 'mouse', pointerId: 1, clientX: 100, clientY: 125 });
		else drag.startResize(event, press(100, 125), 'end');
		fire('pointermove', { clientX: 100, clientY: 160 });
		tick();
		assert.deepEqual(log, ['begin', 'spread', 'edge 1'], kind);
		drag.cancel();
	}
});

test('when the rows open under a drag held below the one row, the weeks do not slide', () => {
	const { grid, gridListeners, fire, intervals, classes } = setup();
	const drag = createDayDrag(handlers([], { onSpread: () => drag.attach(grid(3, 6)) }));
	drag.attach(grid(1, 6));
	gridListeners.get('pointerdown')?.({ button: 0, pointerType: 'mouse', pointerId: 1, clientX: 100, clientY: 125 });
	fire('pointermove', { clientX: 100, clientY: 160 });
	assert.equal(intervals.size, 0);
	assert.equal(classes.get('is-sliding-down'), false);
	drag.cancel();
});

test('a drag held in an edge band marks that edge until it leaves', () => {
	const { grid, gridListeners, fire, classes } = setup();
	const drag = createDayDrag(handlers([]));
	drag.attach(grid(3, 6));
	gridListeners.get('pointerdown')?.({ button: 0, pointerType: 'mouse', pointerId: 1, clientX: 100, clientY: 125 });
	fire('pointermove', { clientX: 140, clientY: 125 });
	fire('pointermove', { clientX: 140, clientY: 90 });
	assert.equal(classes.get('is-sliding-up'), true);
	fire('pointermove', { clientX: 140, clientY: 125 });
	assert.equal(classes.get('is-sliding-up'), false);
	drag.cancel();
});

test('a double-click on a day adds to it, and one on an entry\'s bar does not', () => {
	const { grid, gridListeners } = setup();
	const log: string[] = [];
	const drag = createDayDrag(handlers(log));
	drag.attach(grid(1, 6));
	const click = (target: object) => ({ detail: 2, clientX: 60, clientY: 125, target, stopPropagation: () => log.push('stopped') });
	gridListeners.get('click')?.(click({ closest: () => null }));
	gridListeners.get('click')?.(click({ closest: (selector: string) => (selector === '.sidebar-calendar__bar' ? {} : null) }));
	assert.deepEqual(log, ['stopped', 'select 2026-12-07..2026-12-07', 'stopped']);
});

test('a double-click adds to the day its first click hit, even when the grid shifted under the pointer in between', () => {
	const { grid, gridListeners } = setup();
	const log: string[] = [];
	const drag = createDayDrag(handlers(log));
	drag.attach(grid(1, 6));
	const click = (detail: number) => ({ detail, clientX: 60, clientY: 125, target: { closest: () => null }, stopPropagation: () => {} });
	gridListeners.get('click')?.(click(1));
	// The first click re-rendered the grid, and a scrollbar going away moved each day right under the pointer.
	drag.attach(grid(1, 5));
	gridListeners.get('click')?.(click(2));
	assert.deepEqual(log, ['select 2026-12-07..2026-12-07']);
});

/** A finger pressing a bar (in the grid) or a list row (not), at `x`, `y`. */
const touchPress = (x: number, y: number, inGrid: boolean) =>
	({
		button: 0,
		pointerType: 'touch',
		pointerId: 1,
		clientX: x,
		clientY: y,
		timeStamp: 0,
		currentTarget: {
			inGrid,
			style: { getPropertyValue: () => '' },
			addClass() {},
			removeClass() {},
			addEventListener() {},
			removeEventListener() {},
			setPointerCapture() {},
			releasePointerCapture() {},
			hasPointerCapture: () => false,
		},
		stopPropagation() {},
		preventDefault() {},
	}) as unknown as PointerEvent;
const touch = (x: number, y: number, t: number) => ({ pointerType: 'touch', clientX: x, clientY: y, timeStamp: t });
/** The range line of a drag card, with its unwrapping dates in brackets. */
const rangeText = (card: unknown) => (card as { range: { text: () => string } }).range.text();

test('a finger held on a bar buzzes and lifts the entry into its card at once; lifted where it was, it opens the menu', () => {
	const { grid, fire, hold, buzzes, cards } = setup();
	const log: string[] = [];
	const drag = createDayDrag(handlers(log));
	drag.attach(grid(1, 6));
	drag.startMove(event, touchPress(100, 125, true), () => log.push('menu'));
	hold(LONG_PRESS_MS - 1);
	assert.deepEqual([buzzes.length, cards.length], [0, 0], 'nothing before the hold');
	hold(LONG_PRESS_MS);
	assert.deepEqual([buzzes.length, cards.length], [1, 1], 'a buzz and the card, before the finger moves');
	fire('pointerup', touch(102, 126, 900));
	assert.deepEqual(log, ['begin', 'end true null', 'menu'], 'and no day is reported as dropped on');
});

test("a finger holding an entry outlines every week of its bar and its row, also once they are drawn again, until it lifts", () => {
	const { grid, fire, hold, entry } = setup();
	const held = (parts: { classes: Set<string> }[]) => parts.map((part) => part.classes.has('is-held'));
	const drag = createDayDrag(handlers([]));
	drag.attach(grid(2, 6));
	// Two weeks of its bar and its row in the list.
	const parts = entry(3);
	drag.startMove(event, touchPress(100, 125, true), () => {});
	assert.deepEqual(held(parts), [false, false, false], 'not before the hold');
	hold(LONG_PRESS_MS);
	assert.deepEqual(held(parts), [true, true, true]);
	const redrawn = entry(3);
	drag.attach(grid(2, 6));
	assert.deepEqual(held(redrawn), [true, true, true], 'after a render');
	fire('pointerup', touch(102, 126, 900));
	assert.deepEqual(held(redrawn), [false, false, false], 'lifted');

	// A mouse has no hold to show.
	drag.startMove(event, press(100, 125), () => {});
	assert.deepEqual(held(redrawn), [false, false, false]);
	drag.cancel();
});

test('a row of the day list, which a thumb scrolls, takes a longer hold to pick up', () => {
	const { grid, hold, buzzes } = setup();
	const drag = createDayDrag(handlers([]));
	drag.attach(grid(1, 6));
	drag.startMove(event, touchPress(100, 400, false), () => {}, LIST_HOLD_MS);
	hold(LONG_PRESS_MS + 100);
	assert.equal(buzzes.length, 0, 'a thumb resting 0.6 s is not holding');
	hold(LIST_HOLD_MS);
	assert.equal(buzzes.length, 1);
	drag.cancel();
});

test('a held entry flicked away, as a thumb that rested and then scrolls does, is not put down; one slowed onto a day is', () => {
	for (const [lift, expected] of [[96, 'end false null'], [400, 'end true 2026-12-23']] as const) {
		const { grid, fire, hold } = setup();
		const log: string[] = [];
		const drag = createDayDrag(handlers(log));
		drag.attach(grid(3, 6));
		drag.startMove(event, touchPress(100, 125, true), () => log.push('menu'));
		hold(LONG_PRESS_MS);
		// 100 px down in 80 ms, over to December 23.
		for (let i = 1; i <= 5; i++) fire('pointermove', touch(140, 125 + i * 20, 16 * i));
		fire('pointerup', touch(140, 225, lift));
		assert.equal(log.find((line) => line.startsWith('end')), expected, `lifted at ${lift} ms`);
		assert.equal(log.includes('menu'), false);
	}
});

test('a day held and flicked across others to scroll adds nothing', () => {
	const { grid, gridListeners, fire, hold } = setup();
	const log: string[] = [];
	const drag = createDayDrag(handlers(log));
	drag.attach(grid(3, 6));
	gridListeners.get('pointerdown')?.({ ...touch(20, 125, 0), button: 0, pointerId: 1 });
	hold(LONG_PRESS_MS);
	for (let i = 1; i <= 6; i++) fire('pointermove', touch(20, 125 + i * 15, 16 * i));
	fire('pointerup', touch(20, 215, 100));
	assert.deepEqual(log.filter((line) => line.startsWith('select')), []);
});

test('a finger swiping sideways over the weeks before its hold steps a week; up and down, or on a list row, do not', () => {
	const cases: [string, () => PointerEvent | null, number, number, string[]][] = [
		['left on a day', () => null, 60, 128, ['swipe 1']],
		['right on a bar', () => touchPress(100, 125, true), 170, 122, ['swipe -1']],
		['too short', () => null, 170, 125, []],
		['up and down', () => null, 130, 40, []],
		['on a list row', () => touchPress(100, 125, false), 30, 125, []],
	];
	for (const [name, press, x, y, expected] of cases) {
		const { grid, gridListeners, fire } = setup();
		const log: string[] = [];
		const drag = createDayDrag(handlers(log));
		drag.attach(grid(1, 6));
		const pressed = press();
		if (pressed) drag.startMove(event, pressed, () => {});
		else gridListeners.get('pointerdown')?.({ ...touch(130, 125, 0), button: 0, pointerId: 1 });
		const from = pressed ? pressed.clientX : 130;
		fire('pointermove', touch((from + x) / 2, (125 + y) / 2, 16));
		fire('pointermove', touch(x, y, 32));
		fire('pointerup', touch(x, y, 48));
		assert.deepEqual(log, expected, name);
	}
});

const trip = { id: 'trip', title: 'Trip', start: '2026-12-15', end: '2026-12-17' } as CalendarEvent;

/**
 * A finger on the `edge` handle of `entry`'s bar at `x`, `y`: the handle's listener and then the
 * bar's get the same press, as the press bubbles from the handle to the bar.
 */
const touchHandle = (drag: ReturnType<typeof createDayDrag>, entry: CalendarEvent, edge: 'start' | 'end', x: number, y: number, onMenu: () => void) => {
	const evt = touchPress(x, y, true);
	drag.startResize(entry, evt, edge);
	drag.startMove(entry, evt, onMenu);
};

test('a finger on a handle that swipes or scrolls before its hold steps the week or scrolls, and changes no date', () => {
	// g4-code #2: a slow sideways drag from a start handle that rested before lifting moved the entry to another note.
	const cases: [string, 'start' | 'end', [number, number, number][], string[]][] = [
		['flicked right off the end', 'end', [[120, 125, 16], [140, 125, 32], [160, 125, 48]], ['swipe -1']],
		['slid slowly left off the start, then rested', 'start', [[80, 125, 120], [50, 125, 240], [10, 125, 350], [10, 125, 600]], ['swipe 1']],
		['dragged slowly down off the start', 'start', [[100, 140, 150], [100, 170, 300], [100, 190, 450]], []],
	];
	for (const [name, edge, moves, expected] of cases) {
		const { grid, fire, hold, buzzes, cards } = setup();
		const log: string[] = [];
		const drag = createDayDrag(handlers(log));
		drag.attach(grid(3, 6));
		touchHandle(drag, event, edge, 100, 125, () => log.push('menu'));
		for (const [x, y, t] of moves) fire('pointermove', touch(x, y, t));
		const [x, y, t] = moves.at(-1) ?? [100, 125, 0];
		fire('pointerup', touch(x, y, t + 10));
		hold(LONG_PRESS_MS);
		assert.deepEqual(log, expected, name);
		assert.deepEqual([buzzes.length, cards.length], [0, 0], `${name}: nothing is picked up`);
	}
});

test('a finger held on a handle buzzes and shows the days on a card, then drags that end, across a week too', () => {
	for (const [edge, x, y, to, expected] of [
		['start', 82, 175, [180, 125], 'resize 2026-12-10..2026-12-17'],
		['end', 198, 175, [100, 225], 'resize 2026-12-15..2026-12-22'],
	] as const) {
		const { grid, fire, hold, buzzes, cards, entry } = setup();
		const log: string[] = [];
		const drag = createDayDrag(handlers(log, { describe: (start, end) => `${start} – ${end}` }));
		drag.attach(grid(3, 6));
		const parts = entry(2);
		touchHandle(drag, trip, edge, x, y, () => log.push('menu'));
		hold(LONG_PRESS_MS);
		assert.deepEqual([buzzes.length, cards.length], [1, 1], `${edge}: a buzz and the card, before the finger moves`);
		assert.deepEqual(parts.map((part) => part.classes.has('is-held')), [true, true], `${edge}: all of the entry is outlined`);
		// Slowly onto the day, and still there when it lifts.
		for (let i = 1; i <= 4; i++) fire('pointermove', touch(x + ((to[0] - x) * i) / 4, y + ((to[1] - y) * i) / 4, 500 + i * 100));
		fire('pointerup', touch(to[0], to[1], 1200));
		assert.deepEqual(log, ['begin', 'spread', 'end true null', expected], edge);
		assert.deepEqual(parts.map((part) => part.classes.has('is-held')), [false, false], `${edge}: lifted`);
	}
});

test('a finger held on a handle and lifted where it was opens the entry\'s menu; one flicked away after the hold changes nothing', () => {
	for (const [name, moves, lift, expected] of [
		['lifted', [], [84, 176, 900], ['begin', 'end true null', 'menu']],
		['flicked', [[120, 175, 520], [160, 175, 540], [200, 175, 560]], [200, 175, 570], ['begin', 'spread', 'end false null']],
	] as const) {
		const { grid, fire, hold } = setup();
		const log: string[] = [];
		const drag = createDayDrag(handlers(log));
		drag.attach(grid(3, 6));
		touchHandle(drag, trip, 'start', 82, 175, () => log.push('menu'));
		hold(LONG_PRESS_MS);
		for (const [x, y, t] of moves) fire('pointermove', touch(x, y, t));
		const [x, y, t] = lift;
		fire('pointerup', touch(x, y, t));
		assert.deepEqual(log, expected, name);
	}
});

test('a mouse drags a handle at once, without a hold, and its press does not reach the bar', () => {
	const { grid, fire } = setup();
	const log: string[] = [];
	const drag = createDayDrag(handlers(log));
	drag.attach(grid(3, 6));
	const evt = press(82, 175);
	let stopped = false;
	evt.stopPropagation = () => (stopped = true);
	drag.startResize(trip, evt, 'start');
	assert.equal(stopped, true);
	fire('pointermove', { clientX: 20, clientY: 175 });
	fire('pointerup', { clientX: 20, clientY: 175 });
	assert.deepEqual(log, ['begin', 'spread', 'end true null', 'resize 2026-12-13..2026-12-17']);
});

test('a row of the day list held still as long as a bar and lifted opens its menu, without a buzz; a tap or a scroll does not', () => {
	// v4-retest: a 0.6 s hold on a row, lifted, was a tap that opened the note and closed the drawer.
	for (const [ms, moveTo, expected] of [
		[LONG_PRESS_MS - 100, null, []],
		[LONG_PRESS_MS, null, ['menu']],
		[LIST_HOLD_MS - 100, null, ['menu']],
		[LONG_PRESS_MS + 100, 440, []],
	] as const) {
		const { grid, fire, hold, buzzes, cards } = setup();
		const log: string[] = [];
		const drag = createDayDrag(handlers(log));
		drag.attach(grid(1, 6));
		drag.startMove(event, touchPress(100, 400, false), () => log.push('menu'), LIST_HOLD_MS);
		hold(ms);
		if (moveTo !== null) fire('pointermove', touch(100, moveTo, ms + 10));
		fire('pointerup', touch(102, moveTo ?? 401, ms + 20));
		assert.deepEqual(log, expected, `held ${ms} ms${moveTo === null ? '' : ', then scrolled'}`);
		assert.deepEqual([buzzes.length, cards.length], [0, 0], 'nothing is picked up');
		hold(LIST_HOLD_MS);
		assert.equal(buzzes.length, 0, 'the lifted finger is not picked up later');
	}
});

test('a start handle dragged left starts the entry earlier, across a week too, and keeps its end', () => {
	for (const [x, y, expected] of [[100, 175, 'resize 2026-12-14..2026-12-17'], [220, 125, 'resize 2026-12-10..2026-12-17']] as const) {
		const { grid, fire } = setup();
		const log: string[] = [];
		const drag = createDayDrag(handlers(log));
		drag.attach(grid(3, 6));
		// December 15 is the third day of the second row.
		drag.startResize(trip, press(100, 175), 'start');
		fire('pointermove', { clientX: x - 40, clientY: y });
		fire('pointerup', { clientX: x - 40, clientY: y });
		assert.deepEqual(log, ['begin', 'spread', 'end true null', expected], `to ${x - 40}, ${y}`);
	}
});

test('a start handle dragged right starts the entry later, never after its end; back on its own day it changes nothing', () => {
	for (const [x, y, expected] of [[140, 175, 'resize 2026-12-16..2026-12-17'], [260, 225, 'resize 2026-12-17..2026-12-17']] as const) {
		const { grid, fire } = setup();
		const log: string[] = [];
		const drag = createDayDrag(handlers(log));
		drag.attach(grid(3, 6));
		drag.startResize(trip, press(100, 175), 'start');
		fire('pointermove', { clientX: x, clientY: y });
		fire('pointerup', { clientX: x, clientY: y });
		assert.equal(log.at(-1), expected);
	}
	const { grid, fire } = setup();
	const log: string[] = [];
	const drag = createDayDrag(handlers(log));
	drag.attach(grid(3, 6));
	drag.startResize(trip, press(100, 175), 'start');
	fire('pointermove', { clientX: 60, clientY: 175 });
	fire('pointermove', { clientX: 100, clientY: 175 });
	fire('pointerup', { clientX: 100, clientY: 175 });
	assert.deepEqual(log, ['begin', 'spread', 'end false null']);
});

test('Escape cancels a start handle drag, and its release then does nothing', () => {
	const { grid, fire } = setup();
	const log: string[] = [];
	const drag = createDayDrag(handlers(log));
	drag.attach(grid(3, 6));
	drag.startResize(trip, press(100, 175), 'start');
	fire('pointermove', { clientX: 20, clientY: 125 });
	fire('keydown', { key: 'Escape', stopPropagation() {} });
	fire('pointerup', { clientX: 20, clientY: 125 });
	assert.deepEqual(log, ['begin', 'spread', 'end false null']);
});

test('a handle drag shows the days the entry would cover on a card once the pointer leaves the handle', () => {
	const { grid, fire, cards } = setup();
	const drag = createDayDrag(handlers([], { describe: (start, end) => (start === end ? start : `${start} – ${end}`) }));
	drag.attach(grid(3, 6));
	drag.startResize(trip, press(100, 175), 'start');
	fire('pointermove', { clientX: 102, clientY: 175 });
	assert.equal(cards.length, 0, 'not for a press that stays on the handle');
	fire('pointermove', { clientX: 20, clientY: 175 });
	assert.equal(cards.length, 1);
	assert.equal(rangeText(cards[0]), '[2026-12-13 –] [2026-12-17]');
	drag.cancel();
});

test('the card keeps each date whole, so a narrow one breaks the range only after the dash between its dates', () => {
	// g4-users #6: "12월 19일 (토) – 12" / "월 20일 (일)".
	const korean = (day: string) => `${Number(day.slice(5, 7))}월 ${Number(day.slice(8))}일 (토)`;
	const asFormatRange = (start: string, end: string) => (start === end ? korean(start) : `${korean(start)} – ${korean(end)}`);
	for (const [describe, to, expected] of [
		[asFormatRange, 220, '[12월 15일 (토) –] [12월 18일 (토)]'],
		// Dragged back before the start: the one day.
		[asFormatRange, 60, '[12월 15일 (토)]'],
		// A range written some other way is shown as it is.
		[(start: string, end: string) => `${start}..${end}`, 220, '2026-12-15..2026-12-18'],
	] as const) {
		const { grid, fire, cards } = setup();
		const drag = createDayDrag(handlers([], { describe }));
		drag.attach(grid(3, 6));
		drag.startResize({ ...trip, end: '2026-12-15' }, press(100, 175), 'end');
		fire('pointermove', { clientX: to, clientY: 175 });
		fire('pointermove', { clientX: to + 2, clientY: 175 });
		assert.equal(rangeText(cards[0]), expected);
		drag.cancel();
	}
});

test('a press while an earlier drag never got its release (a mouse let go outside the window) ends that drag first, card and all', () => {
	const { grid, fire, cards } = setup();
	const removed: unknown[] = [];
	const log: string[] = [];
	const drag = createDayDrag(handlers(log));
	drag.attach(grid(3, 6));
	drag.startResize(trip, press(100, 175), 'start');
	fire('pointermove', { clientX: 20, clientY: 175 });
	const [first] = cards as { remove: () => void }[];
	assert.ok(first);
	first.remove = () => removed.push(first);
	drag.startResize(trip, press(100, 175), 'end');
	assert.deepEqual(removed, [first]);
	assert.deepEqual(log, ['begin', 'spread', 'end false null', 'begin']);
	drag.cancel();
});

test('a finger held on a handle that rolls a few pixels across the day edge before lifting opens the menu, and changes no date', () => {
	// j1-review #1: trip runs Dec 15-17 in the second row (y 150-200). Its start handle is at the left
	// end of Dec 15 (x 80); its end handle at the right end of Dec 17 (x 200). Each finger lands just
	// inside its day, holds, and rolls into the next day by less than the 10 px slop.
	for (const [edge, x, rolls] of [
		['start', 82, [80.5, 79]],
		['end', 199, [201]],
	] as const) {
		const { grid, fire, hold } = setup();
		const log: string[] = [];
		const drag = createDayDrag(handlers(log));
		drag.attach(grid(3, 6));
		touchHandle(drag, trip, edge, x, 175, () => log.push('menu'));
		hold(LONG_PRESS_MS);
		rolls.forEach((to, i) => fire('pointermove', touch(to, 175, 700 + i * 100)));
		fire('pointerup', touch(rolls.at(-1) ?? x, 175, 900));
		// No `spread`: a phone's one or two weeks do not open more rows for the roll either.
		assert.deepEqual(log, ['begin', 'end true null', 'menu'], edge);
	}
});

test('a mouse pressed on a handle by the day edge that slips across it by less than a drag is a click, not a new day', () => {
	const { grid, fire } = setup();
	const log: string[] = [];
	const drag = createDayDrag(handlers(log));
	drag.attach(grid(3, 6));
	drag.startResize(trip, press(81, 175), 'start');
	fire('pointermove', { clientX: 79, clientY: 175 });
	fire('pointerup', { clientX: 79, clientY: 175 });
	assert.deepEqual(log, ['begin', 'end false null']);
});

test('the same roll on the middle of a bar opens the menu too, since a move counts only once it has moved', () => {
	const { grid, fire, hold } = setup();
	const log: string[] = [];
	const drag = createDayDrag(handlers(log));
	drag.attach(grid(3, 6));
	drag.startMove(trip, touchPress(82, 175, true), () => log.push('menu'));
	hold(LONG_PRESS_MS);
	fire('pointermove', touch(79, 175, 800));
	fire('pointerup', touch(79, 175, 900));
	assert.deepEqual(log, ['begin', 'end true null', 'menu']);
});

test('a handle press cancelled by the page (pointercancel) or by the view closing leaves no timer, listener or drag behind', () => {
	for (const how of ['pointercancel', 'close'] as const) {
		const { grid, fire, hold, winListeners, timeouts, buzzes, cards } = setup();
		const log: string[] = [];
		const drag = createDayDrag(handlers(log));
		drag.attach(grid(3, 6));
		touchHandle(drag, trip, 'end', 199, 175, () => log.push('menu'));
		if (how === 'pointercancel') fire('pointercancel', touch(199, 175, 100));
		else drag.cancel();
		hold(LONG_PRESS_MS);
		const left = [...winListeners.entries()].filter(([, set]) => set.size > 0).map(([type]) => type);
		assert.deepEqual({ log, buzzes: buzzes.length, cards: cards.length, timers: timeouts.size, left }, { log: [], buzzes: 0, cards: 0, timers: 0, left: [] }, how);
	}
});

test('a second finger on another bar during a handle hold cancels the first: one gesture never both resizes and moves', () => {
	const { grid, fire, hold } = setup();
	const log: string[] = [];
	const drag = createDayDrag(handlers(log));
	drag.attach(grid(3, 6));
	touchHandle(drag, trip, 'end', 199, 175, () => log.push('menu'));
	const second = touchPress(30, 125, true);
	(second as unknown as { pointerId: number }).pointerId = 2;
	drag.startMove(event, second, () => log.push('menu2'));
	hold(LONG_PRESS_MS);
	fire('pointermove', { ...touch(100, 125, 700), pointerId: 2 });
	fire('pointermove', { ...touch(110, 125, 800), pointerId: 2 });
	fire('pointerup', { ...touch(110, 125, 900), pointerId: 2 });
	assert.deepEqual(log, ['begin', 'spread', 'end true 2026-12-08', 'move to 2026-12-10']);
});

test('a pen on a handle waits for the hold too, as a pen on a bar does', () => {
	const { grid, fire } = setup();
	const log: string[] = [];
	const drag = createDayDrag(handlers(log));
	drag.attach(grid(3, 6));
	const evt = touchPress(82, 175, true);
	(evt as unknown as { pointerType: string }).pointerType = 'pen';
	drag.startResize(trip, evt, 'start');
	drag.startMove(trip, evt, () => log.push('menu'));
	fire('pointermove', { ...touch(60, 175, 50), pointerType: 'pen' });
	fire('pointerup', { ...touch(20, 175, 900), pointerType: 'pen' });
	assert.ok(!log.some((l) => l.startsWith('resize')), log.join(', '));
});

test('a view moved to another window without being drawn again drags there, and a drag left in the old one ends', () => {
	const old = setup();
	const log: string[] = [];
	const drag = createDayDrag(handlers(log));
	const weeks = old.grid(1, 6);
	drag.attach(weeks);
	drag.startMove(event, press(100, 120));
	const now = setup();
	now.grid(1, 6);
	Object.assign(weeks, { ownerDocument: now.doc, contains: () => true });

	drag.startMove(event, press(100, 120));
	assert.deepEqual(log, ['begin', 'end false null', 'begin'], 'the first ended before the next began');
	assert.equal([...old.winListeners.values()].reduce((sum, set) => sum + set.size, 0), 0, 'nothing listens in the old window');
	now.fire('pointermove', { clientX: 180, clientY: 120 });
	now.fire('pointerup', { clientX: 180, clientY: 120 });
	assert.deepEqual(log.slice(3), ['spread', 'end true 2026-12-10', 'move to 2026-12-10']);
	assert.equal(drag.active(), false);

	drag.startResize(event, press(100, 120), 'end');
	now.fire('pointermove', { clientX: 180, clientY: 120 });
	now.fire('pointerup', { clientX: 180, clientY: 120 });
	assert.ok(log.includes('resize 2026-12-08..2026-12-10'));
	old.gridListeners.get('pointerdown')?.(press(20, 120));
	now.fire('pointermove', { clientX: 180, clientY: 120 });
	now.fire('pointerup', { clientX: 180, clientY: 120 });
	assert.ok(log.includes('select 2026-12-06..2026-12-10'));
});
