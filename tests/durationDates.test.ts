import assert from 'node:assert/strict';
import { test } from 'node:test';
import { editDates, rangeDays } from '../src/ui/durationDates';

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
