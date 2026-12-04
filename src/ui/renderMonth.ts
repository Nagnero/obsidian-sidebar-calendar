import { setIcon, setTooltip } from 'obsidian';
import type { NavStrings } from '../i18n';
import { DayKey, makeDayKey, Weekday, yearMonth } from '../date/dayKey';
import { weekdayOrder } from '../date/monthGrid';
import { layoutWeek } from '../layout/weekLayout';
import { withoutLeadingTime } from '../data/sortEntries';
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
	/** Bar color for an event; null means the theme's accent color. */
	colorFor: (event: CalendarEvent) => string | null;
	selectedDay: DayKey | null;
	noteMark: (day: DayKey) => NoteMark;
	/** Labels of the header's buttons, which step a month or, in the one-week view, a week. */
	nav: NavStrings;
}

export interface MonthViewHandlers {
	onPrev: () => void;
	onToday: () => void;
	onNext: () => void;
	onSelectDay: (day: DayKey, evt: MouseEvent) => void;
	onOpenEvent: (event: CalendarEvent, evt: MouseEvent) => void;
	onEventMenu: (event: CalendarEvent, evt: MouseEvent) => void;
}

/** Draws the month on `drag`'s grid and returns the element that holds its week rows. */
export function renderMonth(parent: HTMLElement, model: MonthViewModel, handlers: MonthViewHandlers, drag: DayDrag): HTMLElement {
	renderHeader(parent, model, handlers);
	renderWeekdays(parent, model);

	const weeksEl = parent.createDiv({ cls: 'sidebar-calendar__weeks' });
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
	const prev = nav.createDiv({ cls: 'clickable-icon', attr: { 'aria-label': model.nav.previous } });
	setIcon(prev, 'chevron-left');
	prev.addEventListener('click', handlers.onPrev);

	const today = nav.createDiv({
		cls: 'clickable-icon sidebar-calendar__today-btn',
		text: formatToday(model.locale),
		attr: { 'aria-label': model.nav.current },
	});
	today.addEventListener('click', handlers.onToday);

	const next = nav.createDiv({ cls: 'clickable-icon', attr: { 'aria-label': model.nav.next } });
	setIcon(next, 'chevron-right');
	next.addEventListener('click', handlers.onNext);
}

function renderWeekdays(parent: HTMLElement, model: MonthViewModel): void {
	const row = parent.createDiv({ cls: 'sidebar-calendar__weekdays' });
	for (const weekday of weekdayOrder(model.weekStart)) {
		row.createDiv({
			cls: 'sidebar-calendar__weekday',
			text: formatWeekday(weekday, model.locale),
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
	const weekEl = parent.createDiv({ cls: 'sidebar-calendar__week' });
	weekEl.setCssProps({ '--sidebar-calendar-lanes': String(model.maxLanes) });

	week.forEach((day, i) => {
		const { month } = yearMonth(day);
		const cell = weekEl.createDiv({ cls: 'sidebar-calendar__day', attr: { 'data-date': day } });
		cell.setCssStyles({ gridColumn: String(i + 1) });
		if (month !== model.month) cell.addClass('is-other-month');
		if (day === model.today) cell.addClass('is-today');
		if (day === model.selectedDay) cell.addClass('is-selected');
		cell.addEventListener('click', (evt) => handlers.onSelectDay(day, evt));

		// The number is its own grid item so row 1 gets its height; the cell behind it spans all rows.
		const number = weekEl.createDiv({ cls: 'sidebar-calendar__day-number-slot' });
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
		const barEl = weekEl.createDiv({ cls: 'sidebar-calendar__bar', attr: { 'data-event': bar.event.id } });
		if (bar.continuesBefore) barEl.addClass('is-continued-before');
		if (bar.continuesAfter) barEl.addClass('is-continued-after');
		if (bar.event.task === 'done') barEl.addClass('is-done');
		if (model.barStyle === 'title') barEl.createSpan({ cls: 'sidebar-calendar__bar-title', text: withoutLeadingTime(bar.event.title) });
		const color = model.colorFor(bar.event);
		if (color) barEl.setCssProps({ '--sidebar-calendar-bar-color': color });
		barEl.setCssStyles({ gridColumn: `${bar.startCol + 1} / ${bar.endCol + 2}`, gridRow: String(bar.lane + 2) });
		setTooltip(barEl, `${bar.event.title}\n${formatRange(bar.event.start, bar.event.end, model.locale)}`, {
			placement: 'top',
		});
		barEl.addEventListener('click', (evt) => handlers.onOpenEvent(bar.event, evt));
		barEl.addEventListener('contextmenu', (evt) => handlers.onEventMenu(bar.event, evt));
		barEl.addEventListener('pointerdown', (evt) => drag.startMove(bar.event, evt, (at) => handlers.onEventMenu(bar.event, at)));
		if (!bar.continuesAfter) {
			const handle = barEl.createDiv({ cls: 'sidebar-calendar__bar-handle' });
			handle.addEventListener('pointerdown', (evt) => drag.startResize(bar.event, evt));
		}
	}

	layout.hiddenCounts.forEach((count, col) => {
		if (count === 0) return;
		const more = weekEl.createDiv({ cls: 'sidebar-calendar__more', text: `+${count}` });
		more.setCssStyles({ gridColumn: String(col + 1), gridRow: String(model.maxLanes + 2) });
	});
}

/** Short English month name ("Oct") regardless of app language. */
function formatMonthShort(year: number, month: number): string {
	return dateFormat('en', { month: 'short', timeZone: 'UTC' }).format(utcDate(makeDayKey(year, month, 1)));
}

function formatWeekday(weekday: Weekday, locale: string): string {
	// 2026-10-18 is a Sunday.
	return dateFormat(locale, { weekday: 'short', timeZone: 'UTC' }).format(utcDate(makeDayKey(2026, 10, 18 + weekday)));
}

function formatToday(locale: string): string {
	const text = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(0, 'day');
	return text.charAt(0).toLocaleUpperCase(locale) + text.slice(1);
}

/** "10월 20일 (화)" or "10월 20일 (화) – 10월 23일 (금)", in the app language. */
export function formatRange(start: DayKey, end: DayKey, locale: string): string {
	const format = dateFormat(locale, { month: 'short', day: 'numeric', weekday: 'short', timeZone: 'UTC' });
	const from = format.format(utcDate(start));
	return start === end ? from : `${from} – ${format.format(utcDate(end))}`;
}

/** "10월 20일 화요일" in the app language. */
export function formatLongDay(day: DayKey, locale: string): string {
	return dateFormat(locale, { month: 'long', day: 'numeric', weekday: 'long', timeZone: 'UTC' }).format(utcDate(day));
}

/** Formatters by locale and options. Making one costs about 50 times formatting with it, and a list may show hundreds of dates. */
const dateFormats = new Map<string, Intl.DateTimeFormat>();

function dateFormat(locale: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
	const key = `${locale}|${JSON.stringify(options)}`;
	let format = dateFormats.get(key);
	if (!format) {
		format = new Intl.DateTimeFormat(locale, options);
		dateFormats.set(key, format);
	}
	return format;
}

function utcDate(key: DayKey): Date {
	return new Date(`${key}T00:00:00Z`);
}
