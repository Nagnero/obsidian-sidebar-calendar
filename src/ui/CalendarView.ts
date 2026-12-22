import { ItemView, Keymap, Menu, moment, Platform, Scope, setIcon, TFile, WorkspaceLeaf } from 'obsidian';
import { VIEW_TYPE_SIDEBAR_CALENDAR } from '../constants';
import { DayKey, makeDayKey, todayKey } from '../date/dayKey';
import {
	DRAG_ROWS,
	drawnRows,
	fitPane,
	fitRows,
	monthWindow,
	PaneFit,
	resizeWindow,
	restartWeeks,
	revealDay,
	shiftMonth,
	slideWindow,
	startOfWeek,
	WeekWindow,
	windowMonth,
	windowOf,
	windowShowing,
	windowWeeks,
} from '../date/weekWindow';
import { eventsOnDay } from '../layout/weekLayout';
import { DAY_LIST_STRINGS, dailyNotesWarnings, lacksHeadings, SETTINGS_STRINGS, unreadableWarning, WARNING_STRINGS } from '../i18n';
import { barTextColor, isTransparent, kindColorCss, Rgb } from '../kindColor';
import { canOpenSettingsTab, showSettingsTab } from '../settingsNav';
import { sortEntries } from '../data/sortEntries';
import { overdueEntries, sameTodo, visibleEvents } from '../data/visibleEvents';
import type { UnreadItems } from '../data/parseSchedule';
import type SidebarCalendarPlugin from '../main';
import type { EntryRef } from '../main';
import type { SidebarCalendarSettings } from '../settingsData';
import type { CalendarEvent } from '../types';
import { BarTitles } from './barTitles';
import { createDayDrag, DayDrag } from './dayDrag';
import { EntryLinks, linkEntries } from './entryLinks';
import { LIST_HOLD_MS } from './longPress';
import { renderDayList, UndoRow } from './renderDayList';
import { formatRange } from '../date/formatDay';
import { inSight } from '../notices';
import { setMenuLang } from './openDialog';
import { formatMonthLong, KindPaint, NoteMark, renderMonth } from './renderMonth';
import { createWheelSteps } from './wheelSteps';

/** Below this width the header drops the year and the weekdays are a letter long. */
const NARROW_PX = 240;
/** CSS for each choice of `barTextColor`. */
const BAR_TEXT = { theme: 'var(--text-on-accent)', black: 'black', white: 'white' } as const;

export class CalendarView extends ItemView {
	private plugin: SidebarCalendarPlugin;
	/**
	 * The weeks in view: a month's own rows, or the number of weeks set for this device. The wheel
	 * slides it a week at a time, and its top row names the month in the header.
	 */
	private window: WeekWindow;
	/** The number of weeks set for this device when `window` was made, or null for the whole month. */
	private fixedRows: number | null;
	/**
	 * The day the list is about, the commands act on, and the arrow keys move: the grid's one stop
	 * for the Tab key while it is shown, so the focus ring and the selection are never two days.
	 */
	private selectedDay: DayKey;
	/** The day the Undo rows were last drawn under; another one ends the time of a move's row. */
	private rowsDay: DayKey;
	/** The Undo row that had the focus as the view was last drawn; it is not folded away. */
	private focusedOn: number | null = null;
	/** The keyboard moved the selection, so the day it moved to is scrolled into sight; see `restoreFocus`. */
	private revealFocus = false;
	/**
	 * What gets the focus after the next render instead of what has it now, the first of these that is
	 * there: a `data-focus` key, or a kind of them such as `entry:` for the first one; see `restoreFocus`.
	 */
	private nextFocus: string[] = [];
	/** The row an edit just gave another key, for a menu or dialog that closes after it; see `focusMoved`. */
	private movedRow: { from: string; to: string } | null = null;
	/** Bar text colors by bar color, for the theme shown now; see `barText`. */
	private barTexts = new Map<string, string>();
	private canvas: CanvasRenderingContext2D | null = null;
	/**
	 * The pane is too short for the month and the start of the list: only the window's top row
	 * shows, and the list scrolls on its own. A number of weeks set in the settings never folds like this.
	 */
	private compact = false;
	/**
	 * Bar lanes in each week row as drawn: the bar rows set, or as many of them as leave the list its
	 * room: on a phone or tablet always, elsewhere for a whole month that would fold (see `fitPane`).
	 */
	private lanes: number;
	private weeksEl: HTMLElement | null = null;
	/** The month as last drawn, watched for its rows' heights (see `onOpen`). */
	private monthEl: HTMLElement | null = null;
	/** A render was skipped while the view was hidden; the next sight of it draws it. */
	private stale = false;
	/** The user asked to see every overdue to-do, not only the most recent ones. */
	private allOverdue = false;
	/** The to-dos ticked in the Overdue group since `tickedOn` was selected: they stay listed until another day is. */
	private ticked: EntryRef[] = [];
	private tickedOn: DayKey | null = null;
	/** The note of a selected day with nothing to show, and which of its items are not read, once known; see `checkUnread`. */
	private unread: { file: TFile; items: UnreadItems | null } | null = null;
	/** On a phone, whether the Undo rows past the newest are shown; see `DayListModel.foldDeleted`. */
	private deletedOpen = false;
	private wheelSteps = createWheelSteps();
	/** The window when the current drag began, shown again if the drag ends without doing anything. */
	private windowAtDragStart: WeekWindow | null = null;
	private resizeObserver: ResizeObserver | null = null;
	/** Lives across renders, so an entry being dragged can be carried into another month. */
	private drag: DayDrag;
	/** Whether the warnings callout is expanded; kept across renders, which rebuild it. */
	private warningsOpen = true;
	/** Whether a drag is under way; see `DRAG_ROWS`. */
	private dragging = false;
	/** The day the list was last drawn for; another day's list starts at its top. See `scrolled`. */
	private listDay: DayKey | null = null;
	/** Splits the titles of entries that run over several week rows; see `fitTitles`. */
	private titles = new BarTitles();
	/** Lights up all of an entry's bars and its row together. */
	private links: EntryLinks;

	constructor(leaf: WorkspaceLeaf, plugin: SidebarCalendarPlugin) {
		super(leaf);
		this.plugin = plugin;
		this.drag = createDayDrag({
			onSelect: (start, end) => void this.plugin.promptEntry(start, end, this),
			onResize: (event, start, end) => void this.plugin.changeEntryDates(event, start, end, { view: this }),
			onMove: (event, start) => void this.plugin.moveEntry(event, start, { view: this }),
			describe: (start, end) => formatRange(start, end, this.plugin.dateLocale()),
			onEdge: (direction) => this.slideWeeks(direction),
			onSwipe: (direction) => this.slideWeeks(direction),
			onBegin: () => {
				this.windowAtDragStart = this.window;
			},
			onSpread: () => {
				this.dragging = true;
				this.links.pause(true);
				if (this.shownRows() < DRAG_ROWS) this.render();
			},
			onEnd: (acted, dropDay) => {
				this.links.pause(false);
				const before = this.windowAtDragStart;
				const spread = this.dragging && this.shownRows() < DRAG_ROWS;
				this.windowAtDragStart = null;
				this.dragging = false;
				const moved = !acted && before !== null && before.top !== this.window.top;
				if (moved) this.window = before;
				// The day an entry was dropped on is selected, so the list shows it there; the rows left
				// after the drag must hold that day, or it would vanish from view.
				if (dropDay !== null) {
					if (spread) this.window = revealDay(this.window, this.shownRows(), dropDay, this.plugin.settings.weekStart);
					this.selectedDay = dropDay;
					this.allOverdue = false;
				}
				if (moved || spread || dropDay !== null) this.render();
			},
		});
		this.links = linkEntries(this.contentEl);
		this.selectedDay = this.rowsDay = todayKey();
		this.lanes = plugin.settings.maxLanes;
		this.fixedRows = fixedRows(plugin.settings);
		this.window = this.windowOf(this.selectedDay);
	}

	getViewType(): string {
		return VIEW_TYPE_SIDEBAR_CALENDAR;
	}

	getDisplayText(): string {
		return this.plugin.strings().viewTitle;
	}

	getIcon(): string {
		return 'calendar-range';
	}

	/**
	 * Watches the pane, to fit the weeks to it and to draw a view that was hidden, and the month,
	 * whose rows settle after the first render once the plugin's styles, fonts or theme apply.
	 */
	async onOpen(): Promise<void> {
		this.resizeObserver = new ResizeObserver(() => {
			if (this.isHidden()) return;
			if (this.stale) this.render();
			else this.fitToPane();
		});
		this.resizeObserver.observe(this.contentEl);
		// A theme, its light or dark mode, the accent or a snippet changed: the bar colors may have too.
		this.registerEvent(this.app.workspace.on('css-change', () => {
			this.barTexts.clear();
			this.render();
		}));
		// A font the theme names finished loading after the titles were measured in a fallback.
		let { fonts } = this.contentEl.doc;
		const refit = () => {
			this.titles.forget();
			this.fitTitles();
		};
		fonts.addEventListener('loadingdone', refit);
		this.register(() => fonts.removeEventListener('loadingdone', refit));
		// The focus left an Undo row, perhaps one that only waited for that to leave. Known once the focus has
		// arrived; a press of the pointer on something here is let finish first, on what it is drawn on.
		this.contentEl.addEventListener('focusout', () => {
			window.setTimeout(() => {
				const to = this.contentEl.ownerDocument.activeElement;
				if (this.contentEl.contains(to) && !to?.matches(':focus-visible')) return;
				this.plugin.rowReleased();
			}, 0);
		});
		// Moved to another window, or back: what was taken from the old one is taken from this one.
		this.register(this.contentEl.onWindowMigrated(() => {
			this.drag.cancel();
			this.canvas = null;
			this.titles.forget();
			fonts.removeEventListener('loadingdone', refit);
			({ fonts } = this.contentEl.doc);
			fonts.addEventListener('loadingdone', refit);
			this.render();
		}));
		// Escape closes the notices that stay. By the view's scope, not a listener: an open menu or dialog
		// has its own and comes first. False keeps the app from taking the key too, and moving the focus.
		this.scope = new Scope(this.app.scope);
		this.scope.register([], 'Escape', () => (!this.drag.active() && this.plugin.closeNotices() ? false : undefined));
		this.render();
	}

	/**
	 * Escape closes a menu and leaves the focus on the page body, or in the open note's editor on some
	 * versions of Obsidian; it goes back to the control `key`, where the menu was opened. A click elsewhere
	 * is left to go where it clicked, and so is a choice that opened something itself (`chose`, a dialog,
	 * or a note's editor).
	 */
	private returnFocus(menu: Menu, key: string, chose: () => boolean = () => false): void {
		const doc = this.contentEl.doc;
		// Obsidian takes the Escape key before a listener here sees it, so a press outside the menu is what is noticed.
		let clickedAway = false;
		const onPress = (evt: PointerEvent) => {
			if (!((evt.target as Node | null)?.instanceOf(Element) && (evt.target as Element).closest('.menu'))) clickedAway = true;
		};
		doc.win.addEventListener('pointerdown', onPress, true);
		menu.onHide(() => {
			doc.win.removeEventListener('pointerdown', onPress, true);
			// After the menu's own choice has run: a dialog it opened has the focus by then.
			this.contentEl.win.setTimeout(() => {
				const active = doc.activeElement;
				if (chose()) return;
				if (active && active !== doc.body && (clickedAway || this.contentEl.contains(active))) return;
				if (doc.querySelector('.modal-container')) return;
				const now = this.movedRow?.from === key ? this.movedRow.to : key;
				this.contentEl.querySelector<HTMLElement>(`[data-focus="${CSS.escape(now)}"]`)?.focus({ preventScroll: true });
			}, 0);
		});
	}

	async onClose(): Promise<void> {
		this.resizeObserver?.disconnect();
		this.drag.cancel();
		this.contentEl.empty();
	}

	/** Redraws the view in the language just chosen, its tab's title included. */
	applyLanguage(): void {
		// Not in the API's types, but every leaf has it: it reads `getDisplayText` again.
		(this.leaf as WorkspaceLeaf & { updateHeader?: () => void }).updateHeader?.();
		this.render();
	}

	/** Obsidian's own resize signal: the only one a popout window gets, where the observer never fires. */
	onResize(): void {
		if (this.isHidden()) return;
		if (this.stale) this.render();
		else this.fitToPane();
	}

	/** Whether the view is out of sight: another tab of its sidebar is shown, the sidebar is collapsed, or a phone's drawer is closed. */
	private isHidden(): boolean {
		return !inSight(this.contentEl);
	}

	render(): void {
		// Nobody sees a hidden view, and it measures nothing, which would fold it to one week; it is
		// drawn when it is shown again (`onOpen`).
		if (this.isHidden()) {
			this.stale = true;
			return;
		}
		this.stale = false;
		const root = this.contentEl;
		// Read from the view before it goes: what has the focus, and the colors the new one is painted with.
		const focus = this.focused();
		this.plugin.holdRows();
		this.focusedOn = this.focusedRow();
		// Its Undo may be gone, as when a newer one has to go first: the focus then stays in the row.
		if (focus && this.focusedOn !== null && this.nextFocus.length === 0) this.nextFocus = [focus.key, `list:dismiss:${this.focusedOn}`];
		if (this.rowsDay !== this.selectedDay) {
			this.rowsDay = this.selectedDay;
			this.plugin.daySelected();
		}
		const scroll = this.scrolled();
		const surface = this.surface();
		const kinds = this.plugin.activeKinds();
		const paints = new Map(kinds.map((k) => [k.name, this.paint(kindColorCss(k.color))]));
		const accent = this.paint(null);
		const paint = (event: CalendarEvent) => paints.get(event.kind) ?? accent;
		const locale = this.plugin.dateLocale();
		const { settings } = this.plugin;
		const t = this.plugin.strings();
		root.empty();
		root.addClass('sidebar-calendar');
		// Read out in the plugin's language, which may not be Obsidian's.
		root.setAttr('lang', settings.settingsLanguage);
		if (surface) root.setCssProps({ '--sidebar-calendar-surface': surface });
		this.renderWarnings(root);
		const events = this.plugin.eventStore.getEvents();
		const visible = visibleEvents(events, settings);
		const dailyNotes = this.plugin.dailyNotes.isAvailable() ? this.plugin.dailyNotes : null;
		const openEvent = (event: CalendarEvent, evt: MouseEvent | KeyboardEvent) => void this.openEvent(event, evt);
		const eventMenu = (event: CalendarEvent, at: MouseEvent | { x: number; y: number }, overdue = false) => {
			const menu = new Menu();
			// An overdue to-do moved or recategorized from today's list leaves the calendar on today,
			// with the list where it was, for the next one: a notice says where it went instead, unless
			// the calendar shows that day.
			// Open note puts the focus in the note's editor, where it stays.
			let opened = false;
			this.plugin.addEntryItems(menu, event, (evt) => {
				opened = true;
				void this.openEvent(event, evt);
			}, { view: this, stays: overdue });
			const doc = this.contentEl.doc;
			const origin = ('preventDefault' in at ? (at.target as HTMLElement | null) : doc.activeElement?.instanceOf(HTMLElement) ? doc.activeElement : null)?.closest<HTMLElement>('[data-focus]');
			if (origin?.dataset.focus !== undefined) this.returnFocus(menu, origin.dataset.focus, () => opened);
			if ('preventDefault' in at) {
				at.preventDefault();
				menu.showAtMouseEvent(at);
			} else {
				menu.showAtPosition(at);
			}
		};
		const today = todayKey();
		const openTaskDays = new Set(events.filter((e) => e.task === 'open').map((e) => e.start));
		const noteMark = (day: DayKey): NoteMark => {
			if (!dailyNotes?.find(day)) return 'none';
			return openTaskDays.has(day) ? 'open-tasks' : 'note';
		};

		const fixed = fixedRows(settings);
		if (fixed !== this.fixedRows) {
			this.window = resizeWindow(this.window, this.selectedDay, this.fixedRows, fixed, settings.weekStart);
			this.fixedRows = fixed;
			// The pane is measured again for the whole month; a number of weeks never folds.
			this.compact = false;
		}
		const byWeek = this.byWeek();
		// Fewer lanes than set where `fitToPane` works them out: on a phone or tablet, and for a month
		// that would fold otherwise.
		this.lanes = Math.min(this.lanes, settings.maxLanes);
		// A changed week start would leave the window starting mid-week.
		this.window = restartWeeks(this.window, fixed === null && !this.compact, settings.weekStart);
		const { year, month } = windowMonth(this.window);
		// One or two rows leave a drag nowhere to go, so a drag under way gets the weeks after them
		// too; they open below the rows, which stay under the pointer.
		const weeks = windowWeeks({ ...this.window, rows: drawnRows(this.window, this.compact, this.dragging) });
		const shown = weeks.flat();
		const focusDay = [this.selectedDay, today, makeDayKey(year, month, 1)].find((day) => shown.includes(day)) ?? today;
		const monthEl = root.createDiv({ cls: 'sidebar-calendar__month' });
		if (this.monthEl) this.resizeObserver?.unobserve(this.monthEl);
		this.monthEl = monthEl;
		this.resizeObserver?.observe(monthEl);
		this.weeksEl = renderMonth(
			monthEl,
			{
				year,
				month,
				weeks,
				today,
				weekStart: settings.weekStart,
				locale,
				events: visible.grid,
				maxLanes: this.lanes,
				barStyle: settings.barStyle,
				paint,
				selectedDay: this.selectedDay,
				focusDay,
				noteMark,
				nav: byWeek ? t.week : t.month,
				strings: t,
			},
			{
				onPrev: () => this.step(-1),
				onNext: () => this.step(1),
				onToday: () => {
					this.goToToday(false);
				},
				// A click only selects: the editor stays on the note being read or written while days are
				// looked through, and the second click of a double-click is free to add an entry.
				onSelectDay: (day) => this.select(day),
				onOpenDay: (day, evt) => {
					this.select(day);
					this.openNote(evt);
				},
				onFocusDay: (day) => {
					this.window = windowShowing(this.window, this.shownRows(), day, byWeek, settings.weekStart);
					this.revealFocus = true;
					this.select(day);
				},
				onAddEntry: (day) => void this.plugin.promptEntry(day, day, this),
				onOpenEvent: openEvent,
				onEventMenu: eventMenu,
			},
			this.drag,
		);
		this.titles.prefill(this.weeksEl);

		if (this.tickedOn !== this.selectedDay) {
			this.ticked = [];
			this.tickedOn = this.selectedDay;
		}
		const overdue = settings.showOverdue && this.selectedDay === today
			? overdueEntries(events, today, this.allOverdue, this.ticked)
			: { shown: [], more: 0 };
		// With a single row nothing is folded; the next time there are several they start folded again.
		// Only the newest row shows, on every screen, so the day's own entries stay in sight; the rest are behind a button.
		const folded = 1;
		if (this.plugin.deletions.list().length <= folded) this.deletedOpen = false;
		const list = renderDayList(
			root,
			{
				day: this.selectedDay,
				note: dailyNotes === null ? null : dailyNotes.find(this.selectedDay) ? 'open' : 'create',
				events: sortEntries(eventsOnDay(visible.list, this.selectedDay), settings.listSort, kinds.map((k) => k.name)),
				sort: settings.listSort,
				showDone: settings.showDone,
				overdue: overdue.shown,
				moreOverdue: overdue.more,
				deleted: this.undoRows(),
				cannotAdd: this.plugin.cannotAdd(),
				touch: Platform.isMobile,
				foldDeleted: folded,
				deletedOpen: this.deletedOpen,
				strings: DAY_LIST_STRINGS[settings.settingsLanguage],
				locale,
				paint,
			},
			{
				onOpenNote: (evt) => this.openNote(evt),
				onOpenEvent: openEvent,
				onEventMenu: eventMenu,
				onToggleTask: (event, done, late) => void (late ? this.tickOverdue(event, done) : this.plugin.setEntryTask(event, done)),
				// The list is what a thumb scrolls on a phone, so picking a row up takes a longer hold.
				onStartMove: (event, evt, onMenu) => this.drag.startMove(event, evt, onMenu, LIST_HOLD_MS),
				onMoveToToday: (event) => void this.plugin.moveEntry(event, today, { view: this }),
				onUndoDelete: (id) => void this.plugin.undoDelete(id),
				onDismissDeleted: (id) => {
					// On to the row that takes its place, the next older one, or else the one before it.
					const rows = this.plugin.deletions.list();
					const at = rows.findIndex((row) => row.id === id);
					this.focusAfterRow((rows[at + 1] ?? rows[at - 1])?.id);
					this.plugin.dismissDeleted(id);
				},
				onCopyDeleted: (id) => void this.plugin.copyDeleted(id),
				onSortMenu: (menu) => {
					setMenuLang(menu, settings.settingsLanguage);
					this.returnFocus(menu, 'list:sort');
				},
				onToggleDeleted: (open) => {
					this.deletedOpen = open;
					this.nextFocus = ['list:deleted-more'];
					this.render();
				},
				onShowAllOverdue: () => {
					this.allOverdue = true;
					// The focus goes on to the first row it brings.
					const first = overdueEntries(events, today, true, this.ticked).shown[overdue.shown.length];
					if (first) this.nextFocus = [`entry:${first.id}`];
					this.render();
				},
				onSort: (sort) => {
					settings.listSort = sort;
					void this.plugin.persistSettings();
					this.plugin.refreshViews();
				},
				onShowDone: (showDone) => {
					settings.showDone = showDone;
					void this.plugin.persistSettings();
					this.plugin.refreshViews();
				},
			},
		);

		// Only for a day the calendar reads nothing on: done entries hidden by the filter are the person's choice.
		const unreadable = this.plugin.cannotAdd() === null && eventsOnDay(events, this.selectedDay).length === 0 ? dailyNotes?.find(this.selectedDay) : null;
		this.unread = unreadable ? { file: unreadable, items: this.unread?.file === unreadable ? this.unread.items : null } : null;
		this.showUnread();
		void this.checkUnread();

		this.weeksEl.addEventListener('wheel', (evt) => this.onWeeksWheel(evt), { passive: false });
		// Before the focus, which the arrow keys may have moved to a day it must scroll into sight.
		root.scrollTop = scroll.pane;
		if (scroll.day === this.selectedDay) list.scrollTop = scroll.list;
		this.listDay = this.selectedDay;
		this.restoreFocus(focus);
		this.links.refresh();
		this.fitToPane();
	}

	/**
	 * How far the pane and the day list (which scrolls on its own under weeks that stay put) are
	 * scrolled, and the day the list is about. A render rebuilds both; a check, a move or a sync
	 * must leave the same rows under the pointer, so the next click lands where the user aims.
	 */
	private scrolled(): { pane: number; list: number; day: DayKey | null } {
		const list = this.contentEl.querySelector<HTMLElement>('.sidebar-calendar__day-list');
		return { pane: this.contentEl.scrollTop, list: list?.scrollTop ?? 0, day: this.listDay };
	}

	/** Selects today and shows it, as the Today button does; `focus` also gives it the keyboard focus. */
	goToToday(focus: boolean): void {
		this.selectedDay = todayKey();
		this.window = this.windowOf(this.selectedDay);
		this.revealFocus = focus;
		this.render();
		if (focus) this.tabStop()?.focus();
		this.sayShown();
	}

	/** Gives the selected day the keyboard focus, in a window of its own too, showing its week if other weeks are shown. */
	focusSelected(): void {
		this.window = windowShowing(this.window, this.shownRows(), this.selectedDay, this.byWeek(), this.plugin.settings.weekStart);
		this.render();
		this.contentEl.win.focus();
		this.tabStop()?.focus();
	}

	/**
	 * Shows the month, or the week, before (-1) or after (1), as the header's arrows do. A view of a
	 * few weeks steps a week, or the weeks between a month's first rows would be out of reach.
	 */
	step(direction: -1 | 1): void {
		if (this.byWeek()) this.slideWeeks(direction);
		else this.stepMonth(direction);
		this.sayShown();
	}

	/** Has a screen reader told what a header button brought into view: the month, or the days of the weeks shown. */
	private sayShown(): void {
		const locale = this.plugin.dateLocale();
		const { year, month } = windowMonth(this.window);
		const days = windowWeeks({ ...this.window, rows: this.shownRows() }).flat();
		const [first, last] = [days[0], days[days.length - 1]];
		const shown = this.byWeek() && first !== undefined && last !== undefined ? formatRange(first, last, locale) : formatMonthLong(year, month, locale);
		this.plugin.speaker.say(shown, 'shown');
	}

	/** The day selected, which the commands for the selected day act on. */
	selected(): DayKey {
		return this.selectedDay;
	}

	/**
	 * Selects `day` and brings its week into view, so the list shows what was just added or moved
	 * there; a drop or a dialog does not leave the entry out of sight.
	 */
	showDay(day: DayKey): void {
		this.window = windowShowing(this.window, this.shownRows(), day, this.byWeek(), this.plugin.settings.weekStart);
		this.select(day);
	}

	/**
	 * Whether the view is in sight with a day from `start` to `end` selected among the rows shown,
	 * so its list shows an entry on those days.
	 */
	shows(start: DayKey, end: DayKey): boolean {
		const day = this.selectedDay;
		return start <= day && day <= end && this.showsAny(day, day);
	}

	/** Whether the view is in sight with a day from `start` to `end` among the rows shown, where its bar or its day's mark is seen. */
	showsAny(start: DayKey, end: DayKey): boolean {
		return !this.isHidden() && windowWeeks({ ...this.window, rows: this.shownRows() }).flat().some((day) => start <= day && day <= end);
	}

	/**
	 * Checks or unchecks a to-do of the Overdue group. Done, it stays there, struck through, until
	 * another day is selected, so a slip can be taken back where it was made; a screen reader is told.
	 */
	async tickOverdue(entry: EntryRef, done: boolean): Promise<void> {
		const before = sameTodo(this.ticked, entry);
		this.ticked = this.ticked.filter((other) => other !== before);
		if (done) this.ticked.push(entry);
		let written = false;
		await this.plugin.setEntryTask(entry, done, () => {
			written = true;
			const m = this.plugin.messages();
			this.plugin.speaker.say(done ? m.tickedOverdue(entry.title) : m.untickedOverdue(entry.title), `tick:${entry.path}:${entry.line}`);
		});
		if (!written) this.ticked = this.ticked.filter((other) => other !== entry);
	}

	/** The note `path` changed, perhaps without any entry changing, which draws nothing again. */
	recheckUnread(path: string): void {
		if (this.unread?.file.path === path) void this.checkUnread();
	}

	/** Reads which items of the empty day's note are not read, and says so under the hint. */
	private async checkUnread(): Promise<void> {
		const { unread } = this;
		if (!unread) return;
		const items = await this.plugin.unreadIn(unread.file);
		// Another day, or a later draw of this one, has its own check.
		if (this.unread !== unread || JSON.stringify(unread.items) === JSON.stringify(items)) return;
		unread.items = items;
		this.showUnread();
	}

	/** Puts the line about the items not read under the empty day's hint, or takes it away. */
	private showUnread(): void {
		this.contentEl.querySelector('.sidebar-calendar__day-list-unread')?.remove();
		const items = this.unread?.items ?? null;
		const hint = this.contentEl.querySelector<HTMLElement>('.sidebar-calendar__day-list-empty');
		if (items === null || !hint) return;
		const { settingsLanguage, plainItems } = this.plugin.settings;
		const words = DAY_LIST_STRINGS[settingsLanguage];
		const text = items === 'plain'
			? words.unreadPlain(SETTINGS_STRINGS[settingsLanguage].plainItems)
			: items !== 'outside' ? words.unreadHeading(items.heading, items.kind)
			: words.unreadOutside(`# ${this.plugin.activeKinds()[0]?.name ?? ''}`, !plainItems);
		hint.createDiv({ cls: 'sidebar-calendar__day-list-unread', text });
	}

	/** Makes `day` the one the list is about. */
	private select(day: DayKey): void {
		this.selectedDay = day;
		this.allOverdue = false;
		this.render();
	}

	/** Opens the selected day's note, made first when it has none, where `evt` asks (see `noteLeaf`). */
	private openNote(evt: MouseEvent | KeyboardEvent): void {
		void this.plugin.openDayNote(this.selectedDay, Keymap.isModEvent(evt), this.leaf);
	}

	/** Whether the view moves by weeks: the one-week view, or a number of weeks set for this device. */
	private byWeek(): boolean {
		return this.compact || this.fixedRows !== null;
	}

	/**
	 * What has the keyboard focus in the view, as its `data-focus` key and its place among the
	 * controls of its kind, so a render can give it back.
	 */
	private focused(): { key: string; index: number; title: string | null } | null {
		const el = this.contentEl.ownerDocument.activeElement;
		if (!el?.instanceOf(HTMLElement) || !this.contentEl.contains(el) || el.dataset.focus === undefined) return null;
		const key = el.dataset.focus;
		return { key, index: this.focusables(focusKind(key)).indexOf(el), title: rowTitle(el) };
	}

	private focusables(kind: string): HTMLElement[] {
		return Array.from(this.contentEl.querySelectorAll<HTMLElement>(`[data-focus^="${kind}"]`));
	}

	/** The grid's one stop for the Tab key; the arrows move on from it. */
	private tabStop(): HTMLElement | null {
		return this.contentEl.querySelector<HTMLElement>('.sidebar-calendar__day[tabindex="0"]');
	}

	/** The Undo row that holds the keyboard focus, by its record; null when none does. */
	focusedRow(): number | null {
		const el = this.contentEl.ownerDocument.activeElement;
		const row = el !== null && this.contentEl.contains(el) ? el.closest<HTMLElement>('.sidebar-calendar__day-list-undo') : null;
		return row?.dataset.undo === undefined ? null : Number(row.dataset.undo);
	}

	/**
	 * Gives the keyboard focus back after a render rebuilt the view: to the same control, or for a
	 * row that left the list, the row now in its place. The days have one stop, which the arrow keys
	 * moved to the day they went to; only then is it scrolled into sight.
	 */
	private restoreFocus(focus: { key: string; index: number; title: string | null } | null): void {
		const reveal = this.revealFocus;
		const next = this.nextFocus;
		this.revealFocus = false;
		this.nextFocus = [];
		if (!focus) return;
		const asked = next.map((key) => this.focusable(key)).find((el) => el !== null);
		const same = this.focusables(focusKind(focus.key));
		const el = asked ?? this.sameRow(focus) ?? this.focusable(focus.key) ?? same[Math.min(focus.index, same.length - 1)] ?? this.tabStop();
		el?.focus({ preventScroll: !reveal });
	}

	/**
	 * The row of the entry that had the focus, when a line put in above it gave its key to another: the
	 * one row of its note with its title. Null when its key still names it, or that is not certain.
	 */
	private sameRow({ key, title }: { key: string; title: string | null }): HTMLElement | null {
		const at = this.focusable(key);
		if (title === null || (at && rowTitle(at) === title)) return null;
		const note = key.slice(0, key.lastIndexOf(':') + 1);
		const rows = this.focusables(note).filter((el) => rowTitle(el) === title);
		return rows.length === 1 ? (rows[0] ?? null) : null;
	}

	/**
	 * An edit gave the entry on the row `from` the id `to`: the focus goes along when it is on a row
	 * now, or comes back to that one when the menu or dialog the edit was made from has closed.
	 */
	focusMoved(from: string, to: string): void {
		this.movedRow = { from: `entry:${from}`, to: `entry:${to}` };
		if (this.focused()?.key.startsWith('entry:')) this.nextFocus = [`entry:${to}`];
	}

	/** The control `key` names, or for a kind such as `entry:` the first of them; for a day the grid's one stop. */
	private focusable(key: string): HTMLElement | null {
		if (key.startsWith('day:')) return this.tabStop();
		return this.focusables(key).find((el) => key.endsWith(':') || el.dataset.focus === key) ?? null;
	}

	/**
	 * After an Undo here, the focus goes to the row of the entry that is back, `id`. Its day may not be
	 * the one selected, which stays: then it goes where it would after a dismiss.
	 */
	focusRestored(id: string): void {
		if (this.focused() === null) return;
		this.focusAfterRow(this.plugin.deletions.list()[0]?.id);
		this.nextFocus.unshift(`entry:${id}`);
	}

	/**
	 * After an Undo row left, the focus goes to the row `next`, on its first button, so that Enter pressed
	 * once more never drops a deletion unread; without one, to the first entry, or else the day.
	 */
	private focusAfterRow(next: number | undefined): void {
		this.revealFocus = true;
		this.nextFocus = [...(next === undefined ? [] : [`list:undo:${next}`, `list:copy:${next}`]), 'entry:', 'day:'];
	}

	/** The CSS properties a kind's color paints a bar or a row with; null is the theme accent. */
	private paint(color: string | null): KindPaint {
		const text = this.barText(color);
		return color === null ? { '--sidebar-calendar-bar-text': text } : { '--sidebar-calendar-bar-color': color, '--sidebar-calendar-bar-text': text };
	}

	/**
	 * The text color for bars of `color` (null: the accent) in the theme shown now, worked out once
	 * per color until the theme changes; see `barTextColor`.
	 */
	private barText(color: string | null): string {
		const known = this.barTexts.get(color ?? '');
		if (known !== undefined) return known;
		// Painted as a bar is, so the theme's colors resolve as they do there.
		const probe = this.contentEl.createDiv({ cls: 'sidebar-calendar__color-probe' });
		if (color !== null) probe.setCssProps({ '--sidebar-calendar-bar-color': color });
		const style = probe.win.getComputedStyle(probe);
		// Unpainted, the plugin's stylesheet is not applied yet; the next render asks again.
		const painted = !isTransparent(style.backgroundColor);
		const bar = painted ? this.toRgb(style.backgroundColor) : null;
		const text = bar === null ? BAR_TEXT.theme : BAR_TEXT[barTextColor(bar, this.toRgb(style.color))];
		probe.remove();
		if (bar !== null) this.barTexts.set(color ?? '', text);
		return text;
	}

	/** A computed color as sRGB channels, drawn on a canvas, which reads any color syntax the browser knows. */
	private toRgb(css: string): Rgb | null {
		this.canvas ??= this.contentEl.doc.createElement('canvas').getContext('2d', { willReadFrequently: true });
		const ctx = this.canvas;
		if (!ctx) return null;
		ctx.clearRect(0, 0, 1, 1);
		ctx.fillStyle = css;
		ctx.fillRect(0, 0, 1, 1);
		const [r = 0, g = 0, b = 0] = ctx.getImageData(0, 0, 1, 1).data;
		return [r, g, b];
	}

	/**
	 * The color behind the view, for its sticky header to cover what scrolls under it: the
	 * sidebar's, a phone's drawer's or a tab's in the main area, as the theme paints it.
	 */
	private surface(): string | null {
		for (let el = this.contentEl.parentElement; el; el = el.parentElement) {
			const color = el.win.getComputedStyle(el).backgroundColor;
			if (!isTransparent(color)) return color;
		}
		return null;
	}

	/**
	 * The rows of the deletions and moves kept, newest first. Under one of its own days a row is
	 * shorter, to leave room for the day's entries; that day stays in its name for a screen reader.
	 */
	private undoRows(): UndoRow[] {
		const { deletions, settings } = this.plugin;
		const words = DAY_LIST_STRINGS[settings.settingsLanguage];
		const states = deletions.states();
		const first = deletions.undoFirst();
		const rows = deletions.list();
		return rows.map(({ id, title, day, target }) => {
			const next = first.get(id);
			const label = this.plugin.undoRowLabel(title, day, target);
			const from = this.plugin.shortDays(day, day);
			const to = target ? this.plugin.shortDays(target.start, target.end) : '';
			return {
				id,
				text: target ? words.movedTitle(title) : day === this.selectedDay ? words.deletedHere(title) : label,
				days: !target ? null : day === this.selectedDay ? words.movedTo(to) : target.start === this.selectedDay ? words.movedHere(from) : words.movedDays(from, to),
				label,
				undoLabel: target ? words.undoMoveLabel(title) : words.undoLabel(title),
				dismissLabel: words.dismissLabel(title),
				copyLabel: words.copyLinesLabel(title),
				state: states.get(id) ?? 'changed',
				moved: target !== null,
				trouble: deletions.trouble(id),
				first: next ? { title: next.title, seen: rows.includes(next) } : null,
				held: this.focusedOn === id,
			};
		});
	}

	/**
	 * Says what in the core Daily notes settings keeps the calendar from reading notes (the plugin
	 * off, a folder or template that is not where the settings say, notes named in another format),
	 * and which notes could not be read, since otherwise it would just look empty. It can be folded to its title, and it does not count
	 * toward the one-week view: the month stays whole while the user works out the warning.
	 */
	private renderWarnings(root: HTMLElement): void {
		const { plugin } = this;
		const t = WARNING_STRINGS[plugin.settings.settingsLanguage];
		const ofSettings = dailyNotesWarnings(plugin.template, plugin.dailyNotes.issues(), t, { template: true, localeFormat: false });
		const unreadable = unreadableWarning(plugin.eventStore.unreadableNotes(), t);
		const warnings = unreadable === null ? ofSettings : [...ofSettings, unreadable];
		const heading = ofSettings.length > 0 ? t.heading : t.notesHeading;
		if (warnings.length === 0) return;
		const callout = root.createEl('details', { cls: 'callout sidebar-calendar__warning', attr: { 'data-callout': 'warning' } });
		callout.open = this.warningsOpen;
		const title = callout.createEl('summary', { cls: 'callout-title' });
		title.createDiv({ cls: 'callout-title-inner', text: warnings.length === 1 ? heading : `${heading} (${warnings.length})` });
		const fold = title.createDiv({ cls: 'callout-fold' });
		setIcon(fold, 'chevron-down');
		fold.toggleClass('is-collapsed', !callout.open);
		callout.addEventListener('toggle', () => {
			this.warningsOpen = callout.open;
			fold.toggleClass('is-collapsed', !callout.open);
		});
		const content = callout.createDiv({ cls: 'callout-content' });
		for (const warning of warnings) content.createEl('p', { text: warning });
		// Each of the others is fixed in the core plugin's settings, or by turning it on in Core plugins.
		if (ofSettings.length === 0) return;
		const s = SETTINGS_STRINGS[plugin.settings.settingsLanguage];
		const [tab, label] = plugin.template.status === 'off' ? ['plugins', s.openCorePlugins] : ['daily-notes', s.openDailyNotesSettings];
		if (canOpenSettingsTab(this.app, tab)) {
			const button = content.createEl('button', { text: label, attr: { 'data-focus': 'warning:settings' } });
			button.addEventListener('click', () => showSettingsTab(this.app, tab));
		}
		const template = lacksHeadings(plugin.template) ? this.app.vault.getFileByPath(plugin.template.path) : null;
		if (template) {
			const button = content.createEl('button', { cls: 'mod-cta', text: s.openTemplate, attr: { 'data-focus': 'warning:template' } });
			button.addEventListener('click', (evt) => void plugin.openNote(template, Keymap.isModEvent(evt), this.leaf));
		}
	}

	/**
	 * Fits the weeks and the list to the pane (see `fitPane`): on a phone or tablet the rows give up
	 * bar lanes first; the whole month shows only its top row when even then the list would get less
	 * than its start; and with room for the list to scroll on its own, the weeks stay put above it
	 * (`is-fixed-weeks`), otherwise the whole pane scrolls down to it. The decision counts the rows
	 * `fitRows` gives, however many are drawn, so showing one row never flips it back, a window slid
	 * into a longer month keeps fitting, and a week stepped into a month that fits brings that whole
	 * month back. A narrow pane gets shorter names in the header and over the weekdays (`is-narrow`).
	 * When the weeks stay as they are, the titles are fitted to the bars' widths now.
	 */
	private fitToPane(): void {
		this.contentEl.toggleClass('is-narrow', this.contentEl.clientWidth < NARROW_PX);
		const fit = this.measureFit();
		if (fit === null) return;
		this.contentEl.toggleClass('is-fixed-weeks', fit.pinned);
		this.contentEl.toggleClass('is-compact', fit.compact);
		const relaid = fit.lanes !== this.lanes;
		this.lanes = fit.lanes;
		if (fit.compact === this.compact) {
			if (relaid) this.render();
			else this.fitTitles();
			return;
		}
		this.compact = fit.compact;
		const { weekStart } = this.plugin.settings;
		const selectedRow = startOfWeek(this.selectedDay, weekStart);
		if (fit.compact) {
			// The single row shown is the selected day's week when that week is in the window.
			if (windowWeeks(this.window).some((w) => w[0] === selectedRow)) this.window = { ...this.window, top: selectedRow };
		} else {
			// Back to all rows: the whole month the one row was in.
			const { year, month } = windowMonth(this.window);
			this.window = monthWindow(year, month, weekStart);
		}
		this.render();
	}

	/**
	 * `fitPane` for the rows as drawn now: the number of weeks set, or for the whole month the rows
	 * `fitRows` gives. A row's lanes are read from its grid: its date numbers, a track per lane, then
	 * the "+N" line. Null when it cannot tell.
	 */
	private measureFit(): PaneFit | null {
		const weeks = this.weeksEl;
		const month = weeks?.parentElement;
		const row = weeks?.querySelector<HTMLElement>('.sidebar-calendar__week');
		if (!weeks || !month || !row) return null;
		const { settings } = this.plugin;
		const rows = this.fixedRows ?? fitRows(this.window, this.compact, settings.weekStart);
		const tracks = row.win.getComputedStyle(row).gridTemplateRows.split(' ').map((track) => parseFloat(track));
		const lane = this.lanes > 0 ? (tracks[1] ?? 0) : 0;
		const height = (el: HTMLElement) => el.getBoundingClientRect().height;
		return fitPane(
			{
				pane: this.contentEl.clientHeight,
				header: height(month) - height(weeks),
				above: this.contentEl.querySelector<HTMLElement>('.sidebar-calendar__warning')?.offsetHeight ?? 0,
				fixed: height(row) - this.lanes * (Number.isFinite(lane) ? lane : 0),
				lane: Number.isFinite(lane) ? lane : 0,
			},
			rows,
			this.fixedRows === null,
			settings.maxLanes,
			Platform.isMobile,
		);
	}

	/**
	 * Lets the title of an entry over several week rows read on from row to row, at the bars'
	 * widths now: after each render, and whenever the pane's width or the font changes.
	 */
	private fitTitles(): void {
		if (this.weeksEl && !this.isHidden()) this.titles.fit(this.weeksEl);
	}

	/** Rows shown when no drag is under way: one in the one-week view, else all of the window's. */
	private shownRows(): number {
		return drawnRows(this.window, this.compact, false);
	}

	/**
	 * Wheeling over the calendar slides the window a week at a time (see `createWheelSteps`), also while
	 * an entry is being dragged, so the next month's first weeks come in under the current month's last.
	 */
	private onWeeksWheel(evt: WheelEvent): void {
		if (evt.deltaY === 0 || evt.ctrlKey) return;
		evt.preventDefault();
		const weeks = this.wheelSteps(evt);
		if (weeks !== 0) this.slideWeeks(weeks);
	}

	private slideWeeks(weeks: number): void {
		this.window = slideWindow(this.window, weeks);
		this.render();
	}

	/** The window showing `day`: see `windowOf`. */
	private windowOf(day: DayKey): WeekWindow {
		return windowOf(day, this.fixedRows, this.compact, this.plugin.settings.weekStart);
	}

	/** Called when the date rolls over. Follows today if the user was looking at it. */
	onDayChanged(previous: DayKey, today: DayKey): void {
		if (this.selectedDay === previous) {
			this.selectedDay = today;
			const shown = windowWeeks(this.window).flat();
			if (shown.includes(previous) && !shown.includes(today)) this.window = this.windowOf(today);
		}
		this.render();
	}

	private async openEvent(event: CalendarEvent, evt: MouseEvent | KeyboardEvent): Promise<void> {
		const file = this.app.vault.getFileByPath(event.path);
		if (!file) return;
		await this.plugin.openNote(file, Keymap.isModEvent(evt), this.leaf, { eState: { line: event.line } });
	}

	private stepMonth(months: number): void {
		this.window = shiftMonth(this.window, months, this.plugin.settings.weekStart);
		this.render();
	}
}

/**
 * The number of weeks set for this kind of device, or null for the whole month. A phone has its
 * own setting, since its pane is much shorter than a desktop's or a tablet's sidebar.
 */
function fixedRows(settings: SidebarCalendarSettings): number | null {
	const weeks = Platform.isPhone ? settings.phoneWeeksShown : settings.weeksShown;
	return weeks === 'month' ? null : weeks;
}

/** The title an entry's row shows; null for any other control. */
function rowTitle(el: HTMLElement): string | null {
	return el.querySelector('.sidebar-calendar__event-title')?.textContent ?? null;
}

/** The kind of control a `data-focus` key names: `day:`, `entry:`, `nav:` and so on. */
function focusKind(key: string): string {
	return key.slice(0, key.indexOf(':') + 1);
}

/** Obsidian sets moment's locale to the app language. */
export function appLocale(): string {
	const locale = moment.locale();
	try {
		return Intl.DateTimeFormat.supportedLocalesOf(locale).length > 0 ? locale : 'en';
	} catch {
		return 'en';
	}
}
