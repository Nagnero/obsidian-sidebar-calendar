import assert from 'node:assert/strict';
import { test } from 'node:test';
import { confirmedOnScreen, inSight } from '../src/notices';

/** A calendar view whose list shows entries on the days from `from` to `to`. */
const showing = (from: string, to: string) => ({ shows: (start: string, end: string) => start <= to && from <= end });

test('on desktop every edit gets its notice, even one the calendar shows', () => {
	assert.equal(confirmedOnScreen(false, showing('2026-12-10', '2026-12-10'), '2026-12-10', '2026-12-10', true), false);
	assert.equal(confirmedOnScreen(false, undefined, '2026-12-10', '2026-12-10', true), false);
});

test('on a phone an edit made in the calendar gets no notice when its list shows the entry\'s days', () => {
	assert.equal(confirmedOnScreen(true, showing('2026-12-10', '2026-12-10'), '2026-12-09', '2026-12-11', true), true);
	assert.equal(confirmedOnScreen(true, showing('2026-12-10', '2026-12-10'), '2026-12-15', '2026-12-15', true), false);
});

test('on a phone a move from Overdue gets no notice while the calendar is in sight, and one from a note\'s menu with the drawer closed does', () => {
	// g3-gate #3, g4-users #6: the notice lay over the month and the ‹ Today › buttons.
	assert.equal(confirmedOnScreen(true, undefined, '2026-12-15', '2026-12-15', true), true);
	assert.equal(confirmedOnScreen(true, undefined, '2026-12-15', '2026-12-15', false), false);
});

test('a calendar is in sight only when its content is shown and has a size', () => {
	const el = (shown: boolean, width: number, height: number) => ({ isShown: () => shown, clientWidth: width, clientHeight: height }) as unknown as HTMLElement;
	assert.equal(inSight(el(true, 320, 700)), true);
	assert.equal(inSight(el(false, 320, 700)), false, 'in a closed drawer');
	assert.equal(inSight(el(true, 0, 0)), false, 'in a collapsed sidebar');
});
