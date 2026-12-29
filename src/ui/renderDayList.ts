import { Menu, setIcon, setTooltip } from 'obsidian';
import { DayKey, todayKey } from '../date/dayKey';
import type { DayListStrings } from '../i18n';
import type { MoveTrouble, RowState } from '../data/deletions';
import { LIST_SORTS, ListSort } from '../data/sortEntries';
import type { CalendarEvent } from '../types';
import { formatLongDay, formatRange, formatUntil } from '../date/formatDay';
import { dialogOpen, KindPaint } from './renderMonth';

/** The row of a deletion or a move (`moved`); `trouble` is where the entry of a half undone move is. */
export interface UndoRow {
	id: number;
	text: string;
	/** For a move, its days, on a line of their own under `text`. */
	days: string | null;
	label: string;
	undoLabel: string;
	dismissLabel: string;
	copyLabel: string;
	state: RowState;
	moved: boolean;
	trouble: MoveTrouble | null;
	/** The entry to undo first while the row waits, and whether that has a row. */
	first: { title: string; seen: boolean } | null;
	/** It has the keyboard focus. */
	held: boolean;
}

export interface DayListModel {
	day: DayKey;
	/** What the button beside the day's name does: open its daily note, or make one; null without daily notes. */
	note: 'open' | 'create' | null;
	/** Already in `sort` order. */
	events: readonly CalendarEvent[];
	sort: ListSort;
	showDone: boolean;
	/** Open to-dos of earlier days to list, when the day is today; empty otherwise. See `overdueEntries`. */
	overdue: readonly CalendarEvent[];
	/** How many more overdue to-dos there are than `overdue` lists. */
	moreOverdue: number;
	/**
	 * The deletions, the move just made and any move with something amiss, newest first: each is a row under the day's name with
	 * its own Undo. Only the first `foldDeleted` show until `deletedOpen`, and any whose entry is in neither note.
	 */
	deleted: readonly UndoRow[];
	/** Why no entry can be added, shown instead of how to; null when one can. */
	cannotAdd: string | null;
	/** Whether entries are added by a long press, rather than by a double-click or a drag. */
	touch: boolean;
	/** How many of the newest Undo rows show before the rest fold behind a button (one on a phone, whose list pane is small); `deletedOpen` shows the rest. */
	foldDeleted: number;
	deletedOpen: boolean;
	strings: DayListStrings;
	locale: string;
	paint: (event: CalendarEvent) => KindPaint;
}

export interface DayListHandlers {
	/** The day's note button: open its note, made first when it has none. */
	onOpenNote: (evt: MouseEvent) => void;
	onOpenEvent: (event: CalendarEvent, evt: MouseEvent | KeyboardEvent) => void;
	/** The entry's menu, at the pointer or, from the keyboard, at its row; `overdue` for a row of the Overdue group. */
	onEventMenu: (event: CalendarEvent, at: MouseEvent | { x: number; y: number }, overdue: boolean) => void;
	/** `overdue` for a row of the Overdue group, where it stays listed. */
	onToggleTask: (event: CalendarEvent, done: boolean, overdue: boolean) => void;
	/**
	 * A press on a row, which may become a drag onto a day of the calendar. `onMenu` opens the
	 * entry's menu when a touch hold is released without dragging.
	 */
	onStartMove: (event: CalendarEvent, evt: PointerEvent, onMenu: (evt: MouseEvent) => void) => void;
	onMoveToToday: (event: CalendarEvent) => void;
	onShowAllOverdue: () => void;
	/** Undo of the deletion `id`, which that row names. */
	onUndoDelete: (id: number) => void;
	onDismissDeleted: (id: number) => void;
	/** The deleted lines of `id` onto the clipboard, offered when its Undo could not put them back. */
	onCopyDeleted: (id: number) => void;
	/** The sort and filter menu is about to show: where the focus goes back to when it closes. */
	onSortMenu: (menu: Menu) => void;
	onToggleDeleted: (open: boolean) => void;
	onSort: (sort: ListSort) => void;
	onShowDone: (showDone: boolean) => void;
}

/** The selected day's events, shown under the calendar; returns the list. */
export function renderDayList(parent: HTMLElement, model: DayListModel, handlers: DayListHandlers): HTMLElement {
	const list = parent.createDiv({ cls: 'sidebar-calendar__day-list' });

	const header = list.createDiv({ cls: 'sidebar-calendar__day-list-header' });
	header.createDiv({
		cls: 'sidebar-calendar__day-list-title',
		text: formatLongDay(model.day, model.locale),
		attr: { role: 'heading', 'aria-level': '2' },
	});
	const actions = header.createDiv({ cls: 'sidebar-calendar__day-list-actions' });
	// A click on a day only selects it, so its note opens from here, next to its name.
	if (model.note !== null) {
		const note = actions.createEl('button', {
			cls: 'clickable-icon sidebar-calendar__day-note',
			text: model.note === 'open' ? model.strings.openNote : model.strings.createNote,
			attr: { 'data-focus': 'list:note' },
		});
		note.addEventListener('click', (evt) => handlers.onOpenNote(evt));
	}
	const sortButton = actions.createEl('button', { cls: 'clickable-icon', attr: { 'aria-label': model.strings.sortAndFilter, 'data-focus': 'list:sort' } });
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
		handlers.onSortMenu(menu);
		// Enter or Space on the button clicks it with no pointer to open at.
		if (evt.detail === 0) menu.showAtPosition(below(sortButton));
		else menu.showAtMouseEvent(evt);
	});

	// Rows in the list rather than a notice, which on a phone would cover the calendar's header. Each
	// names its deletion and undoes only that one; the view announces a new one (`CalendarView.say`).
	const unfolded = model.deleted.filter((deleted, i) => i < model.foldDeleted || deleted.trouble === 'neither' || deleted.held);
	const foldable = model.deleted.length > unfolded.length;
	for (const [index, deleted] of (model.deletedOpen ? model.deleted : unfolded).entries()) {
		const row = list.createDiv({ cls: 'sidebar-calendar__day-list-undo', attr: { role: 'group', 'aria-label': deleted.label, 'data-undo': String(deleted.id) } });
		// The words and, when the row cannot be undone now, the reason, one above the other, so the buttons keep their line.
		const body = row.createDiv({ cls: 'sidebar-calendar__day-list-undo-body' });
		body.createSpan({ cls: `sidebar-calendar__day-list-undo-text${deleted.days === null ? '' : ' is-title'}`, text: deleted.text, attr: { title: deleted.label } });
		if (deleted.days !== null) body.createSpan({ cls: 'sidebar-calendar__day-list-undo-days', text: deleted.days, attr: { title: deleted.label } });
		const [why, long] = undoNote(deleted, model.strings);
		if (why !== '') body.createDiv({ cls: 'sidebar-calendar__day-list-undo-note', text: why, attr: { title: `${why} ${long}`, role: 'note', 'aria-description': long } });
		// One group, so in a narrow pane the buttons go under the words together and never part.
		const buttons = row.createDiv({ cls: 'sidebar-calendar__day-list-undo-buttons' });
		// Only a deletion that can be undone now has an Undo: in one note the newest goes first.
		if (deleted.state === 'live') {
			const undo = buttons.createEl('button', {
				cls: 'sidebar-calendar__day-list-undo-button',
				text: model.strings.undo,
				attr: { 'aria-label': deleted.undoLabel, 'data-focus': `list:undo:${deleted.id}` },
			});
			undo.addEventListener('click', () => handlers.onUndoDelete(deleted.id));
		}
		// Copy lines is on every row of a deletion that cannot be undone, and on a computer on the others too; on a phone
		// a row that has its Undo leaves it out, to stay one short line (the Undo itself brings the lines back). The lines
		// of a move are in a note, but for an entry in neither whose Undo is not there to put it back.
		if (deleted.moved ? deleted.trouble === 'neither' && deleted.state !== 'live' : !(model.touch && deleted.state === 'live')) {
			// An icon, so a row stays one short line of buttons in a narrow sidebar; its name is its tooltip and its label.
			const copy = buttons.createEl('button', {
				cls: 'clickable-icon',
				attr: { 'aria-label': deleted.copyLabel, title: model.strings.copyLines, 'data-focus': `list:copy:${deleted.id}` },
			});
			setIcon(copy, 'copy');
			copy.addEventListener('click', () => handlers.onCopyDeleted(deleted.id));
		}
		// The button for the rows behind the newest sits in the newest row, so it takes no line of its own in a small list.
		if (foldable && index === 0) {
			const label = model.deletedOpen ? model.strings.hideEarlierDeletions : model.strings.earlierDeletions(model.deleted.length - unfolded.length);
			const toggle = buttons.createEl('button', {
				cls: 'clickable-icon sidebar-calendar__day-list-undo-more',
				text: model.deletedOpen ? '−' : `+${model.deleted.length - unfolded.length}`,
				attr: { 'aria-label': label, title: label, 'aria-expanded': String(model.deletedOpen), 'data-focus': 'list:deleted-more' },
			});
			toggle.addEventListener('click', () => handlers.onToggleDeleted(!model.deletedOpen));
		}
		const dismiss = buttons.createEl('button', { cls: 'clickable-icon', attr: { 'aria-label': deleted.dismissLabel, 'data-focus': `list:dismiss:${deleted.id}` } });
		setIcon(dismiss, 'x');
		dismiss.addEventListener('click', () => handlers.onDismissDeleted(deleted.id));
	}

	// A day with nothing to list says how to add to it, the one place a gesture can be taught.
	if (model.events.length === 0) {
		list.createDiv({ cls: 'sidebar-calendar__day-list-empty', text: model.cannotAdd ?? (model.touch ? model.strings.addHintTouch : model.strings.addHint) });
	}
	renderGroup(list, model.strings.events, model.events.filter((event) => event.onCalendar), model, handlers);
	renderGroup(list, model.strings.todos, model.events.filter((event) => !event.onCalendar), model, handlers);
	if (model.overdue.length > 0) {
		const heading = list.createDiv({ cls: 'sidebar-calendar__day-list-group mod-overdue', text: model.strings.overdue, attr: { id: groupId() } });
		renderItems(list, heading.id, model.overdue, model, handlers, true);
		if (model.moreOverdue > 0) {
			const more = list.createEl('button', { cls: 'clickable-icon sidebar-calendar__day-list-more', attr: { 'data-focus': 'list:more' } });
			setIcon(more.createSpan({ cls: 'sidebar-calendar__day-list-more-icon' }), 'chevron-down');
			more.createSpan({ text: model.strings.moreOverdue(model.moreOverdue) });
			more.addEventListener('click', handlers.onShowAllOverdue);
		}
	}
	list.addEventListener('keydown', (evt) => stepRows(list, evt));
	return list;
}

/** What the row of a deletion or move says under its words, short and in full; empty when its Undo works and nothing is amiss. */
function undoNote({ state, moved, trouble, first }: UndoRow, t: DayListStrings): [string, string] {
	if (trouble === 'neither') {
		if (state === 'live') return [t.inNeither, t.whyNeither];
		if (state === 'blocked' && first) return first.seen ? [t.inNeitherWaits(first.title), t.whyNewerFirst] : [t.inNeitherOff, t.whyMoveFirst(first.title)];
		return [t.inNeitherOff, t.whyNeitherOff];
	}
	switch (state) {
		case 'blocked':
			return [t.undoNewerFirst(first?.title ?? ''), first?.seen === false ? t.whyMoveFirst(first.title) : t.whyNewerFirst];
		case 'changed':
			if (trouble === 'both') return [t.inBothOff, t.whyBothOff];
			return moved ? [t.moveChanged, t.whyMoveChanged] : [t.notPutBack, t.whyChanged];
		case 'missing':
			return [t.noteMissing, moved ? t.whyMoveMissing : t.whyMissing];
		default:
			return trouble === 'both' ? [t.inBoth, t.whyBoth] : ['', ''];
	}
}

/** Where a menu opened from the keyboard goes: under the start of `el`. */
function below(el: HTMLElement): { x: number; y: number } {
	const rect = el.getBoundingClientRect();
	return { x: rect.left, y: rect.bottom };
}

/** The up and down arrows move the focus from row to row, across the groups. */
function stepRows(list: HTMLElement, evt: KeyboardEvent): void {
	if (dialogOpen(evt)) return;
	const step = evt.key === 'ArrowDown' ? 1 : evt.key === 'ArrowUp' ? -1 : 0;
	if (step === 0) return;
	const rows = Array.from(list.querySelectorAll<HTMLElement>('.sidebar-calendar__event-item'));
	const at = rows.indexOf(evt.target as HTMLElement);
	const next = at < 0 ? undefined : rows[at + step];
	if (!next) return;
	evt.preventDefault();
	next.focus();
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
	const heading = list.createDiv({ cls: 'sidebar-calendar__day-list-group', text: label, attr: { id: groupId() } });
	renderItems(list, heading.id, events, model, handlers, false);
}

/** Tells the groups' headings apart, so each list of rows is named by its own. */
let groups = 0;

function groupId(): string {
	return `sidebar-calendar-group-${++groups}`;
}

/**
 * A task has a box to check it with, a round one for a to-do and a square one for an event; a
 * plain item has its color. A click opens the entry and the menu has the rest, so nothing checks
 * an entry but its box or "Mark done". `overdue` rows show their day and a button that moves them
 * to today.
 *
 * Each row is one stop for the Tab key and is read out as its title, state, category and dates: Enter opens
 * it, Space checks it, and the menu key or Shift+F10 opens its menu, which it says it has. Its box is for the pointer.
 * The rows are named by the group heading `headingId`. The words for screen readers are hidden
 * text, not `aria-label`, which Obsidian shows as a tooltip on hover.
 */
function renderItems(
	list: HTMLElement,
	headingId: string,
	events: readonly CalendarEvent[],
	model: DayListModel,
	handlers: DayListHandlers,
	overdue: boolean,
): void {
	const group = list.createDiv({ cls: 'sidebar-calendar__day-list-items', attr: { role: 'list', 'aria-labelledby': headingId } });
	for (const event of events) {
		const longer = event.start !== event.end;
		// A to-do has no bar: its row says how long it stays listed. An overdue row shows both of its dates.
		const range = overdue || (longer && event.onCalendar) ? formatRange(event.start, event.end, model.locale) : null;
		const until = !overdue && longer && !event.onCalendar ? formatUntil(event.end, event.start, model.locale, todayKey(), model.strings.until) : null;
		const state = event.task === null ? null : event.task === 'done' ? model.strings.done : model.strings.notDone;
		const item = group.createDiv({
			cls: 'sidebar-calendar__event-item',
			attr: {
				'data-event': event.id,
				'data-focus': `entry:${event.id}`,
				role: 'listitem',
				tabindex: '0',
				'aria-haspopup': 'menu',
				'aria-keyshortcuts': 'Shift+F10',
			},
		});
		if (event.task === 'done') item.addClass('is-done');
		item.setCssProps(model.paint(event));
		if (event.task === null) {
			item.createSpan({ cls: 'sidebar-calendar__event-swatch' });
		} else {
			const check = item.createSpan({ cls: 'sidebar-calendar__event-check', attr: { 'aria-hidden': 'true' } });
			if (event.onCalendar) check.addClass('is-event');
			setIcon(check, 'check');
			check.addEventListener('click', (evt) => {
				evt.stopPropagation();
				// The second click of a double-click would undo the first.
				if (evt.detail <= 1) handlers.onToggleTask(event, event.task !== 'done', overdue);
			});
		}

		const text = item.createDiv({ cls: 'sidebar-calendar__event-text' });
		const title = text.createDiv({ cls: 'sidebar-calendar__event-title', text: event.title });
		// Only a title cut short has more to say; whether it is depends on the pane's width when it is pointed at.
		// Not pointerenter: the app picks its tooltip on pointerover, which comes first.
		title.addEventListener('pointerover', (evt) => {
			if (evt.pointerType === 'touch') return;
			if (title.scrollWidth > title.clientWidth) setTooltip(title, event.title, { placement: 'top' });
			else title.removeAttribute('aria-label');
		});
		text.createSpan({ cls: 'sidebar-calendar__sr-only', text: state === null ? `, ${event.kind}` : `, ${state}, ${event.kind}` });
		// The list's header names the day, so only an entry that runs longer, or is late, shows its dates.
		if (range !== null || until !== null) text.createDiv({ cls: 'sidebar-calendar__event-range', text: range ?? until ?? '' });
		item.addEventListener('click', (evt) => handlers.onOpenEvent(event, evt));
		item.addEventListener('keydown', (evt) => {
			if (evt.target !== item || dialogOpen(evt)) return;
			if (evt.key === 'Enter') {
				evt.preventDefault();
				handlers.onOpenEvent(event, evt);
			} else if (evt.key === ' ') {
				evt.preventDefault();
				if (event.task !== null) handlers.onToggleTask(event, event.task !== 'done', overdue);
			} else if (evt.key === 'F10' && evt.shiftKey) {
				// Windows and Linux would also fire `contextmenu` for it; macOS fires nothing.
				evt.preventDefault();
				handlers.onEventMenu(event, below(item), overdue);
			}
		});
		if (overdue) {
			const toToday = item.createEl('button', {
				cls: 'clickable-icon sidebar-calendar__event-action',
				attr: { 'aria-label': model.strings.moveToToday, 'data-focus': `move:${event.id}` },
			});
			setIcon(toToday, 'arrow-down-to-line');
			toToday.addEventListener('click', (evt) => {
				evt.stopPropagation();
				// Enter on it would click it; a pointer cannot reach it under a dialog.
				if (dialogOpen(evt)) return;
				handlers.onMoveToToday(event);
			});
			toToday.addEventListener('pointerdown', (evt) => evt.stopPropagation());
		}
		item.addEventListener('contextmenu', (evt) => handlers.onEventMenu(event, evt, overdue));
		item.addEventListener('pointerdown', (evt) => handlers.onStartMove(event, evt, (at) => handlers.onEventMenu(event, at, overdue)));
	}
}
