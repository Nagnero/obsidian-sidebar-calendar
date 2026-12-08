import assert from 'node:assert/strict';
import { test } from 'node:test';
import { diffDays } from '../src/date/dayKey';
import { editDates, FIRST_DAY, inBounds, LAST_DAY, outOfBounds, rangeDays } from '../src/ui/durationDates';

const ONE_DAY = { start: '2026-12-20', end: '2026-12-20' };

test('a new start keeps the end, so the days follow: an entry on the 20th set to start on the 19th covers both', () => {
	const dates = editDates(ONE_DAY, { start: '2026-12-19' });
	assert.deepEqual(dates, { start: '2026-12-19', end: '2026-12-20' });
	assert.equal(rangeDays(dates), 2);
	assert.equal(rangeDays(editDates({ start: '2026-12-15', end: '2026-12-17' }, { start: '2026-12-16' })), 2, 'a later start shortens it');
});

test('the days and the chips count from the start shown, and move the end', () => {
	const moved = editDates(ONE_DAY, { start: '2026-12-18' });
	assert.deepEqual(editDates(moved, { days: 7 }), { start: '2026-12-18', end: '2026-12-24' });
	assert.deepEqual(editDates(moved, { days: 1 }), { start: '2026-12-18', end: '2026-12-18' });
	assert.deepEqual(editDates({ start: '2026-12-30', end: '2026-12-30' }, { days: 4 }), { start: '2026-12-30', end: '2027-01-02' }, 'into the next year');
});

test('a new end keeps the start', () => {
	assert.deepEqual(editDates(ONE_DAY, { end: '2026-12-22' }), { start: '2026-12-20', end: '2026-12-22' });
});

test('a start after the end, a missing date, or days that are not a whole number from 1 are no range until fixed', () => {
	const late = editDates(ONE_DAY, { start: '2026-12-22' });
	assert.equal(rangeDays(late), null, 'start after the end');
	assert.deepEqual(editDates(late, { days: 2 }), { start: '2026-12-22', end: '2026-12-23' }, 'the days set it right again');
	assert.equal(rangeDays(editDates(ONE_DAY, { start: null })), null);
	assert.equal(rangeDays(editDates(ONE_DAY, { end: '2026-12-19' })), null, 'end before the start');
	for (const days of [0, -1, 1.5, Number.NaN, null]) assert.equal(editDates(ONE_DAY, { days }).end, null, String(days));
	assert.equal(editDates({ start: null, end: '2026-12-20' }, { days: 2 }).end, null, 'no start to count from');
});

test('a date before 1900 or after 2999 is no range, however it was typed: "19" in the year part is the year 0019', () => {
	// j2-users #1: the start became 0019-12-20, and Apply moved the entry into a note for the year 19.
	for (const start of ['0019-12-20', '0001-12-20', '0192-12-20', '1899-12-31']) {
		const dates = editDates(ONE_DAY, { start });
		assert.equal(rangeDays(dates), null, start);
		assert.equal(outOfBounds(dates), true, start);
	}
	assert.equal(rangeDays(editDates(ONE_DAY, { end: '3000-01-01' })), null, 'an end after 2999');
	assert.equal(rangeDays({ start: FIRST_DAY, end: LAST_DAY }), diffDays(FIRST_DAY, LAST_DAY) + 1, 'both bounds are taken');
	assert.equal(outOfBounds(ONE_DAY), false);
	assert.equal(outOfBounds({ start: null, end: null }), false, 'a missing date is not out of bounds; the dialog asks for one');
});

test('a number of days that ends past 2999, or past any date at all, is no range', () => {
	for (const days of [diffDays('2026-12-20', LAST_DAY) + 2, 400_000, 1e9]) {
		const dates = editDates(ONE_DAY, { days });
		assert.equal(rangeDays(dates), null, String(days));
		assert.equal(outOfBounds(dates), true, String(days));
	}
	assert.equal(rangeDays(editDates(ONE_DAY, { days: diffDays('2026-12-20', LAST_DAY) + 1 })), diffDays('2026-12-20', LAST_DAY) + 1, 'up to the last day');
});

test('inBounds takes real dates from 1900 to 2999 only', () => {
	for (const day of ['1900-01-01', '2026-12-20', '2999-12-31']) assert.equal(inBounds(day), true, day);
	for (const day of ['1899-12-31', '3000-01-01', '0019-12-20', '29350-01-01', 'NaN-NaN-NaN', '2026-02-30', null]) assert.equal(inBounds(day), false, String(day));
});
