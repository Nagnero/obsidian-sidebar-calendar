import { setIcon, setTooltip } from 'obsidian';
import type { CalendarStrings, NavStrings } from '../i18n';
import { DayKey, makeDayKey, Weekday, yearMonth } from '../date/dayKey';
import { weekdayOrder } from '../date/monthGrid';
import { dayForKey } from '../date/weekWindow';
import { layoutWeek } from '../layout/weekLayout';
import { withoutLeadingTime } from '../data/sortEntries';
import { dateFormat, formatLongDay, formatRange, utcDate } from '../date/formatDay';
import type { BarStyle } from '../settingsData';
import type { CalendarEvent } from '../types';
import type { DayDrag } from './dayDrag';

/** What the marks under a day number show: a dot for a daily note, plus a ring when it has an unchecked task. */
export type NoteMark = 'none' | 'note' | 'open-tasks';

export interface MonthViewModel {
	/** The month in the header; days outside it are dimmed. */
	year: number;
	/** 1-based. */
	month: number;
	/** The week rows to draw, in order. */
	weeks: readonly DayKey[][];
	today: DayKey;
	weekStart: Weekday;
	locale: string;
	events: readonly CalendarEvent[];
	maxLanes: number;
	barStyle: BarStyle;
	/** CSS properties that color an event's bar and its text; see `KindPaint`. */
	paint: (event: CalendarEvent) => KindPaint;
	selectedDay: DayKey | null;
	/** The one day the Tab key reaches in the grid; the arrow keys move on from it. */
	focusDay: DayKey;
	noteMark: (day: DayKey) => NoteMark;
	/** Labels of the header's buttons, which step a month or, in the one-week view, a week. */
	nav: NavStrings;
	/** What a day is read out as, beside its date. */
	strings: Pick<CalendarStrings, 'dayNote' | 'dayOpenTasks' | 'dayEvents'>;
}

/**
 * `--sidebar-calendar-bar-color`, a kind's color (none for the theme accent), and
 * `--sidebar-calendar-bar-text`, the text color that reads on it.
 */
export type KindPaint = Record<string, string>;

export interface MonthViewHandlers {
	onPrev: () => void;
	onToday: () => void;
	onNext: () => void;
	/** A day was clicked or tapped, or chosen with Space: it is selected, and nothing opens. */
	onSelectDay: (day: DayKey) => void;
	/** Enter on a day: select it and open its note. */
	onOpenDay: (day: DayKey, evt: KeyboardEvent) => void;
	/** A key moved to `day`, which may be outside the rows shown: the selection goes with it. */
	onFocusDay: (day: DayKey) => void;
	/** Shift+Enter on a day: add an entry to it. */
	onAddEntry: (day: DayKey) => void;
	onOpenEvent: (event: CalendarEvent, evt: MouseEvent) => void;
	onEventMenu: (event: CalendarEvent, evt: MouseEvent) => void;
}

/** Tells the grids of several calendars apart, so each is named by its own caption. */
let grids = 0;

/** Draws the month on `drag`'s grid and returns the element that holds its week rows. */
export function renderMonth(parent: HTMLElement, model: MonthViewModel, handlers: MonthViewHandlers, drag: DayDrag): HTMLElement {
	renderHeader(parent, model, handlers);
	renderWeekdays(parent, model);

	// A grid of days for the keyboard and screen readers. The bars, numbers and marks are drawn for
	// the eye; each day says the same in words, and its entries are in the list below. The words are
	// hidden text, not `aria-label`, which Obsidian shows as a tooltip on hover.
	const caption = parent.createDiv({
		cls: 'sidebar-calendar__sr-only',
		text: formatMonthLong(model.year, model.month, model.locale),
		attr: { id: `sidebar-calendar-grid-${++grids}` },
	});
	// A sideways swipe over the weeks steps them a week (see `DayDragHandlers.onSwipe`), so Obsidian
	// must not also take it for the swipe that closes a phone's drawer.
	const weeksEl = parent.createDiv({
		cls: 'sidebar-calendar__weeks',
		attr: { role: 'grid', 'aria-labelledby': caption.id, 'data-ignore-swipe': 'true' },
	});
	weeksEl.toggleClass('is-titled', model.barStyle === 'title');
	for (const week of model.weeks) renderWeek(weeksEl, week, model, handlers, drag);
	drag.attach(weeksEl);
	return weeksEl;
}

function renderHeader(parent: HTMLElement, model: MonthViewModel, handlers: MonthViewHandlers): void {
	const header = parent.createDiv({ cls: 'sidebar-calendar__header' });
	const title = header.createDiv({ cls: 'sidebar-calendar__title' });
	title.createSpan({ cls: 'sidebar-calendar__title-month', text: formatMonthShort(model.year, model.month) });
	title.createSpan({ cls: 'sidebar-calendar__title-year', text: String(model.year) });

	const nav = header.createDiv({ cls: 'sidebar-calendar__nav' });
	const prev = nav.createEl('button', { cls: 'clickable-icon', attr: { 'aria-label': model.nav.previous, 'data-focus': 'nav:prev' } });
	setIcon(prev, 'chevron-left');
	prev.addEventListener('click', handlers.onPrev);

	const today = nav.createEl('button', {
		cls: 'clickable-icon sidebar-calendar__today-btn',
		text: formatToday(model.locale),
		attr: { 'aria-label': model.nav.current, 'data-focus': 'nav:today' },
	});
	today.addEventListener('click', handlers.onToday);

	const next = nav.createEl('button', { cls: 'clickable-icon', attr: { 'aria-label': model.nav.next, 'data-focus': 'nav:next' } });
	setIcon(next, 'chevron-right');
	next.addEventListener('click', handlers.onNext);
}

/** The weekday names over the columns; a narrow pane shows them a letter long (see `data-narrow`). */
function renderWeekdays(parent: HTMLElement, model: MonthViewModel): void {
	// Each day's label already names its weekday.
	const row = parent.createDiv({ cls: 'sidebar-calendar__weekdays', attr: { 'aria-hidden': 'true' } });
	for (const weekday of weekdayOrder(model.weekStart)) {
		row.createDiv({
			cls: 'sidebar-calendar__weekday',
			text: formatWeekday(weekday, model.locale, 'short'),
			attr: { 'data-narrow': formatWeekday(weekday, model.locale, 'narrow') },
		});
	}
}

/**
 * One week is a 7-column grid. Day cells span every row so they act as the background and
 * click target; row 1 holds the date numbers, then one row per bar lane, then a "+N" row.
 */
function renderWeek(
	parent: HTMLElement,
	week: DayKey[],
	model: MonthViewModel,
	handlers: MonthViewHandlers,
	drag: DayDrag,
): void {
	const layout = layoutWeek(week, model.events, model.maxLanes);

	// Every week reserves all bar rows and the "+N" row so week heights never depend on events.
	const weekEl = parent.createDiv({ cls: 'sidebar-calendar__week', attr: { role: 'row' } });
	weekEl.setCssProps({ '--sidebar-calendar-lanes': String(model.maxLanes) });

	week.forEach((day, i) => {
		const { month } = yearMonth(day);
		const events = layout.bars.filter((bar) => bar.startCol <= i && i <= bar.endCol).length + (layout.hiddenCounts[i] ?? 0);
		const cell = weekEl.createDiv({
			cls: 'sidebar-calendar__day',
			attr: {
				'data-date': day,
				'data-focus': `day:${day}`,
				role: 'gridcell',
				tabindex: day === model.focusDay ? '0' : '-1',
				'aria-selected': String(day === model.selectedDay),
			},
		});
		cell.createSpan({ cls: 'sidebar-calendar__sr-only', text: dayLabel(day, model.noteMark(day), events, model) });
		cell.setCssStyles({ gridColumn: String(i + 1) });
		if (month !== model.month) cell.addClass('is-other-month');
		if (day === model.today) cell.addClass('is-today');
		if (day === model.today) cell.setAttr('aria-current', 'date');
		if (day === model.selectedDay) cell.addClass('is-selected');
		cell.addEventListener('click', () => handlers.onSelectDay(day));
		cell.addEventListener('keydown', (evt) => onDayKey(day, evt, model, handlers));

		// The number is its own grid item so row 1 gets its height; the cell behind it spans all rows.
		const number = weekEl.createDiv({ cls: 'sidebar-calendar__day-number-slot', attr: { 'aria-hidden': 'true' } });
		number.setCssStyles({ gridColumn: String(i + 1) });
		if (month !== model.month) number.addClass('is-other-month');
		if (day === model.today) number.addClass('is-today');
		number.createSpan({ cls: 'sidebar-calendar__day-number', text: String(Number(day.slice(8))) });
		// The row has a fixed height so every week keeps the same height with or without marks.
		const marks = number.createSpan({ cls: 'sidebar-calendar__note-marks' });
		const mark = model.noteMark(day);
		if (mark !== 'none') marks.createSpan({ cls: 'sidebar-calendar__note-dot' });
		if (mark === 'open-tasks') marks.createSpan({ cls: 'sidebar-calendar__task-ring' });
	});

	for (const bar of layout.bars) {
		const barEl = weekEl.createDiv({ cls: 'sidebar-calendar__bar', attr: { 'data-event': bar.event.id, 'aria-hidden': 'true' } });
		if (bar.continuesBefore) barEl.addClass('is-continued-before');
		if (bar.continuesAfter) barEl.addClass('is-continued-after');
		if (bar.event.task === 'done') barEl.addClass('is-done');
		if (model.barStyle === 'title') barEl.createSpan({ cls: 'sidebar-calendar__bar-title', text: withoutLeadingTime(bar.event.title) });
		barEl.setCssProps(model.paint(bar.event));
		barEl.setCssStyles({ gridColumn: `${bar.startCol + 1} / ${bar.endCol + 2}`, gridRow: String(bar.lane + 2) });
		setTooltip(barEl, `${bar.event.title}\n${formatRange(bar.event.start, bar.event.end, model.locale)}`, {
			placement: 'top',
		});
		barEl.addEventListener('click', (evt) => handlers.onOpenEvent(bar.event, evt));
		barEl.addEventListener('contextmenu', (evt) => handlers.onEventMenu(bar.event, evt));
		barEl.addEventListener('pointerdown', (evt) => drag.startMove(bar.event, evt, (at) => handlers.onEventMenu(bar.event, at)));
		// A handle at each end of the entry: its first day on the segment holding it, its last on its own.
		const edges = (['start', 'end'] as const).filter((edge) => !(edge === 'start' ? bar.continuesBefore : bar.continuesAfter));
		for (const edge of edges) {
			const handle = barEl.createDiv({ cls: `sidebar-calendar__bar-handle is-${edge}` });
			handle.addEventListener('pointerdown', (evt) => drag.startResize(bar.event, evt, edge));
		}
	}

	layout.hiddenCounts.forEach((count, col) => {
		if (count === 0) return;
		const more = weekEl.createDiv({ cls: 'sidebar-calendar__more', text: `+${count}`, attr: { 'aria-hidden': 'true' } });
		more.setCssStyles({ gridColumn: String(col + 1), gridRow: String(model.maxLanes + 2) });
	});
}

/**
 * The keys of a focused day: the arrows, Home, End, Page Up and Page Down move the focus and the
 * selection with it (see `dayForKey`), Enter opens the day's note, Space selects it, and
 * Shift+Enter adds an entry to it. None acts while a dialog is open over the calendar.
 */
function onDayKey(day: DayKey, evt: KeyboardEvent, model: MonthViewModel, handlers: MonthViewHandlers): void {
	if (dialogOpen(evt)) return;
	const to = evt.altKey || evt.ctrlKey || evt.metaKey ? null : dayForKey(evt.key, day, model.weekStart);
	if (to !== null) {
		evt.preventDefault();
		handlers.onFocusDay(to);
	} else if (evt.key === 'Enter' && evt.shiftKey) {
		evt.preventDefault();
		handlers.onAddEntry(day);
	} else if (evt.key === 'Enter') {
		evt.preventDefault();
		handlers.onOpenDay(day, evt);
	} else if (evt.key === ' ') {
		evt.preventDefault();
		handlers.onSelectDay(day);
	}
}

/**
 * Whether a dialog is open in the window of `evt`. Its keys are meant for it: one that reached the
 * calendar behind it (the focus slipped out, or the key was pressed as the dialog opened) must not
 * move, add or open anything there.
 */
export function dialogOpen(evt: Event): boolean {
	// Not `instanceof`: a popout window's nodes come from that window's constructors.
	const doc = (evt.target as Node | null)?.ownerDocument;
	return (doc?.querySelector('.modal-container') ?? null) !== null;
}

/** "Friday, December 4, daily note, 2 events": the date, then what the marks and bars on it show. */
function dayLabel(day: DayKey, mark: NoteMark, events: number, model: MonthViewModel): string {
	const t = model.strings;
	const parts = [formatLongDay(day, model.locale)];
	if (mark !== 'none') parts.push(t.dayNote);
	if (mark === 'open-tasks') parts.push(t.dayOpenTasks);
	if (events > 0) parts.push(t.dayEvents(events));
	return parts.join(', ');
}

/** Short English month name ("Oct") regardless of app language. */
function formatMonthShort(year: number, month: number): string {
	return dateFormat('en', { month: 'short', timeZone: 'UTC' }).format(utcDate(makeDayKey(year, month, 1)));
}

/** "December 2026" or "2026년 12월", for the grid's label. */
function formatMonthLong(year: number, month: number, locale: string): string {
	return dateFormat(locale, { year: 'numeric', month: 'long', timeZone: 'UTC' }).format(utcDate(makeDayKey(year, month, 1)));
}

function formatWeekday(weekday: Weekday, locale: string, width: 'short' | 'narrow'): string {
	// 2026-10-18 is a Sunday.
	return dateFormat(locale, { weekday: width, timeZone: 'UTC' }).format(utcDate(makeDayKey(2026, 10, 18 + weekday)));
}

function formatToday(locale: string): string {
	const text = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(0, 'day');
	return text.charAt(0).toLocaleUpperCase(locale) + text.slice(1);
}
