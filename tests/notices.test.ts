import assert from 'node:assert/strict';
import { test } from 'node:test';
import { confirmedOnScreen, inSight } from '../src/notices';

/** A calendar view showing the weeks from `first` to `last`, in sight or not. */
const calendar = (first: string, last: string, shown = true) => ({ showsAny: (start: string, end: string) => shown && start <= last && first <= end });

test('on desktop every edit gets its notice, even one the calendar shows', () => {
	assert.equal(confirmedOnScreen(false, calendar('2026-12-06', '2026-12-19'), '2026-12-10', '2026-12-10'), false);
	assert.equal(confirmedOnScreen(false, undefined, '2026-12-10', '2026-12-10'), false);
});

test('on a phone or tablet an edit made in a calendar that shows the entry\'s new days gets no notice', () => {
	assert.equal(confirmedOnScreen(true, calendar('2026-12-06', '2026-12-19'), '2026-12-09', '2026-12-11'), true);
	assert.equal(confirmedOnScreen(true, calendar('2026-12-06', '2026-12-19'), '2026-12-01', '2026-12-06'), true, 'one day of them is enough');
});

test('on a tablet an edit from a note\'s own menu gets its notice, even with a calendar in sight beside the note', () => {
	// j1-review #2: the line left the note, and neither the calendar nor a notice said where it went.
	assert.equal(confirmedOnScreen(true, undefined, '2026-12-15', '2026-12-15'), false);
});

test('on a phone an edit from Overdue to a day outside the weeks shown gets its notice; one to a day shown does not', () => {
	// j2-users #4: an Overdue to-do moved to next month just left the list.
	const today = calendar('2026-12-06', '2026-12-19');
	assert.equal(confirmedOnScreen(true, today, '2027-01-20', '2027-01-20'), false);
	assert.equal(confirmedOnScreen(true, today, '2026-12-15', '2026-12-15'), true);
});

test('an edit made in a calendar now out of sight, as in a closed drawer, gets its notice', () => {
	assert.equal(confirmedOnScreen(true, calendar('2026-12-06', '2026-12-19', false), '2026-12-15', '2026-12-15'), false);
});

test('a calendar is in sight only when its content is shown and has a size', () => {
	const el = (shown: boolean, width: number, height: number) => ({ isShown: () => shown, clientWidth: width, clientHeight: height }) as unknown as HTMLElement;
	assert.equal(inSight(el(true, 320, 700)), true);
	assert.equal(inSight(el(false, 320, 700)), false, 'in a closed drawer');
	assert.equal(inSight(el(true, 0, 0)), false, 'in a collapsed sidebar');
});
