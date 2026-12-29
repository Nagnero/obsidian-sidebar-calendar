import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatLongDay, formatMonthTitle, formatRange, formatUntil } from '../src/date/formatDay';

test('a date in another year than today shows its year, so last year\'s overdue to-dos never read as coming up', () => {
	const today = '2026-12-14';
	assert.equal(formatRange('2026-12-04', '2026-12-04', 'en', today), 'Fri, Dec 4');
	assert.equal(formatRange('2025-12-19', '2025-12-19', 'en', today), 'Fri, Dec 19, 2025');
	assert.equal(formatRange('2026-12-30', '2027-01-02', 'en', today), 'Wed, Dec 30 – Sat, Jan 2, 2027');
	assert.equal(formatRange('2025-12-19', '2025-12-19', 'ko', today), '2025년 12월 19일 (금)');
	assert.equal(formatRange('2026-12-04', '2026-12-04', 'ko', today), '12월 4일 (금)');
	assert.equal(formatLongDay('2027-01-05', 'en', today), 'Tuesday, January 5, 2027');
	assert.equal(formatLongDay('2026-12-05', 'en', today), 'Saturday, December 5');
});

test('a date in another year than the one it replaces shows its year, even in today\'s, so a year typed wrong is seen before it is written', () => {
	const today = '2026-12-14';
	assert.equal(formatRange('2026-05-01', '2026-05-03', 'en', today, { start: '2027-05-01', end: '2027-05-03' }), 'Fri, May 1, 2026 – Sun, May 3, 2026');
	assert.equal(formatRange('2026-05-01', '2026-05-01', 'ko', today, { start: '2027-01-02', end: '2027-01-02' }), '2026년 5월 1일 (금)');
	assert.equal(formatRange('2026-12-29', '2027-01-01', 'en', today, { start: '2026-12-30', end: '2027-01-02' }), 'Tue, Dec 29 – Fri, Jan 1, 2027');
	assert.equal(formatRange('2026-05-01', '2026-05-01', 'en', today, { start: '2026-12-20', end: '2026-12-20' }), 'Fri, May 1');
	assert.equal(formatRange('2052-02-05', '2052-02-05', 'ko', today, { start: '2026-12-20', end: '2026-12-20' }), '2052년 2월 5일 (월)');
});

test('an end in another year than its start shows its year, so a range never reads as shorter than it is', () => {
	// g6-final re-check 4 P1: "2025년 12월 20일 (토) – 12월 20일 (일)" is 366 days, and read as a day.
	const today = '2026-12-14';
	assert.equal(formatRange('2025-12-20', '2026-12-20', 'ko', today), '2025년 12월 20일 (토) – 2026년 12월 20일 (일)');
	assert.equal(formatRange('2022-01-01', '2026-12-20', 'en', today, { start: '2026-12-20', end: '2026-12-20' }), 'Sat, Jan 1, 2022 – Sun, Dec 20, 2026');
	assert.equal(formatRange('2026-12-18', '2026-12-20', 'en', today, { start: '2025-12-20', end: '2026-12-20' }), 'Fri, Dec 18, 2026 – Sun, Dec 20');
});

test('the month title is in the given language, in that language\'s order', () => {
	assert.deepEqual(formatMonthTitle(2026, 12, 'ko'), { month: '12월', year: '2026년', yearFirst: true });
	assert.deepEqual(formatMonthTitle(2026, 12, 'en'), { month: 'Dec', year: '2026', yearFirst: false });
	assert.equal(formatMonthTitle(2026, 12, 'en-GB').month, 'Dec');
});

test('a to-do\'s end is shown as "until", with the year when it is not today\'s or the start\'s', () => {
	const say = (e: { month: number; day: number; year: number; showYear: boolean; text: string }) => `${e.showYear ? `${e.year}/` : ''}${e.month}/${e.day} ${e.text}`;
	assert.equal(formatUntil('2026-12-26', '2026-12-23', 'en', '2026-12-24', say), '12/26 Sat, Dec 26');
	assert.equal(formatUntil('2027-01-02', '2026-12-23', 'en', '2026-12-24', say), '2027/1/2 Sat, Jan 2, 2027');
	assert.equal(formatUntil('2026-12-26', '2026-12-23', 'ko', '2026-12-24', say), '12/26 12월 26일 (토)');
});
