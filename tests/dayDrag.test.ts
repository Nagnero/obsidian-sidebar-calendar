import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDayDrag, DayDragHandlers } from '../src/ui/dayDrag';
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
	const el = (extra: object = {}): Record<string, unknown> => ({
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
		find: () => ({ setText: noop }),
		createDiv: () => el(),
		...extra,
	});
	const winListeners = new Map<string, Set<Listener>>();
	const intervals = new Map<number, () => void>();
	let nextId = 1;
	const win = {
		innerWidth: 1000,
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
		setTimeout: () => nextId++,
		clearTimeout: noop,
	};
	let cells: Record<string, unknown>[][] = [];
	const doc = {
		defaultView: win,
		body: el(),
		addEventListener: noop,
		removeEventListener: noop,
		querySelectorAll: () => [],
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
		return el({
			ownerDocument: doc,
			contains: (cell: unknown) => all.includes(cell as Record<string, unknown>),
			querySelectorAll: () => all,
			getBoundingClientRect: () => ({ left: 0, right: 280, top: 100, bottom: 100 + rows * ROW }),
			addEventListener: (type: string, fn: Listener) => gridListeners.set(type, fn),
		}) as unknown as HTMLElement;
	};
	const globals = globalThis as Record<string, unknown>;
	globals.activeDocument = doc;
	globals.activeWindow = win;
	globals.HTMLElement ??= class {};
	globals.CSS ??= { escape: (s: string) => s };
	const fire = (type: string, evt: object) =>
		[...(winListeners.get(type) ?? [])].forEach((fn) => fn({ type, pointerId: 1, pointerType: 'mouse', button: 0, ...evt }));
	const tick = () => [...intervals.values()].forEach((fn) => fn());
	return { grid, gridListeners, fire, tick, intervals, offGrid, classes };
}

function handlers(log: string[], extra: Partial<DayDragHandlers> = {}): DayDragHandlers {
	return {
		onSelect: (start, end) => log.push(`select ${start}..${end}`),
		onResize: (_, end) => log.push(`resize ${end}`),
		onMove: (_, start) => log.push(`move to ${start}`),
		describe: () => '',
		onEdge: (direction) => log.push(`edge ${direction}`),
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
		else drag.startResize(event, press(100, 125));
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
