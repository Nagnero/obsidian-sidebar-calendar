import { ItemView, Keymap, Menu, moment, Notice, Platform, setIcon, TFile, WorkspaceLeaf } from 'obsidian';
import { VIEW_TYPE_SIDEBAR_CALENDAR } from '../constants';
import { addDays, DayKey, todayKey } from '../date/dayKey';
import {
	DRAG_ROWS,
	drawnRows,
	monthWindow,
	resizeWindow,
	revealDay,
	shiftMonth,
	slideWindow,
	startOfWeek,
	tooShortFor,
	WeekWindow,
	windowMonth,
	windowOf,
	windowWeeks,
} from '../date/weekWindow';
import { eventsOnDay } from '../layout/weekLayout';
import type { TemplateHeadings } from '../data/DailyNotes';
import { DAY_LIST_STRINGS, dailyNotesWarnings, MessageStrings, WARNING_STRINGS } from '../i18n';
import { kindColorCss } from '../kindColor';
import { rangeToken } from '../data/parseSchedule';
import { sortEntries } from '../data/sortEntries';
import { overdueEntries, visibleEvents } from '../data/visibleEvents';
import type SidebarCalendarPlugin from '../main';
import type { SidebarCalendarSettings } from '../settingsData';
import type { CalendarEvent } from '../types';
import { AddEntryModal } from './AddEntryModal';
import { createDayDrag, DayDrag } from './dayDrag';
import { renderDayList } from './renderDayList';
import { formatRange, NoteMark, renderMonth } from './renderMonth';

/** Below this much room for the day list, the calendar shows one week and the list scrolls on its own. */
const MIN_LIST_HEIGHT = 200;
/** Wheel distance in pixels that slides the calendar one week. A mouse wheel notch is about 100. */
const WHEEL_STEP_PX = 50;
/** A pause this long between wheel events drops distance left over from the last scroll. */
const WHEEL_IDLE_MS = 300;

export class CalendarView extends ItemView {
	private plugin: SidebarCalendarPlugin;
	/**
	 * The weeks in view: a month's own rows, or the number of weeks set for this device. The wheel
	 * slides it a week at a time, and its top row names the month in the header.
	 */
	private window: WeekWindow;
	/** The number of weeks set for this device when `window` was made, or null for the whole month. */
	private fixedRows: number | null;
	private selectedDay: DayKey;
	/**
	 * The pane is too short for the month: only the window's top row shows, and the list scrolls on
	 * its own. A number of weeks set in the settings never folds like this.
	 */
	private compact = false;
	private weeksEl: HTMLElement | null = null;
	/** The month as last drawn, watched for its rows' heights (see `onOpen`). */
	private monthEl: HTMLElement | null = null;
	/** A render was skipped while the view was hidden; the next sight of it draws it. */
	private stale = false;
	/** The user asked to see every overdue to-do, not only the most recent ones. */
	private allOverdue = false;
	private wheelDistance = 0;
	private lastWheel = -Infinity;
	/** The window when the current drag began, shown again if the drag ends without doing anything. */
	private windowAtDragStart: WeekWindow | null = null;
	private resizeObserver: ResizeObserver | null = null;
	/** Lives across renders, so an entry being dragged can be carried into another month. */
	private drag: DayDrag;
	/** Whether the warnings callout is expanded; kept across renders, which rebuild it. */
	private warningsOpen = true;
	/** Whether a drag is under way; see `DRAG_ROWS`. */
	private dragging = false;

	constructor(leaf: WorkspaceLeaf, plugin: SidebarCalendarPlugin) {
		super(leaf);
		this.plugin = plugin;
		this.drag = createDayDrag({
			onSelect: (start, end) => void this.promptEntry(start, end),
			onResize: (event, end) => void this.plugin.setEntryEnd(event, end),
			onMove: (event, start) => void this.plugin.moveEntry(event, start),
			describe: (start, end) => formatRange(start, end, this.plugin.dateLocale()),
			onEdge: (direction) => this.slideWeeks(direction),
			onBegin: () => {
				this.windowAtDragStart = this.window;
			},
			onSpread: () => {
				this.dragging = true;
				if (this.shownRows() < DRAG_ROWS) this.render();
			},
			onEnd: (acted, dropDay) => {
				const before = this.windowAtDragStart;
				const spread = this.dragging && this.shownRows() < DRAG_ROWS;
				this.windowAtDragStart = null;
				this.dragging = false;
				const moved = !acted && before !== null && before.top !== this.window.top;
				if (moved) this.window = before;
				// The rows left must hold the day the entry went to, or it would vanish from view.
				if (spread && dropDay !== null) {
					this.window = revealDay(this.window, this.shownRows(), dropDay, this.plugin.settings.weekStart);
					this.selectedDay = dropDay;
				}
				if (moved || spread) this.render();
			},
		});
		this.selectedDay = todayKey();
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
		this.render();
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

	/** Whether the view is out of sight: another tab of its sidebar is shown, or the sidebar is collapsed. */
	private isHidden(): boolean {
		const el = this.contentEl;
		return !el.isShown() || el.clientHeight === 0 || el.clientWidth === 0;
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
		root.empty();
		root.addClass('sidebar-calendar');

		const kinds = this.plugin.activeKinds();
		const colors = new Map(kinds.map((k) => [k.name, kindColorCss(k.color)]));
		const colorFor = (event: CalendarEvent) => colors.get(event.kind) ?? null;
		const locale = this.plugin.dateLocale();
		const { settings } = this.plugin;
		const t = this.plugin.strings();
		this.renderWarnings(root);
		const events = this.plugin.eventStore.getEvents();
		const visible = visibleEvents(events, settings);
		const dailyNotes = this.plugin.dailyNotes.isAvailable() ? this.plugin.dailyNotes : null;
		const openEvent = (event: CalendarEvent, evt: MouseEvent) => void this.openEvent(event, evt);
		const eventMenu = (event: CalendarEvent, evt: MouseEvent) => {
			evt.preventDefault();
			const menu = new Menu();
			this.plugin.addEntryItems(menu, event, (at) => void this.openEvent(event, at));
			menu.showAtMouseEvent(evt);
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
		const byWeek = this.compact || fixed !== null;
		// A changed week start would leave the window starting mid-week.
		this.window = { ...this.window, top: startOfWeek(this.window.top, settings.weekStart) };
		const { year, month } = windowMonth(this.window);
		// One or two rows leave a drag nowhere to go, so a drag under way gets the weeks after them
		// too; they open below the rows, which stay under the pointer.
		const weeks = windowWeeks({ ...this.window, rows: drawnRows(this.window, this.compact, this.dragging) });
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
				maxLanes: settings.maxLanes,
				barStyle: settings.barStyle,
				colorFor,
				selectedDay: this.selectedDay,
				noteMark,
				nav: byWeek ? t.week : t.month,
			},
			{
				// A view of a few weeks steps a week, or the weeks between a month's first rows are out of reach.
				onPrev: () => (byWeek ? this.slideWeeks(-1) : this.stepMonth(-1)),
				onNext: () => (byWeek ? this.slideWeeks(1) : this.stepMonth(1)),
				onToday: () => {
					this.selectedDay = todayKey();
					this.window = this.windowOf(this.selectedDay);
					this.render();
				},
				onSelectDay: (day, evt) => {
					this.selectedDay = day;
					this.allOverdue = false;
					this.render();
					// Like the Calendar plugin, a click opens that day's note, but only one that
					// already exists; a note is created by adding an entry to its day.
					const note = dailyNotes?.find(day);
					if (note) void this.app.workspace.getLeaf(Keymap.isModEvent(evt) !== false).openFile(note);
				},
				onOpenEvent: openEvent,
				onEventMenu: eventMenu,
			},
			this.drag,
		);

		const overdue = settings.showOverdue && this.selectedDay === today
			? overdueEntries(events, today, this.allOverdue)
			: { shown: [], more: 0 };
		renderDayList(
			root,
			{
				day: this.selectedDay,
				events: sortEntries(eventsOnDay(visible.list, this.selectedDay), settings.listSort, kinds.map((k) => k.name)),
				sort: settings.listSort,
				showDone: settings.showDone,
				overdue: overdue.shown,
				moreOverdue: overdue.more,
				touch: Platform.isMobile,
				strings: DAY_LIST_STRINGS[settings.settingsLanguage],
				locale,
				colorFor,
			},
			{
				onOpenEvent: openEvent,
				onEventMenu: eventMenu,
				onToggleTask: (event, done) => void this.plugin.setEntryTask(event, done),
				onStartMove: this.drag.startMove,
				onMoveToToday: (event) => void this.plugin.moveEntry(event, today),
				onShowAllOverdue: () => {
					this.allOverdue = true;
					this.render();
				},
				onSort: (sort) => {
					settings.listSort = sort;
					void this.plugin.saveData(settings);
					this.plugin.refreshViews();
				},
				onShowDone: (showDone) => {
					settings.showDone = showDone;
					void this.plugin.saveData(settings);
					this.plugin.refreshViews();
				},
			},
		);

		this.weeksEl.addEventListener('wheel', (evt) => this.onWeeksWheel(evt), { passive: false });
		this.fitToPane();
	}

	/**
	 * Says what in the core Daily notes settings keeps the calendar from reading notes (the plugin
	 * off, a folder or template that is not where the settings say, notes named in another format),
	 * since otherwise it would just look empty. It can be folded to its title, and it does not count
	 * toward the one-week view: the month stays whole while the user works out the warning.
	 */
	private renderWarnings(root: HTMLElement): void {
		const { plugin } = this;
		const t = WARNING_STRINGS[plugin.settings.settingsLanguage];
		const warnings = dailyNotesWarnings(plugin.template, plugin.dailyNotes.issues(), t, { template: true, localeFormat: false });
		if (warnings.length === 0) return;
		const callout = root.createEl('details', { cls: 'callout sidebar-calendar__warning', attr: { 'data-callout': 'warning' } });
		callout.open = this.warningsOpen;
		const title = callout.createEl('summary', { cls: 'callout-title' });
		title.createDiv({ cls: 'callout-title-inner', text: warnings.length === 1 ? t.heading : `${t.heading} (${warnings.length})` });
		const fold = title.createDiv({ cls: 'callout-fold' });
		setIcon(fold, 'chevron-down');
		fold.toggleClass('is-collapsed', !callout.open);
		callout.addEventListener('toggle', () => {
			this.warningsOpen = callout.open;
			fold.toggleClass('is-collapsed', !callout.open);
		});
		const content = callout.createDiv({ cls: 'callout-content' });
		for (const warning of warnings) content.createEl('p', { text: warning });
	}

	/**
	 * Shows only the window's top row when all of a month's rows would leave the day list too little
	 * room. The decision uses the window's full height, so showing one row never flips it back. A
	 * warning above the month is left out, so it scrolls with the view rather than hiding most of the
	 * month. A number of weeks set in the settings always shows whole: the list under it scrolls on
	 * its own when it gets that room, and otherwise the whole pane scrolls down to it.
	 */
	private fitToPane(): void {
		const short = this.tooShort();
		if (short === null) return;
		this.contentEl.toggleClass('is-fixed-weeks', this.fixedRows !== null && !short);
		const compact = this.fixedRows === null && short;
		this.contentEl.toggleClass('is-compact', compact);
		if (compact === this.compact) return;
		this.compact = compact;
		const { weekStart } = this.plugin.settings;
		const selectedRow = startOfWeek(this.selectedDay, weekStart);
		if (compact) {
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
	 * Whether the pane is too short for all of the window's rows and some room for the day list, or
	 * null when it cannot tell (see `tooShortFor`).
	 */
	private tooShort(): boolean | null {
		const weeks = this.weeksEl;
		const month = weeks?.parentElement;
		const row = weeks?.querySelector<HTMLElement>('.sidebar-calendar__week');
		if (!weeks || !month || !row) return null;
		const heights = { pane: this.contentEl.clientHeight, month: month.offsetHeight, weeks: weeks.offsetHeight, row: row.offsetHeight };
		return tooShortFor(heights, this.window.rows, MIN_LIST_HEIGHT);
	}

	/** Rows shown when no drag is under way: one in the one-week view, else all of the window's. */
	private shownRows(): number {
		return drawnRows(this.window, this.compact, false);
	}

	/**
	 * Wheeling over the calendar slides the window a week per `WHEEL_STEP_PX`, also while an entry
	 * is being dragged, so the next month's first weeks come in under the current month's last. A
	 * mouse wheel notch is one week; a trackpad moves a week each time its scroll adds up to a step.
	 */
	private onWeeksWheel(evt: WheelEvent): void {
		if (evt.deltaY === 0) return;
		evt.preventDefault();
		const px = evt.deltaY * (evt.deltaMode === WheelEvent.DOM_DELTA_LINE ? 33 : evt.deltaMode === WheelEvent.DOM_DELTA_PAGE ? 300 : 1);
		if (evt.timeStamp - this.lastWheel > WHEEL_IDLE_MS || Math.sign(px) !== Math.sign(this.wheelDistance)) {
			this.wheelDistance = 0;
		}
		this.lastWheel = evt.timeStamp;
		this.wheelDistance += px;
		if (Math.abs(this.wheelDistance) < WHEEL_STEP_PX) return;
		const weeks = Math.sign(this.wheelDistance);
		this.wheelDistance = 0;
		this.slideWeeks(weeks);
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
		const file = this.app.vault.getAbstractFileByPath(event.path);
		if (!(file instanceof TFile)) return;
		await this.app.workspace.getLeaf(Keymap.isModEvent(evt)).openFile(file, { eState: { line: event.line } });
	}

	/** Asks for an entry's title and kind, and writes it under that H1 of the start day's daily note. */
	private async promptEntry(start: DayKey, end: DayKey): Promise<void> {
		const { plugin } = this;
		if (await plugin.syncKinds()) void plugin.reloadEvents();
		const kinds = plugin.activeKinds();
		if (kinds.length === 0) {
			new Notice(noKindsMessage(plugin.template, plugin.messages()));
			return;
		}
		const { settings } = plugin;
		const locale = plugin.dateLocale();
		const range = formatRange(start, end, locale);
		// A range dragged across already has its end; one day can be given one in the title.
		const until = addDays(start, 2);
		const hint = start === end ? plugin.strings().rangeHint(rangeToken(start, until).trim(), formatRange(until, until, locale)) : null;
		new AddEntryModal(this.app, plugin.strings(), range, hint, kinds, settings.lastKind, start !== end, (title, kind, onCalendar) => {
			settings.lastKind = kind;
			void plugin.saveData(settings);
			void plugin.addEntry({ title, start, end }, kind, onCalendar);
		}).open();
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

/** Why there is no kind to add an entry to, and what to do about it. */
function noKindsMessage(template: TemplateHeadings, m: MessageStrings): string {
	switch (template.status) {
		case 'off':
			return m.coreOffAdd;
		case 'no-template':
			return m.noKindsNoTemplate;
		case 'missing':
			return m.noKindsTemplateMissing(template.path);
		case 'ok':
			return m.noKindsAllOff;
	}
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
