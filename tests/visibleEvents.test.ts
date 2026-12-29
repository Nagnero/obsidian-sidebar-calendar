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

test('overdue: a to-do just ticked stays in its place, also when its line moved, and others already done do not come back', () => {
	const todo = (day: number, title: string, line: number, task: TaskState): CalendarEvent => {
		const start = `2026-09-${String(day).padStart(2, '0')}`;
		return { id: `${start}.md:${line}`, path: `${start}.md`, line, title, start, end: start, kind: '업무', task, onCalendar: false };
	};
	const events = [todo(3, 'a', 2, 'open'), todo(2, 'b', 2, 'done'), todo(2, 'b', 9, 'done'), todo(2, 'c', 4, 'done'), todo(1, 'd', 2, 'open')];
	const today = '2026-09-25';
	assert.deepEqual(overdueEntries(events, today, false).shown.map((e) => e.id), ['2026-09-03.md:2', '2026-09-01.md:2']);
	const ticked = [{ path: '2026-09-02.md', title: 'b', line: 8 }];
	const kept = overdueEntries(events, today, false, ticked);
	assert.deepEqual(kept.shown.map((e) => e.id), ['2026-09-03.md:2', '2026-09-02.md:9', '2026-09-01.md:2']);
	assert.equal(kept.more, 0);
	assert.deepEqual(overdueEntries(events.slice(0, 1), today, false, ticked).shown.map((e) => e.title), ['a'], 'one gone from its note is gone');
	const many = Array.from({ length: 12 }, (_, i) => todo(i + 1, `t${i + 1}`, 1, i === 11 ? 'done' : 'open'));
	const few = overdueEntries(many, today, false, [{ path: '2026-09-12.md', title: 't12', line: 1 }]);
	assert.deepEqual([few.shown.length, few.shown[0]?.title, few.more], [OVERDUE_SHOWN, 't12', 2], 'no row moves up into its place');
});

test('overdue: a to-do counts from the day after its last one, the latest to end first', () => {
	const todo = (title: string, start: string, end: string): CalendarEvent => ({ id: `${start}.md:1`, path: `${start}.md`, line: 1, title, start, end, kind: '업무', task: 'open', onCalendar: false });
	const events = [todo('long', '2026-09-01', '2026-09-24'), todo('short', '2026-09-20', '2026-09-20'), todo('running', '2026-09-20', '2026-09-26'), todo('last day', '2026-09-20', '2026-09-25')];
	const titlesOn = (today: string) => overdueEntries(events, today, false).shown.map((e) => e.title);
	assert.deepEqual(titlesOn('2026-09-25'), ['long', 'short']);
	assert.deepEqual(titlesOn('2026-09-26'), ['last day', 'long', 'short']);
	const many = Array.from({ length: OVERDUE_SHOWN }, (_, i) => todo(`t${i}`, '2026-09-10', '2026-09-10'));
	assert.equal(overdueEntries([...many, ...events.slice(2)], '2026-09-25', false).more, 0, 'one still running is not counted');
});
