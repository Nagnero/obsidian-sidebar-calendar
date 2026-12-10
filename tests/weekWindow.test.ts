import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	dayForKey,
	DRAG_ROWS,
	drawnRows,
	monthWindow,
	resizeWindow,
	restartWeeks,
	revealDay,
	shiftMonth,
	slideWindow,
	startOfWeek,
	fitPane,
	fitRows,
	LIST_FOLD_ROOM,
	LIST_SCROLL_ROOM,
	windowMonth,
	windowOf,
	windowShowing,
	windowWeeks,
} from '../src/date/weekWindow';

test('a month window holds the rows with days of that month', () => {
	assert.deepEqual(monthWindow(2026, 10, 0), { top: '2026-09-27', rows: 5 });
	assert.deepEqual(monthWindow(2026, 10, 1), { top: '2026-09-28', rows: 5 });
	assert.deepEqual(monthWindow(2026, 2, 0), { top: '2026-02-01', rows: 4 });
	assert.deepEqual(monthWindow(2026, 8, 0), { top: '2026-07-26', rows: 6 });
	assert.deepEqual(monthWindow(2026, 12, 0), { top: '2026-11-29', rows: 5 });
});

test('the top row names the month, so scrolling into the next month keeps the name until its first row is on top', () => {
	const october = monthWindow(2026, 10, 0);
	const down = (weeks: number) => ({ ...october, top: windowWeeks({ top: october.top, rows: weeks + 1 })[weeks]?.[0] ?? '' });
	assert.deepEqual(windowMonth(october), { year: 2026, month: 10 });
	assert.deepEqual(windowMonth(down(1)), { year: 2026, month: 10 });
	assert.deepEqual(windowMonth(down(4)), { year: 2026, month: 10 });
	assert.deepEqual(windowMonth(down(5)), { year: 2026, month: 11 });
	assert.deepEqual(windowWeeks(down(1)).map((week) => week[0]), ['2026-10-04', '2026-10-11', '2026-10-18', '2026-10-25', '2026-11-01']);
});

test('startOfWeek follows the week start', () => {
	assert.equal(startOfWeek('2026-10-30', 0), '2026-10-25');
	assert.equal(startOfWeek('2026-10-30', 1), '2026-10-26');
	assert.equal(startOfWeek('2026-10-25', 0), '2026-10-25');
});

test('the first row always holds the 1st and the last row the last day, in every month', () => {
	for (let month = 1; month <= 12; month++) {
		for (const weekStart of [0, 1] as const) {
			const days = windowWeeks(monthWindow(2026, month, weekStart)).flat();
			const first = `2026-${String(month).padStart(2, '0')}-01`;
			assert.ok(days.slice(0, 7).includes(first), `${first} ${weekStart}`);
			assert.ok(days.every((day, i) => i === 0 || day > (days[i - 1] ?? '')), 'consecutive days');
		}
	}
	assert.ok(windowWeeks(monthWindow(2028, 2, 0)).flat().includes('2028-02-29'));
	assert.equal(windowWeeks(monthWindow(2026, 12, 0)).at(-1)?.[6], '2027-01-02');
});

const firstDays = (window: { top: string; rows: number }) => windowWeeks(window).map((week) => week[0]);

test('a set number of weeks starts at the week of the day, whatever its month', () => {
	assert.deepEqual(windowOf('2026-12-04', 2, false, 0), { top: '2026-11-29', rows: 2 });
	assert.deepEqual(windowOf('2026-12-04', 4, false, 1), { top: '2026-11-30', rows: 4 });
	assert.deepEqual(windowOf('2026-12-31', 6, false, 0), { top: '2026-12-27', rows: 6 });
	// The one-week view only applies to the whole month, so `compact` changes nothing here.
	assert.deepEqual(windowOf('2026-12-04', 3, true, 0), { top: '2026-11-29', rows: 3 });
});

test("the whole month is its own rows, with the day's week on top in the one-week view", () => {
	assert.deepEqual(windowOf('2026-12-16', null, false, 0), monthWindow(2026, 12, 0));
	assert.deepEqual(windowOf('2026-12-16', null, true, 0), { top: '2026-12-13', rows: 5 });
});

test('with a set number of weeks the arrows and the wheel step one week and the header follows the top row', () => {
	let window = windowOf('2026-12-04', 2, false, 0);
	assert.deepEqual(firstDays(window), ['2026-11-29', '2026-12-06']);
	assert.deepEqual(windowMonth(window), { year: 2026, month: 12 });
	window = slideWindow(window, 1);
	assert.deepEqual(firstDays(window), ['2026-12-06', '2026-12-13']);
	window = slideWindow(slideWindow(slideWindow(window, 1), 1), 1);
	// The row of Dec 27 to Jan 2 is January's first.
	assert.deepEqual(firstDays(window), ['2026-12-27', '2027-01-03']);
	assert.deepEqual(windowMonth(window), { year: 2027, month: 1 });
	window = slideWindow(window, -1);
	assert.deepEqual(windowMonth(window), { year: 2026, month: 12 });
	assert.equal(window.rows, 2);
	// Today goes back to today's week, still two weeks.
	assert.deepEqual(windowOf('2026-12-04', window.rows, false, 0), { top: '2026-11-29', rows: 2 });
});

test("in the whole month the arrows show the next or previous month's own rows", () => {
	const december = monthWindow(2026, 12, 0);
	assert.deepEqual(shiftMonth(december, 1, 0), monthWindow(2027, 1, 0));
	assert.deepEqual(shiftMonth(december, -1, 0), monthWindow(2026, 11, 0));
	assert.deepEqual(shiftMonth(monthWindow(2027, 1, 0), -1, 0), december);
	// Named after the top row: a window slid into January steps to February.
	assert.deepEqual(shiftMonth(slideWindow(december, 4), 1, 0), monthWindow(2027, 2, 0));
});

test('changing the weeks shown keeps the place: the selected week, then the top row, then its month', () => {
	const december = monthWindow(2026, 12, 0);
	const two = resizeWindow(december, '2026-12-16', null, 2, 0);
	assert.deepEqual(two, { top: '2026-12-13', rows: 2 });
	const four = resizeWindow(two, '2026-12-16', 2, 4, 0);
	assert.deepEqual(four, { top: '2026-12-13', rows: 4 });
	assert.deepEqual(resizeWindow(four, '2026-12-16', 4, null, 0), december);
	assert.deepEqual(resizeWindow({ top: '2026-12-27', rows: 3 }, '2026-12-16', 3, null, 0), monthWindow(2027, 1, 0));
});

test('a drag shows at least three rows, so only views of fewer weeks open more', () => {
	assert.equal(DRAG_ROWS, 3);
	const month = monthWindow(2026, 12, 0);
	assert.equal(drawnRows(month, false, false), 5);
	assert.equal(drawnRows(month, false, true), 5);
	assert.equal(drawnRows(month, true, false), 1);
	assert.equal(drawnRows(month, true, true), 3);
	assert.equal(drawnRows({ top: '2026-11-29', rows: 1 }, false, true), 3);
	assert.equal(drawnRows({ top: '2026-11-29', rows: 2 }, false, false), 2);
	assert.equal(drawnRows({ top: '2026-11-29', rows: 2 }, false, true), 3);
	assert.equal(drawnRows({ top: '2026-11-29', rows: 3 }, false, true), 3);
	assert.equal(drawnRows({ top: '2026-11-29', rows: 4 }, false, true), 4);
});

test('a drop outside the rows left after a drag brings its week to the top; one inside them moves nothing', () => {
	const two = { top: '2026-11-29', rows: 2 };
	assert.deepEqual(revealDay(two, 2, '2026-12-08', 0), two);
	assert.deepEqual(revealDay(two, 2, '2026-12-16', 0), { top: '2026-12-13', rows: 2 });
	assert.deepEqual(revealDay(two, 2, '2026-11-25', 0), { top: '2026-11-22', rows: 2 });
	// The one-week view shows one row of a month's window.
	const compact = { top: '2026-11-29', rows: 5 };
	assert.deepEqual(revealDay(compact, 1, '2026-12-03', 0), compact);
	assert.deepEqual(revealDay(compact, 1, '2026-12-10', 0), { top: '2026-12-06', rows: 5 });
});

test('the whole month folds to one week only when the pane cannot show it and the start of the list', () => {
	// Sizes from the real app: 104 px rows (56 px and three 16 px lanes), 68 px of header and
	// weekday names. A 1280×900 or 1440×900 window gives the sidebar an 860 px pane, a 1366×816
	// one 776 px, a maximized 1366×768 one about 680 px. A desktop keeps the lanes set unless the
	// whole month would fold.
	const fit = (pane: number, rows: number, wholeMonth = true, above = 0) => fitPane({ pane, header: 68, above, fixed: 56, lane: 16 }, rows, wholeMonth, 3, false);
	assert.deepEqual(fit(860, 6), { lanes: 3, compact: false, pinned: false }, 'a six-row month on a 900 px window stays whole');
	assert.deepEqual(fit(860, 6, false), fit(860, 6), 'as six weeks set in the settings show');
	assert.deepEqual(fit(776, 5), { lanes: 3, compact: false, pinned: false }, 'a five-row month on a 816 px window too');
	assert.deepEqual(fit(680, 5), { lanes: 3, compact: false, pinned: false }, 'and on a maximized 1366×768 window');
	// v4-retest: six-row months folded to one week on these laptop windows.
	assert.deepEqual(fit(776, 6), { lanes: 2, compact: false, pinned: false }, 'a six-row month on a 816 px window gives up a lane rather than fold');
	assert.deepEqual(fit(680, 6), { lanes: 1, compact: false, pinned: false }, 'and two on a maximized 1366×768 window');
	assert.deepEqual(fit(776, 6, false), { lanes: 3, compact: false, pinned: false }, 'six weeks set keep their lanes; the pane scrolls');
	assert.deepEqual(fit(960, 6), { lanes: 3, compact: false, pinned: true }, 'with room, the list scrolls on its own');
	assert.deepEqual(fit(960, 6, true, 100), { lanes: 3, compact: false, pinned: false }, 'unless a warning above takes that room');
	assert.equal(fit(500, 5)?.compact, true, 'a short pane folds');
	assert.equal(fit(500, 5, false)?.compact, false, 'a number of weeks never folds');
	assert.equal(fit(68 + 5 * 72 + LIST_FOLD_ROOM - 1, 5)?.compact, true, 'not even one lane a row leaves the list its room');
	assert.deepEqual(fit(68 + 5 * 72 + LIST_FOLD_ROOM, 5), { lanes: 1, compact: false, pinned: false });
	// Folded to one row, the decision still counts all the month's rows, so it does not flip back;
	// the one row gets its lanes back and leaves the list room to scroll on its own.
	assert.deepEqual(fit(500, 5), { lanes: 3, compact: true, pinned: true });

	// A hidden pane, or rows not laid out yet, says nothing.
	assert.equal(fitPane({ pane: 0, header: 68, above: 0, fixed: 56, lane: 16 }, 5, true, 3, false), null);
	assert.equal(fitPane({ pane: 860, header: 0, above: 0, fixed: 0, lane: 0 }, 5, true, 3, false), null);
});

test('a one-week view with no room for the list under it scrolls the pane, rather than squeeze the list', () => {
	// A desktop pane 300 px tall: the one row leaves the list 128 px.
	assert.deepEqual(fitPane({ pane: 300, header: 68, above: 0, fixed: 56, lane: 16 }, 5, true, 3, false), { lanes: 3, compact: true, pinned: false });
});

test('on a phone or tablet the rows give up bar lanes before the list leaves the screen or the month folds', () => {
	// Sizes from the real app in phone emulation: 110 px rows (56 px and three 18 px lanes), 77 px
	// of header and weekday names; the drawer's pane is 714 px tall upright, 211 px on its side, and
	// a tablet's 775 px.
	const phone = (pane: number, rows: number, wholeMonth = true, maxLanes = 3) => fitPane({ pane, header: 77, above: 0, fixed: 56, lane: 18 }, rows, wholeMonth, maxLanes, true);
	assert.deepEqual(phone(714, 5), { lanes: 1, compact: false, pinned: true }, 'a five-row month stays whole, one bar to a day, the list scrolling under it');
	assert.deepEqual(phone(714, 2, false), { lanes: 3, compact: false, pinned: true }, 'two weeks keep all their lanes');
	assert.deepEqual(phone(714, 6, false), { lanes: 1, compact: false, pinned: false }, 'six weeks show the start of the list, and the pane scrolls');
	assert.deepEqual(phone(775, 5), { lanes: 2, compact: false, pinned: true }, 'a tablet keeps the month with two lanes');
	assert.deepEqual(phone(211, 5), { lanes: 1, compact: true, pinned: false }, 'on its side the month folds, and the pane scrolls down to the list');
	assert.deepEqual(phone(211, 2, false), { lanes: 1, compact: false, pinned: false });
	assert.deepEqual(phone(714, 5, true, 1), { lanes: 1, compact: false, pinned: true }, 'never more lanes than set');
	assert.ok(714 - 77 - 5 * (56 + 18) >= LIST_SCROLL_ROOM);
	assert.ok(714 - 77 - 5 * (56 + 2 * 18) < LIST_SCROLL_ROOM);
});

test('the keys move the focus a day, a week, to the week\'s ends, or a month', () => {
	const from = '2026-12-04';
	const keys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'];
	assert.deepEqual(keys.map((key) => dayForKey(key, from, 0)), [
		'2026-12-03', '2026-12-05', '2026-11-27', '2026-12-11', '2026-11-29', '2026-12-05', '2026-11-04', '2027-01-04',
	]);
	assert.equal(dayForKey('Home', from, 1), '2026-11-30', 'weeks starting on Monday');
	assert.equal(dayForKey('End', from, 1), '2026-12-06');
	assert.equal(dayForKey('PageDown', '2027-01-31', 0), '2027-02-28');
	for (const key of ['Enter', ' ', 'a', 'Tab']) assert.equal(dayForKey(key, from, 0), null, key);
});

test('a month\'s rows follow the focus into another month, and stay for a day of the next month already shown', () => {
	const december = monthWindow(2026, 12, 0);
	assert.equal(windowShowing(december, december.rows, '2027-01-02', false, 0), december, 'January 2 is in December\'s last row');
	assert.deepEqual(windowShowing(december, december.rows, '2027-01-03', false, 0), monthWindow(2027, 1, 0));
	assert.deepEqual(windowShowing(december, december.rows, '2026-11-28', false, 0), monthWindow(2026, 11, 0));
});

test('weeks shown a few at a time slide only as far as the focus goes', () => {
	const two = { top: '2026-11-29', rows: 2 };
	assert.equal(windowShowing(two, 2, '2026-12-12', true, 0), two);
	assert.deepEqual(windowShowing(two, 2, '2026-12-13', true, 0), { top: '2026-12-06', rows: 2 }, 'down a row: the day lands in the last row');
	assert.deepEqual(windowShowing(two, 2, '2026-11-28', true, 0), { top: '2026-11-22', rows: 2 }, 'up a row: the day lands in the first row');
	assert.deepEqual(windowShowing(two, 2, '2027-01-04', true, 0), { top: '2026-12-27', rows: 2 }, 'a month on');
	const compact = { ...monthWindow(2026, 12, 0), top: '2026-11-29' };
	assert.deepEqual(windowShowing(compact, 1, '2026-12-07', true, 0), { ...compact, top: '2026-12-06' }, 'the one-week view shows the day\'s week');
});

test('a changed week start keeps the month whole and the shown week in view', () => {
	const december = restartWeeks(monthWindow(2026, 12, 0), true, 1);
	assert.deepEqual(windowMonth(december), { year: 2026, month: 12 });
	assert.ok(windowWeeks(december).flat().includes('2026-12-31'));
	const oneWeek = restartWeeks(windowOf('2026-12-04', 1, false, 0), false, 1);
	assert.ok(windowWeeks(oneWeek).flat().includes('2026-12-04'));
	const same = monthWindow(2026, 12, 1);
	assert.equal(restartWeeks(same, true, 1), same);
});

test('sliding the whole month a week at a time never folds a window whose rows fit, while a step into a longer month still does', () => {
	// v5-review: Dec 27-Jan 30 (5 rows, which fit) folded because its top row names January, a
	// six-row month. Desktop sizes k1 measured: header 68 px, rows of 68 px and 3 lanes of 12. A
	// 600 px pane fits five rows with one lane each, never six.
	const fit = (rows: number, pane = 600) => fitPane({ pane, header: 68, above: 0, fixed: 68, lane: 12 }, rows, true, 3, false);
	let window = monthWindow(2026, 12, 0);
	assert.equal(window.rows, 5);
	for (let i = 0; i < 4; i++) {
		window = slideWindow(window, 1);
		assert.deepEqual(fit(fitRows(window, false, 0)), { lanes: 1, compact: false, pinned: false }, `the ${window.rows} rows from ${window.top} fit`);
		assert.equal(fit(fitRows(window, false, 0), 760)?.lanes, 3, 'and on a taller pane keep their lanes');
	}
	assert.equal(windowMonth(window).month, 1, 'the top row now names January');
	const january = shiftMonth(monthWindow(2026, 12, 0), 1, 0);
	assert.equal(fit(fitRows(january, false, 0))?.compact, true, 'stepping into January, six rows, folds');
	// Folded, the one row decides by its month's rows: January's keep it folded, December's unfold it,
	// into December's own rows, which then decide the same way.
	assert.equal(fitRows({ ...january, top: '2027-01-03' }, true, 0), 6);
	const december = { top: '2026-12-13', rows: 6 };
	assert.equal(fitRows(december, true, 0), 5);
	assert.equal(fit(fitRows(december, true, 0))?.compact, false);
	assert.equal(fitRows(monthWindow(2026, 12, 0), false, 0), 5);
});
