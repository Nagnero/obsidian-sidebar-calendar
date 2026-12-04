import { Menu, setIcon } from 'obsidian';
import type { DayKey } from '../date/dayKey';
import type { DayListStrings } from '../i18n';
import { LIST_SORTS, ListSort } from '../data/sortEntries';
import type { CalendarEvent } from '../types';
import { formatLongDay, formatRange } from './renderMonth';

export interface DayListModel {
	day: DayKey;
	/** Already in `sort` order. */
	events: readonly CalendarEvent[];
	sort: ListSort;
	showDone: boolean;
	/** Open to-dos of earlier days to list, when the day is today; empty otherwise. See `overdueEntries`. */
	overdue: readonly CalendarEvent[];
	/** How many more overdue to-dos there are than `overdue` lists. */
	moreOverdue: number;
	/** Whether entries are added by a long press, rather than by a double-click or a drag. */
	touch: boolean;
	strings: DayListStrings;
	locale: string;
	colorFor: (event: CalendarEvent) => string | null;
}

export interface DayListHandlers {
	onOpenEvent: (event: CalendarEvent, evt: MouseEvent) => void;
	onEventMenu: (event: CalendarEvent, evt: MouseEvent) => void;
	onToggleTask: (event: CalendarEvent, done: boolean) => void;
	/**
	 * A press on a row, which may become a drag onto a day of the calendar. `onMenu` opens the
	 * entry's menu when a touch hold is released without dragging.
	 */
	onStartMove: (event: CalendarEvent, evt: PointerEvent, onMenu: (evt: MouseEvent) => void) => void;
	onMoveToToday: (event: CalendarEvent) => void;
	onShowAllOverdue: () => void;
	onSort: (sort: ListSort) => void;
	onShowDone: (showDone: boolean) => void;
}

/** The selected day's events, shown under the calendar. */
export function renderDayList(parent: HTMLElement, model: DayListModel, handlers: DayListHandlers): void {
	const list = parent.createDiv({ cls: 'sidebar-calendar__day-list' });

	const header = list.createDiv({ cls: 'sidebar-calendar__day-list-header' });
	header.createDiv({ cls: 'sidebar-calendar__day-list-title', text: formatLongDay(model.day, model.locale) });
	const sortButton = header.createDiv({ cls: 'clickable-icon', attr: { 'aria-label': model.strings.sortAndFilter } });
	setIcon(sortButton, 'arrow-up-down');
	sortButton.addEventListener('click', (evt) => {
		const menu = new Menu();
		for (const sort of LIST_SORTS) {
			menu.addItem((item) =>
				item.setTitle(model.strings.sorts[sort]).setChecked(sort === model.sort).onClick(() => handlers.onSort(sort)),
			);
		}
		menu.addSeparator();
		menu.addItem((item) =>
			item.setTitle(model.strings.showCompleted).setChecked(model.showDone).onClick(() => handlers.onShowDone(!model.showDone)),
		);
		menu.showAtMouseEvent(evt);
	});

	// A day with nothing to list says how to add to it, the one place a gesture can be taught.
	if (model.events.length === 0) {
		list.createDiv({ cls: 'sidebar-calendar__day-list-empty', text: model.touch ? model.strings.addHintTouch : model.strings.addHint });
	}
	renderGroup(list, model.strings.events, model.events.filter((event) => event.onCalendar), model, handlers);
	renderGroup(list, model.strings.todos, model.events.filter((event) => !event.onCalendar), model, handlers);
	if (model.overdue.length > 0) {
		list.createDiv({ cls: 'sidebar-calendar__day-list-group mod-overdue', text: model.strings.overdue });
		renderItems(list, model.overdue, model, handlers, true);
		if (model.moreOverdue > 0) {
			const more = list.createDiv({ cls: 'sidebar-calendar__day-list-more', text: model.strings.moreOverdue(model.moreOverdue) });
			more.addEventListener('click', handlers.onShowAllOverdue);
		}
	}
}

/** A group's heading and rows; nothing for an empty group. */
function renderGroup(
	list: HTMLElement,
	label: string,
	events: readonly CalendarEvent[],
	model: DayListModel,
	handlers: DayListHandlers,
): void {
	if (events.length === 0) return;
	list.createDiv({ cls: 'sidebar-calendar__day-list-group', text: label });
	renderItems(list, events, model, handlers, false);
}

/**
 * A task has a box to check it with, an event too; a plain item has its color. A click opens the
 * entry and the menu has the rest, so nothing checks an entry but its box or "Mark done".
 * `overdue` rows show their day and a button that moves them to today.
 */
function renderItems(
	list: HTMLElement,
	events: readonly CalendarEvent[],
	model: DayListModel,
	handlers: DayListHandlers,
	overdue: boolean,
): void {
	for (const event of events) {
		const item = list.createDiv({ cls: 'sidebar-calendar__event-item', attr: { 'data-event': event.id } });
		if (event.task === 'done') item.addClass('is-done');
		const color = model.colorFor(event);
		if (color) item.setCssProps({ '--sidebar-calendar-bar-color': color });
		if (event.task === null) {
			item.createSpan({ cls: 'sidebar-calendar__event-swatch' });
		} else {
			const check = item.createSpan({
				cls: 'sidebar-calendar__event-check',
				attr: { role: 'checkbox', 'aria-checked': String(event.task === 'done'), 'aria-label': event.title },
			});
			setIcon(check, 'check');
			check.addEventListener('click', (evt) => {
				evt.stopPropagation();
				// The second click of a double-click would undo the first.
				if (evt.detail <= 1) handlers.onToggleTask(event, event.task !== 'done');
			});
		}

		const text = item.createDiv({ cls: 'sidebar-calendar__event-text' });
		text.createDiv({ cls: 'sidebar-calendar__event-title', text: event.title });
		// The list's header names the day, so only an entry that runs longer, or is late, shows its dates.
		if (overdue || event.start !== event.end) {
			text.createDiv({ cls: 'sidebar-calendar__event-range', text: formatRange(event.start, event.end, model.locale) });
		}
		item.addEventListener('click', (evt) => handlers.onOpenEvent(event, evt));
		if (overdue) {
			const toToday = item.createDiv({ cls: 'clickable-icon sidebar-calendar__event-action', attr: { 'aria-label': model.strings.moveToToday } });
			setIcon(toToday, 'arrow-down-to-line');
			toToday.addEventListener('click', (evt) => {
				evt.stopPropagation();
				handlers.onMoveToToday(event);
			});
			toToday.addEventListener('pointerdown', (evt) => evt.stopPropagation());
		}
		item.addEventListener('contextmenu', (evt) => handlers.onEventMenu(event, evt));
		item.addEventListener('pointerdown', (evt) => handlers.onStartMove(event, evt, (at) => handlers.onEventMenu(event, at)));
	}
}
