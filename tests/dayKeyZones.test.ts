import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addDays, dayOfWeek, diffDays, makeDayKey, parseDayKey, todayKey } from '../src/date/dayKey';
import { monthWindow, startOfWeek, windowWeeks } from '../src/date/weekWindow';

// Zones with DST, half-hour offsets, a skipped day (Apia 2011-12-30) and midnight DST changes (Sao Paulo).
const ZONES = ['UTC', 'America/Sao_Paulo', 'America/New_York', 'Europe/London', 'Australia/Lord_Howe', 'Asia/Kolkata', 'Pacific/Apia', 'Asia/Seoul'];

function inZone(zone: string, run: () => void): void {
	const saved = process.env.TZ;
	process.env.TZ = zone;
	try {
		run();
	} finally {
		if (saved === undefined) delete process.env.TZ;
		else process.env.TZ = saved;
	}
}

test('day arithmetic and month windows are the same in every time zone', () => {
	const expected = windowWeeks(monthWindow(2026, 3, 1)).flat();
	for (const zone of ZONES) {
		inZone(zone, () => {
			let key = '2011-01-01';
			for (let i = 0; i < 800; i++) {
				const next = addDays(key, 1);
				assert.equal(diffDays(key, next), 1, `${zone} ${key}`);
				assert.equal(dayOfWeek(next), (dayOfWeek(key) + 1) % 7, `${zone} ${key}`);
				assert.equal(parseDayKey(next), next);
				key = next;
			}
			assert.deepEqual(windowWeeks(monthWindow(2026, 3, 1)).flat(), expected, zone);
			assert.equal(startOfWeek('2026-03-29', 1), '2026-03-23', zone);
		});
	}
});

test('todayKey is the local date at every hour, including DST change days', () => {
	for (const zone of ZONES) {
		inZone(zone, () => {
			for (const [y, m, d] of [
				[2026, 3, 8],
				[2026, 3, 29],
				[2026, 10, 25],
				[2026, 11, 1],
				[2026, 12, 31],
			] as const) {
				for (let h = 0; h < 24; h++) {
					const now = new Date(y, m - 1, d, h, 30);
					const local = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
					assert.equal(todayKey(now), local, `${zone} ${now.toString()}`);
				}
			}
		});
	}
});

test('makeDayKey keeps years below 100 and normalizes overflow', () => {
	assert.equal(makeDayKey(99, 1, 1), '0099-01-01');
	assert.equal(parseDayKey('0099-12-31'), '0099-12-31');
	assert.equal(makeDayKey(2026, 13, 1), '2027-01-01');
	assert.equal(makeDayKey(2026, 3, 0), '2026-02-28');
	assert.equal(makeDayKey(2025, 2, 30), '2025-03-02');
});
