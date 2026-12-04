import assert from 'node:assert/strict';
import { test } from 'node:test';
import { OVERDUE_SHOWN, overdueEntries, visibleEvents } from '../src/data/visibleEvents';
import type { CalendarEvent, TaskState } from '../src/types';

function entry(title: string, task: TaskState, end = '2026-10-22'): CalendarEvent {
	return { id: `2026-10-22.md:${title}`, path: '2026-10-22.md', line: 1, title, start: '2026-10-22', end, kind: '업무', task, onCalendar: true };
}

const EVENTS = [
	entry('open day', 'open'),
	entry('done day', 'done'),
	entry('plain day', null),
	entry('done trip', 'done', '2026-10-25'),
	entry('open trip', 'open', '2026-10-25'),
];

const titles = (events: readonly CalendarEvent[]) => events.map((e) => e.title);
const members = (events: readonly CalendarEvent[]) => titles(events).sort();

test('everything is shown by default', () => {
	const { list, grid } = visibleEvents(EVENTS, { showDone: true });
	assert.deepEqual(titles(list), titles(EVENTS));
	assert.deepEqual(members(grid), members(EVENTS));
});

test('hiding done tasks removes them from the list and the grid, never open tasks or plain items', () => {
	const { list, grid } = visibleEvents(EVENTS, { showDone: false });
	assert.deepEqual(titles(list), ['open day', 'plain day', 'open trip']);
	assert.deepEqual(members(grid), ['open day', 'plain day', 'open trip'].sort());
});

test('one-day entries are always drawn on the grid', () => {
	const { grid } = visibleEvents(EVENTS, { showDone: true });
	assert.deepEqual(members(grid.filter((e) => e.start === e.end)), ['done day', 'open day', 'plain day']);
});

test('entries off the calendar are listed but never drawn on the grid', () => {
	const todo = { ...entry('todo', 'open'), onCalendar: false };
	const { list, grid } = visibleEvents([...EVENTS, todo], { showDone: true });
	assert.deepEqual(titles(list), [...titles(EVENTS), 'todo']);
	assert.deepEqual(members(grid), members(EVENTS));
});

test('the grid lists done tasks last, longer entries first among the rest', () => {
	const { grid } = visibleEvents(EVENTS, { showDone: true });
	assert.deepEqual(titles(grid), ['open trip', 'open day', 'plain day', 'done trip', 'done day']);
});

test('overdue: open to-dos of earlier days, most recent first, at most OVERDUE_SHOWN until all are asked for', () => {
	const todo = (day: number, task: TaskState = 'open', onCalendar = false): CalendarEvent => {
		const start = `2026-09-${String(day).padStart(2, '0')}`;
		return { id: `${start}.md:1`, path: `${start}.md`, line: 1, title: `t${day}`, start, end: start, kind: '업무', task, onCalendar };
	};
	const today = '2026-09-25';
	const events = [
		...Array.from({ length: 14 }, (_, i) => todo(i + 1)),
		todo(20, 'done'),
		todo(21, 'open', true),
		todo(25),
		todo(26),
	];
	const few = overdueEntries(events, today, false);
	assert.equal(few.shown.length, OVERDUE_SHOWN);
	assert.deepEqual(few.shown.slice(0, 2).map((e) => e.title), ['t14', 't13']);
	assert.equal(few.more, 4);
	const all = overdueEntries(events, today, true);
	assert.equal(all.shown.length, 14);
	assert.equal(all.shown.at(-1)?.title, 't1');
	assert.equal(all.more, 0);
});
