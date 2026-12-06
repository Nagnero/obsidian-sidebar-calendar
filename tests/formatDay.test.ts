import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatLongDay, formatRange } from '../src/date/formatDay';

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
