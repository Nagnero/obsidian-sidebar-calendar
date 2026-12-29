import { EditorView } from '@codemirror/view';
import { debounce, Menu, moment, MenuItem, OpenViewState, PaneType, Platform, Plugin, requireApiVersion, TAbstractFile, TFile, TFolder, WorkspaceLeaf, WorkspaceWindow } from 'obsidian';
import { VIEW_TYPE_SIDEBAR_CALENDAR } from './constants';
import { sanitizeSettings, SidebarCalendarSettings, SidebarCalendarSettingTab } from './settings';
import { activeKinds, confirmFormat, defaultWeekStart, isSettingsData, Kind, kindsTemplate, mergeSettings, previousFormat, reconcileKinds } from './settingsData';
import { addDays, DayKey, diffDays, todayKey } from './date/dayKey';
import { CALENDAR_STRINGS, CalendarStrings, DAY_LIST_STRINGS, dateLocale, defaultSettingsLanguage, errorText, LocalizedError, MESSAGE_STRINGS, MessageStrings, noKindsMessage, SettingsLanguage } from './i18n';
import { DailyNotes, TemplateHeadings } from './data/DailyNotes';
import { assertEditable, createEditQueue } from './data/editQueue';
import { changesOf, DeletionLog, DeletionRecord, MoveTrouble, NoteChange, RowState, undoText } from './data/deletions';
import { EventStore } from './data/EventStore';
import { inReadingView, noteText, openEditor, rewriteLine, rewriteNote } from './data/noteWrites';
import { appendScheduleLine, changeEntryKind, convertEntry, copyEntry, countSubheadings, deleteEntry, lineTitle, NewEntry, parseSchedule, putEntry, rangeToken, retitleEntry, retitleLine, ScheduleRules, setEntryEnd, setEntryTask, takeEntry, templateSubheadingLevel, UnreadItems, unreadItems } from './data/parseSchedule';
import type { CalendarEvent } from './types';
import { AddEntryModal, refuseTitle } from './ui/AddEntryModal';
import { appLocale, CalendarView } from './ui/CalendarView';
import { DeleteModal } from './ui/DeleteModal';
import { DurationModal } from './ui/DurationModal';
import { KindModal } from './ui/KindModal';
import { MoveModal } from './ui/MoveModal';
import { closeLasting, LastingNotice, lastingCount, Notice, setNoticeVoice } from './ui/Notice';
import { openDialog, setMenuLang } from './ui/openDialog';
import { Speaker } from './ui/speaker';
import { TitleModal } from './ui/TitleModal';
import { formatRange } from './date/formatDay';
import { firstRunOpens, OPENED_KEY, openFirstTime } from './deviceState';
import { confirmedOnScreen } from './notices';

/** An entry as its context menu, its dialogs and their writes need it. */
export type EntryRef = Pick<CalendarEvent, 'path' | 'line' | 'title' | 'start' | 'end' | 'kind' | 'onCalendar' | 'task'>;

/**
 * The calendar an edit was made in. It then selects and shows the day the entry went to, unless it
 * `stays` where it is, as for an edit from its Overdue list, which keeps today's list for the next.
 */
export interface EditOrigin {
	view: CalendarView;
	stays?: boolean;
}

/** What a read-out is about that says where the entry `title` of the note `path` is: deleted, moved there, or back. */
const placeTopic = (path: string, title: string) => `place:${path}:${title}`;

export default class SidebarCalendarPlugin extends Plugin {
	/** The deletions and moves that can be undone, each shown in the calendars' day lists with its own Undo; see `DeletionLog`. */
	readonly deletions = new DeletionLog();
	/** The deletions whose Undo is running, so a second press does not run it again. */
	private readonly undoing = new Set<number>();
	/** The state each row was last drawn and announced with, to see which rows changed. */
	private shownStates = new Map<number, RowState>();
	/** Where the entry of each half undone move was last said to be, and whether its Undo was then the way out; see `DeletionLog.trouble`. */
	private shownTrouble = new Map<number, { trouble: MoveTrouble; undoable: boolean }>();
	/** The notices that say an entry is in neither note, or in both, by record: each stays until clicked or no longer true. */
	private troubleNotices = new Map<number, Notice>();
	/** `reconcileDeletions` a moment after the last change of a note, so a burst of keystrokes redraws once. */
	private readonly reconcileSoon = debounce(() => this.reconcileUnlessEditing(), 200);
	/** A move, a delete or an Undo is writing its notes; it reconciles the rows itself when it is done, with its own record among them. */
	private takingEntry = false;
	settings!: SidebarCalendarSettings;
	/** The settings as data.json had them when last read or written, to tell what changed here from what changed there. */
	private settingsOnFile!: SidebarCalendarSettings;
	/** Reads and writes of data.json, one after another. */
	private settingsQueue: Promise<unknown> = Promise.resolve();
	/** The text of the damaged data.json a copy was last kept of, so it is copied and told of once. */
	private keptDamaged: string | null = null;
	/** Whether it was said that a damaged data.json could not be copied. */
	private toldNotKept = false;
	private calendarTab: SidebarCalendarSettingTab | null = null;
	eventStore!: EventStore;
	dailyNotes!: DailyNotes;
	/** Runs entry edits one at a time; a failed one shows a notice. See `createEditQueue`. */
	private queue = createEditQueue((failure, err) => {
		console.error(err);
		const m = this.messages();
		new LastingNotice(m.failed(failure(m), errorText(err, m)));
	});
	/** Reads the notices, and what else changes out of sight, out to a screen reader. */
	readonly speaker = new Speaker(() => this.lang());
	/** The ribbon button, whose tooltip follows the language. */
	private ribbon: HTMLElement | null = null;
	/**
	 * The template as last read by `syncKinds`. While it is missing, its H1s are the ones it had
	 * when last found (`settings.templateH1s`).
	 */
	template: TemplateHeadings = { status: 'off', h1s: [] };
	/** Bumped by every `syncKinds`, so a slower earlier read never overwrites a later one. */
	private syncGeneration = 0;
	/** `DailyNotes.signature()` as of the last refresh; null before the first. */
	private refreshedFor: string | null = null;

	async onload() {
		// Before the settings are read, which may have something to say themselves.
		setNoticeVoice({ lang: () => this.lang(), say: (text, topic, urgent) => {
			// One that comes up now was not among those closed.
			if (urgent) this.speaker.drop('closed');
			this.speaker.say(text, topic, urgent);
		} });
		this.speaker.prepare();
		this.registerEvent(this.app.workspace.on('window-close', (win) => this.speaker.leave(win.doc)));
		this.register(() => {
			setNoticeVoice(null);
			this.speaker.stop();
		});
		const damaged = await this.loadSettings();
		this.dailyNotes = new DailyNotes(
			this.app,
			(format) => previousFormat(this.settings, format),
			// Every H1 the template has or had: notes moved before the template changed still have the old ones.
			() => [...this.settings.templateH1s, ...this.settings.kinds.map((kind) => kind.name)],
			() => this.refreshViews(),
		);
		this.eventStore = new EventStore(this.app, this.dailyNotes, () => this.scheduleRules());

		this.registerView(VIEW_TYPE_SIDEBAR_CALENDAR, (leaf) => new CalendarView(leaf, this));

		this.ribbon = this.addRibbonIcon('calendar-range', this.strings().ribbon, () => {
			void this.activateView();
		});
		this.ribbon.setAttr('lang', this.lang());
		this.registerCommands();

		this.calendarTab = new SidebarCalendarSettingTab(this.app, this);
		this.addSettingTab(this.calendarTab);

		// A right-click outside the selection moves the cursor only after `editor-menu` has run, so
		// the menu would describe the line the cursor was on before. Move it first.
		this.registerEditorExtension(EditorView.domEventHandlers({
			contextmenu: (evt, view) => {
				const pos = view.posAtCoords({ x: evt.clientX, y: evt.clientY });
				if (pos !== null && !view.state.selection.ranges.some((r) => r.from <= pos && pos <= r.to)) {
					view.dispatch({ selection: { anchor: pos } });
				}
				return false;
			},
		}));
		this.registerEvent(this.app.workspace.on('editor-menu', (menu, editor, { file }) => {
			const day = file ? this.dailyNotes.dayOf(file) : null;
			if (!file || day === null) return;
			const line = editor.getCursor().line;
			const entry = parseSchedule(editor.getValue(), day, this.scheduleRules()).find((e) => e.line === line);
			if (entry) this.addEntryItems(menu, { ...entry, path: file.path, start: day });
		}));
		this.registerAutoRefresh();
		// Its copy is kept; a sound file in its place stops the next start from finding it damaged again.
		if (damaged) void this.persistSettings();

		this.app.workspace.onLayoutReady(() => {
			void this.refresh();
			void this.openOnFirstRun();
		});
	}

	/**
	 * Opens the view the first time the plugin runs on this device, and shows it: a new vault's
	 * right sidebar is collapsed, so a view only created there would look like nothing happened.
	 * Each device has its own layout while data.json syncs, so "opened once" is kept on the device:
	 * a phone gets the calendar its desktop already has. Afterwards the layout restores it, and a
	 * user who closed it opens it again from the ribbon, the ☰ menu on a phone, or the command.
	 */
	private async openOnFirstRun(): Promise<void> {
		const { app } = this;
		// Obsidian before 1.8.7 keeps nothing per device; the calendar then waits to be opened.
		if (!requireApiVersion('1.8.7')) return;
		const hasView = app.workspace.getLeavesOfType(VIEW_TYPE_SIDEBAR_CALENDAR).length > 0;
		if (firstRunOpens(app.loadLocalStorage(OPENED_KEY), hasView)) await openFirstTime(app.workspace, Platform.isMobile, () => this.activateView());
		app.saveLocalStorage(OPENED_KEY, true);
	}

	/**
	 * Keeps the calendar in sync with the vault, re-reading no more than a change can affect. Bursts
	 * of changes (a sync, a bulk rename) are collapsed into one reload. A daily note whose content
	 * changes is re-read alone, from the editor at once while it is typed in (its file changes only
	 * when Obsidian saves it about two seconds later), and the kinds are re-read when the template
	 * changes. A daily note, the template or a folder appearing, disappearing or moving reloads
	 * everything; any other note only redraws, for the warnings about notes in the daily notes folder.
	 */
	private registerAutoRefresh(): void {
		const refresh = debounce(() => void this.refresh(), 300, true);
		const redraw = debounce(() => this.refreshViews(), 300, true);
		const isMarkdown = (file: TAbstractFile) => file instanceof TFile && file.extension === 'md';
		/** Whether the calendar reads the note at `path`: a daily note, or the template, where it is or was. */
		const readsFrom = (path: string) =>
			this.dailyNotes.dayAt(path) !== null
			|| path === this.dailyNotes.templatePath()
			|| ((this.template.status === 'ok' || this.template.status === 'missing') && path === this.template.path);
		const vaultChanged = (file: TAbstractFile, oldPath?: string) => {
			// Any file or folder appearing, disappearing or moving can change which notes are daily notes.
			this.dailyNotes.invalidate();
			if (file instanceof TFolder || (isMarkdown(file) && (readsFrom(file.path) || (oldPath !== undefined && readsFrom(oldPath))))) refresh();
			else if (isMarkdown(file)) redraw();
		};

		// Not reset by each keystroke, so the calendar keeps up with continuous typing.
		const renderEdit = debounce(() => this.refreshViews(), 50);
		// An item the calendar does not read changes no entry, but may change the empty day's hint.
		const recheck = (path: string) => {
			for (const view of this.calendarViews()) view.recheckUnread(path);
		};
		// A pending refresh must not run, and save settings, after the plugin is unloaded.
		this.register(() => {
			refresh.cancel();
			redraw.cancel();
			renderEdit.cancel();
			this.reconcileSoon.cancel();
		});
		this.registerEvent(this.app.workspace.on('editor-change', (editor, info) => {
			// A reading view's hidden editor is not the note; its file tells what changes there.
			if (inReadingView(info)) return;
			const { file } = info;
			if (file && this.deletions.has(file.path)) void this.deletionNoteChanged(file.path, editor.getValue());
			const day = file ? this.dailyNotes.dayOf(file) : null;
			if (file && day !== null && this.eventStore.updateNote(file.path, day, editor.getValue())) renderEdit();
			if (file) recheck(file.path);
		}));

		this.registerEvent(this.app.metadataCache.on('changed', (file, data) => {
			if (file.path === this.dailyNotes.templatePath()) {
				refresh();
				return;
			}
			recheck(file.path);
			const day = this.dailyNotes.dayOf(file);
			// An open editor is never behind the saved text; typing there already updated the note.
			if (day !== null && this.eventStore.updateNote(file.path, day, openEditor(this.app, file.path)?.getValue() ?? data)) renderEdit();
			// A note named by date outside the daily notes gained or lost a category's H1, or was indexed for the first time.
			else if (day === null && this.dailyNotes.headingsChanged(file)) redraw();
		}));
		// A note renamed or moved keeps its deletions to undo; one that changes or goes updates every row's state.
		this.registerEvent(this.app.vault.on('rename', (file, oldPath) => {
			this.deletions.rename(oldPath, file.path);
			this.refreshViews();
		}));
		this.registerEvent(this.app.vault.on('modify', (file) => void this.deletionNoteChanged(file.path)));
		this.registerEvent(this.app.vault.on('delete', (file) => {
			if (!this.deletions.has(file.path)) return;
			this.deletions.noteChanged(file.path, null);
			this.refreshViews();
		}));
		this.registerEvent(this.app.vault.on('create', (file) => vaultChanged(file)));
		this.registerEvent(this.app.vault.on('delete', (file) => vaultChanged(file)));
		this.registerEvent(this.app.vault.on('rename', (file, oldPath) => {
			vaultChanged(file, oldPath);
			this.noticeMovedSetting(file, oldPath);
		}));
		// Until the metadata cache has read every file once, `getFileCache` is null for some notes;
		// one refresh after that catches anything read before it.
		const resolved = this.app.metadataCache.on('resolved', () => {
			this.app.metadataCache.offref(resolved);
			this.dailyNotes.invalidate();
			refresh();
		});
		this.registerEvent(resolved);

		// The core Daily notes plugin has no event for a change of its folder, format or template, or
		// for being turned on or off. Comparing its options every two seconds is a string comparison,
		// catches every way they change (its settings tab, a synced config, another plugin), and
		// shows the change soon after the settings window closes.
		this.registerInterval(window.setInterval(() => {
			if (this.refreshedFor === null || this.dailyNotes.signature() === this.refreshedFor) return;
			this.dailyNotes.invalidate();
			refresh();
		}, 2_000));

		this.registerInterval(window.setInterval(() => {
			void this.eventStore.retryUnreadable().then((recovered) => recovered && this.refreshViews());
		}, 5_000));

		// Move "today" forward when the date changes while Obsidian stays open.
		let today = todayKey();
		this.registerInterval(window.setInterval(() => {
			const now = todayKey();
			if (now === today) return;
			const previous = today;
			today = now;
			for (const view of this.calendarViews()) view.onDayChanged(previous, now);
		}, 60_000));
	}

	/** The language set now; English until the settings are read. */
	lang(): SettingsLanguage {
		return (this.settings as SidebarCalendarSettings | undefined)?.settingsLanguage ?? 'en';
	}

	/** The calendar's words in the language set now. */
	strings(): CalendarStrings {
		return CALENDAR_STRINGS[this.settings.settingsLanguage];
	}

	/** Notices and errors in the language set now. */
	messages(): MessageStrings {
		return MESSAGE_STRINGS[this.settings.settingsLanguage];
	}

	/** The locale dates are written in, next to text in the language set now. */
	dateLocale(): string {
		return dateLocale(this.settings.settingsLanguage, appLocale());
	}

	/**
	 * Registers the commands under names in the language set now, replacing any registered before,
	 * so a change of language renames them; their ids, and so their hotkeys, stay the same.
	 */
	private registerCommands(): void {
		const t = this.strings();
		this.removeCommand('open-view');
		this.addCommand({
			id: 'open-view',
			name: t.commandOpen,
			// Asked for by a person, so the focus goes along: it is the keyboard's way back from a note. The
			// ribbon only shows the calendar: it is pressed with the pointer, often to look while writing on.
			callback: () => void this.withView((view) => view.focusSelected()),
		});
		this.removeCommand('reload-events');
		this.addCommand({
			id: 'reload-events',
			name: t.commandReload,
			callback: async () => {
				await this.refresh();
				this.eventStore.logToConsole();
				const read = this.dailyNotes.isAvailable() && this.activeKinds().length > 0;
				const said = `Sidebar Calendar: ${this.eventStore.summary(this.messages())}`;
				if (read) new Notice(said, undefined, said, 'reload');
				else new LastingNotice(said, 'reload');
			},
		});
		this.removeCommand('undo-delete');
		this.addCommand({
			id: 'undo-delete',
			name: t.commandUndoDelete,
			// Only while there is a deletion that can be undone now, so the palette lists it when it can do something.
			checkCallback: (checking) => {
				const live = this.deletions.newestLive();
				if (!live) return false;
				if (!checking) void this.undoDelete(live.id, true);
				return true;
			},
		});
		this.removeCommand('close-notices');
		this.addCommand({
			id: 'close-notices',
			name: t.commandCloseNotices,
			checkCallback: (checking) => (checking ? lastingCount() > 0 : this.closeNotices()),
		});
		// For the keyboard: the calendar's buttons and its way to add an entry, from anywhere.
		const commands: [string, string, () => unknown][] = [
			['go-to-today', t.commandToday, () => this.withView((view) => view.goToToday(true))],
			['show-previous', t.commandPrevious, () => this.withView((view) => view.step(-1))],
			['show-next', t.commandNext, () => this.withView((view) => view.step(1))],
			['add-entry-today', t.commandAddToday, () => this.promptEntry(todayKey(), todayKey())],
			['add-entry-selected', t.commandAddSelected, () => {
				const day = this.calendarViews()[0]?.selected() ?? todayKey();
				return this.promptEntry(day, day);
			}],
			['open-note-selected', t.commandOpenSelected, () => {
				const view = this.calendarViews()[0];
				return this.openDayNote(view?.selected() ?? todayKey(), false, view?.leaf ?? null);
			}],
		];
		for (const [id, name, run] of commands) {
			this.removeCommand(id);
			this.addCommand({ id, name, callback: () => void run() });
		}
	}

	/** Closes the notices that stay until clicked, and says so; false when there is none. */
	closeNotices(): boolean {
		const count = lastingCount();
		if (count === 0) return false;
		closeLasting();
		this.speaker.say(this.messages().noticesClosed(count), 'closed');
		return true;
	}

	/** Shows the calendar, opening it first if it is closed, and does `act` with it. */
	private async withView(act: (view: CalendarView) => void): Promise<void> {
		await this.activateView();
		const view = this.calendarViews()[0];
		if (view) act(view);
	}

	/** Puts the commands, the ribbon tooltip and the open views in the language just chosen. */
	applyLanguage(): void {
		this.registerCommands();
		this.ribbon?.setAttr('aria-label', this.strings().ribbon);
		this.ribbon?.setAttr('lang', this.lang());
		for (const view of this.calendarViews()) view.applyLanguage();
	}

	/** Shows the calendar, opening it first if it is closed. The focus is left to the caller; see `CalendarView.focusSelected`. */
	async activateView(reveal = true): Promise<void> {
		const { workspace } = this.app;
		let leaf: WorkspaceLeaf | null =
			workspace.getLeavesOfType(VIEW_TYPE_SIDEBAR_CALENDAR)[0] ?? null;
		if (!leaf) {
			leaf = workspace.getRightLeaf(false);
			if (!leaf) return;
			// Not active, which would take the focus from the note and give it to nothing.
			await leaf.setViewState({ type: VIEW_TYPE_SIDEBAR_CALENDAR, active: false });
		}
		if (reveal) await workspace.revealLeaf(leaf);
	}

	/**
	 * Loads the settings from data.json, or the defaults when there is none or it is damaged; a
	 * damaged one is copied first, and a notice says so. Returns whether it was damaged.
	 */
	async loadSettings(): Promise<boolean> {
		const data = await this.readSettings();
		this.settings = sanitizeSettings(data);
		// A first run speaks the language Obsidian is set to; a saved choice is kept.
		if (data === null || data === undefined) this.settings.settingsLanguage = defaultSettingsLanguage(moment.locale());
		// And starts the week on the day that language's region does; one with settings to lose keeps Sunday, the default.
		if (data === null) this.settings.weekStart = defaultWeekStart(moment.localeData().firstDayOfWeek());
		this.settingsOnFile = sanitizeSettings(this.settings);
		if (data === undefined) await this.keepDamaged((m) => m.settingsDamaged);
		return data === undefined;
	}

	/**
	 * What data.json holds: null when there is none, undefined when it is damaged or cannot be read.
	 * A sync may be writing it right now, so it is damaged only if it still is a moment later.
	 */
	private async readSettings(): Promise<unknown> {
		for (let tries = 0; tries < 3; tries++) {
			if (tries > 0) await sleep(300);
			const data: unknown = await this.loadData();
			if (data === null || isSettingsData(data)) return data;
		}
		return undefined;
	}

	/**
	 * Copies the damaged data.json beside itself and says where, in the words of `say`. Returns
	 * whether a copy is kept, so that data.json may be written over; when none could be made, that
	 * is said once, and the file is left as it is.
	 */
	private async keepDamaged(say: (m: MessageStrings) => (copy: string) => string): Promise<boolean> {
		const { adapter, configDir } = this.app.vault;
		const dir = this.manifest.dir ?? `${configDir}/plugins/${this.manifest.id}`;
		const path = `${dir}/data.json`;
		try {
			// Gone since: nothing to keep.
			if (!(await adapter.exists(path))) return true;
			const text = await adapter.read(path);
			if (text === this.keptDamaged) return true;
			const name = `${dir}/data-damaged-${moment().format('YYYYMMDD-HHmmss')}`;
			let copy = `${name}.json`;
			for (let n = 2; await adapter.exists(copy); n++) copy = `${name}-${n}.json`;
			await adapter.copy(path, copy);
			this.keptDamaged = text;
			this.toldNotKept = false;
			new LastingNotice(say(this.messages())(copy));
			return true;
		} catch (err) {
			console.error(err);
			const m = this.messages();
			if (!this.toldNotKept) new LastingNotice(m.settingsNotKept(path, errorText(err, m)));
			this.toldNotKept = true;
			return false;
		}
	}

	/**
	 * Takes up what data.json has now (`data`), except for changes made here that are not saved yet
	 * (see `mergeSettings`). The settings stay the same object, which open views and the settings
	 * tab hold on to. Returns whether anything changed, and whether the language did.
	 */
	private takeSettings(data: unknown): { changed: boolean; language: boolean } {
		const before = JSON.stringify(this.settings);
		const { settingsLanguage } = this.settings;
		const onFile = sanitizeSettings(data);
		Object.assign(this.settings, mergeSettings(this.settingsOnFile, this.settings, onFile));
		this.settingsOnFile = sanitizeSettings(data);
		return { changed: JSON.stringify(this.settings) !== before, language: this.settings.settingsLanguage !== settingsLanguage };
	}

	/**
	 * Writes the settings to data.json. The file is read first: what another device changed in it
	 * since is taken up instead of being written over with the values from before, and a damaged one
	 * is copied before it is replaced, or left alone if it cannot be.
	 */
	async persistSettings(): Promise<void> {
		const written = this.settingsQueue.then(async () => {
			const data = await this.readSettings();
			if (data === undefined && !(await this.keepDamaged((m) => m.settingsDamagedLater))) return null;
			const taken = data === null || data === undefined ? null : this.takeSettings(data);
			const saving = sanitizeSettings(this.settings);
			await this.saveData(this.settings);
			// Only now: a change that did not reach the file would else look like one taken back there.
			this.settingsOnFile = saving;
			return taken;
		});
		this.settingsQueue = written.catch(() => null);
		const taken = await written;
		if (taken?.changed) await this.showTakenSettings(taken.language);
	}

	/**
	 * Obsidian calls this when data.json changed underneath the running plugin, as a sync does. A
	 * damaged file is left for the next save, which keeps a copy of it: the settings in use are sound.
	 */
	async onExternalSettingsChange(): Promise<void> {
		const read = this.settingsQueue.then(async () => {
			const data = await this.readSettings();
			return data === null || data === undefined ? null : this.takeSettings(data);
		});
		this.settingsQueue = read.catch(() => null);
		const taken = await read;
		if (taken?.changed) await this.showTakenSettings(taken.language);
	}

	/**
	 * Shows settings taken up from data.json everywhere they are used. Nothing is saved: two devices
	 * whose templates differ for now would otherwise answer each other's kinds with their own for ever.
	 */
	private async showTakenSettings(language: boolean): Promise<void> {
		if (language) this.applyLanguage();
		await this.refresh(false);
		this.calendarTab?.refreshIfShown();
	}

	/**
	 * Saves the settings and shows them: the notes are read again only when what they are read with
	 * changed (the categories, the to-do sub-heading, plain items); anything else only redraws.
	 */
	async saveSettings() {
		await this.persistSettings();
		if (this.eventStore.isStale()) await this.reloadEvents();
		else this.refreshViews();
	}

	/**
	 * Where a note opened from the calendar in `from` goes, as `getLeaf(newLeaf)` puts it, except
	 * that a calendar in a popout window opens notes in the main window: the popout's own tabs would
	 * cover the calendar with the note, and the main window is where notes are read and written
	 * when the calendar is in a sidebar too. A new window is a new window from either.
	 */
	noteLeaf(newLeaf: PaneType | boolean, from: WorkspaceLeaf | null): WorkspaceLeaf {
		const { workspace } = this.app;
		if (newLeaf !== 'window' && from?.getContainer() instanceof WorkspaceWindow) {
			const main = workspace.getMostRecentLeaf(workspace.rootSplit);
			// `getLeaf` opens beside the active tab, so the main window's last one becomes active first.
			if (main) workspace.setActiveLeaf(main, { focus: false });
		}
		return workspace.getLeaf(newLeaf);
	}

	/**
	 * Opens `file` for the calendar in `from`, where `noteLeaf` puts it, except that a calendar in the
	 * main area goes to a tab that already has the note: each click would otherwise put one more copy
	 * of it over the calendar.
	 */
	async openNote(file: TFile, newLeaf: PaneType | boolean, from: WorkspaceLeaf | null, state?: OpenViewState): Promise<void> {
		const { workspace } = this.app;
		const open = newLeaf === false && from?.getRoot() === workspace.rootSplit ? this.tabOf(file) : null;
		if (!open) {
			await this.noteLeaf(newLeaf, from).openFile(file, state);
			return;
		}
		// Opened again only to go to a line; otherwise the note stays scrolled where it was.
		if (state) await open.openFile(file, state);
		workspace.setActiveLeaf(open, { focus: true });
	}

	/** The tab of the main window or a popout that has `file` open, the main window's first; one in a sidebar is no tab. */
	private tabOf(file: TFile): WorkspaceLeaf | null {
		const { workspace } = this.app;
		const tabs = workspace.getLeavesOfType('markdown').filter((leaf) =>
			// A tab not shown since startup has no file yet, only its state.
			leaf.getViewState().state?.file === file.path && leaf.getRoot() !== workspace.leftSplit && leaf.getRoot() !== workspace.rightSplit,
		);
		return tabs.find((leaf) => leaf.getRoot() === workspace.rootSplit) ?? tabs[0] ?? null;
	}

	/**
	 * Opens the daily note of `day` (see `openNote`), made first from the template when there is
	 * none, the same way adding an entry makes it, so a day with notes elsewhere gets no second one.
	 */
	async openDayNote(day: DayKey, newLeaf: PaneType | boolean, from: WorkspaceLeaf | null): Promise<void> {
		if (!this.dailyNotes.isAvailable()) {
			new LastingNotice(this.messages().coreOffOpen);
			return;
		}
		const existing = this.dailyNotes.find(day);
		if (existing) {
			await this.openNote(existing, newLeaf, from);
			return;
		}
		await this.queue((m) => m.couldNotCreateNote(formatRange(day, day, this.dateLocale())), async () => {
			const note = await this.dailyNotes.noteFor(day);
			if (note) await this.openNote(note, newLeaf, from);
		});
	}

	/**
	 * Asks for an entry's title and kind, and writes it under that H1 of the start day's daily note.
	 * The focus goes back where it was when the dialog closes. Asked from a calendar `view`, that
	 * view then shows the start day, so the entry is seen to land, even a to-do, which has no bar.
	 */
	async promptEntry(start: DayKey, end: DayKey, view?: CalendarView): Promise<void> {
		if (await this.syncKinds()) void this.reloadEvents();
		const kinds = this.activeKinds();
		const cannotAdd = this.cannotAdd();
		if (cannotAdd !== null) {
			new LastingNotice(cannotAdd);
			return;
		}
		const { settings } = this;
		const locale = this.dateLocale();
		const range = formatRange(start, end, locale);
		// A range dragged across already has its end; one day can be given one in the title.
		const until = addDays(start, 2);
		const hint = start === end ? { token: rangeToken(start, until).trim(), until: formatRange(until, until, locale) } : null;
		const t = this.strings();
		openDialog(new AddEntryModal(this.app, t, range, hint, kinds, settings.lastKind, start !== end, refuseTitle(t, start, end), (title, kind, onCalendar) => {
			settings.lastKind = kind;
			void this.persistSettings();
			view?.showDay(start);
			void this.addEntry({ title, start, end }, kind, onCalendar);
		}), this.lang());
	}

	/** Why there is no category to add an entry to, and what to do about it; null when there is one. */
	cannotAdd(): string | null {
		return this.activeKinds().length > 0 ? null : noKindsMessage(this.template, this.messages());
	}

	/**
	 * Adds an entry's items to a context menu, which a long press opens on touch: "Open note" when
	 * `open` is given (the editor's own menu is already in the note), "Mark done" or "Mark not done"
	 * for a task, "Change dates…" (its start and end) for an entry on the calendar (a to-do is
	 * meant for its one day), "Move to date…" for either, and "Change category…" when there is
	 * another category to move it to. A menu opened in a calendar (`from`) has its moves shown there;
	 * see `moveEntry`. One opened in a note has none.
	 */
	addEntryItems(menu: Menu, entry: EntryRef, open?: (evt: MouseEvent | KeyboardEvent) => void, from?: EditOrigin): void {
		const t = this.strings();
		const lang = this.lang();
		// Each item, not the menu: a note's own menu is Obsidian's.
		const add = (build: (item: MenuItem) => unknown) => menu.addItem((item) => {
			build(item);
			setMenuLang(item, lang);
		});
		if (open) add((item) => item.setTitle(t.openNote).setIcon('file-text').onClick(open));
		if (entry.task !== null) {
			const done = entry.task !== 'done';
			add((item) =>
				item.setTitle(done ? t.markDone : t.markNotDone).setIcon(done ? 'check' : 'circle').onClick(() => {
					if (from?.stays) void from.view.tickOverdue(entry, done);
					else void this.setEntryTask(entry, done);
				}),
			);
		}
		if (entry.onCalendar) {
			add((item) =>
				item.setTitle(t.changeDuration).setIcon('calendar-range').onClick(() => {
					openDialog(new DurationModal(this.app, entry, this.strings(), this.dateLocale(), (start, end) => void this.changeEntryDates(entry, start, end, from)), this.lang());
				}),
			);
		}
		add((item) =>
			item.setTitle(t.moveToDate).setIcon('calendar-days').onClick(() => {
				openDialog(new MoveModal(this.app, entry, this.strings(), this.dateLocale(), (to) => void this.moveEntry(entry, to, from)), this.lang());
			}),
		);
		add((item) =>
			item.setTitle(t.copyToDate).setIcon('copy').onClick(() => {
				openDialog(new MoveModal(this.app, entry, this.strings(), this.dateLocale(), (to) => void this.copyEntryTo(entry, to, from), true), this.lang());
			}),
		);
		add((item) =>
			item.setTitle(t.editTitle).setIcon('pencil').onClick(() => void this.promptTitle(entry)),
		);
		add((item) =>
			item.setTitle(entry.onCalendar ? t.makeTodo : t.makeEvent).setIcon(entry.onCalendar ? 'list-todo' : 'calendar').onClick(() => {
				void this.convertEntry(entry, entry.onCalendar, from);
			}),
		);
		const others = this.activeKinds().filter((kind) => kind.name !== entry.kind);
		if (others.length > 0) {
			add((item) =>
				item.setTitle(t.changeCategory).setIcon('folder-input').onClick(() => {
					openDialog(new KindModal(this.app, others, this.strings().chooseCategory, (kind) => void this.changeEntryKind(entry, kind, from)), this.lang());
				}),
			);
		}
		menu.addSeparator();
		add((item) =>
			item.setTitle(t.deleteEntry).setIcon('trash').setWarning(true).onClick(() => {
				openDialog(new DeleteModal(this.app, this.strings(), entry.title, formatRange(entry.start, entry.end, this.dateLocale()), () => void this.removeEntry(entry, from)), this.lang());
			}),
		);
	}

	/**
	 * Moves `entry`, with its indented lines, under the `# kind` section of its own note, keeping
	 * its dates and whether it is a to-do (see `changeEntryKind`), by the same queue and editor-first
	 * write as a move, and says where it went. A change made in a calendar (`from`) is shown there, as
	 * a move is (see `moveEntry`).
	 */
	async changeEntryKind(entry: EntryRef, kind: string, from?: EditOrigin): Promise<void> {
		if (kind === entry.kind) return;
		await this.queue((m) => m.couldNotMove(entry.title), async () => {
			const rules = this.scheduleRules();
			const changed = await rewriteNote(this.app, entry.path, (text) =>
				this.holds(text, entry)
					? changeEntryKind(text, entry.start, rules, entry.line, kind, this.template.subheadings ?? [], this.settings.subheadingLevel, this.subheadingLevel(kind))
					: null,
			);
			const m = this.messages();
			if (!changed) {
				new LastingNotice(m.changedBeforeMove(entry.title));
				return;
			}
			await this.focusFollows(entry, entry.path, kind, entry.onCalendar);
			this.follow(from, entry.start, entry.end);
			this.refreshViews();
			if (!this.confirmedOnScreen(from, entry.start, entry.end)) this.confirm(m.kindChanged(entry.title, kind), `kind:${entry.path}:${entry.title}`);
		});
	}

	/**
	 * Turns `entry` into a to-do (`toDo`) or an event in its own note and category, by the same queue
	 * and editor-first write as a category change (see `convertEntry` in parseSchedule). Its line,
	 * `~` end included, is kept. A change made in a calendar (`from`) is shown there.
	 */
	async convertEntry(entry: EntryRef, toDo: boolean, from?: EditOrigin): Promise<void> {
		await this.queue((m) => m.couldNotChange(entry.title), async () => {
			const rules = this.scheduleRules();
			const changed = await rewriteNote(this.app, entry.path, (text) =>
				this.holds(text, entry) ? convertEntry(text, entry.start, rules, entry.line, toDo, this.subheadingLevel(entry.kind)) : null,
			);
			const m = this.messages();
			if (!changed) {
				new LastingNotice(m.changedBeforeConvert(entry.title));
				return;
			}
			await this.focusFollows(entry, entry.path, entry.kind, !toDo);
			this.follow(from, entry.start, entry.end);
			this.refreshViews();
			if (!this.confirmedOnScreen(from, entry.start, entry.end)) this.confirm(toDo ? m.madeTodo(entry.title) : m.madeEvent(entry.title), `type:${entry.path}:${entry.title}`);
		});
	}

	/**
	 * Deletes `entry`, its line and its indented lines, from its note by the same queue and
	 * editor-first write as the other edits. No note and no heading goes, even when this leaves a note
	 * or a sub-heading empty. Where its lines were, what they were and a hash of the note's text before
	 * and after go to `deletions`, which the calendars' day lists show with an Undo each
	 * (`undoDelete`), and a screen reader is told of; a delete made from a note's own menu also gets a
	 * notice with the button, as no calendar may show it. A delete is never refused for the sake of
	 * Undo: past `DELETIONS_MAX` the oldest record that can no longer be undone goes, else the oldest,
	 * and a notice offers its lines. The selected day stays.
	 */
	async removeEntry(entry: EntryRef, from?: EditOrigin): Promise<void> {
		await this.queue((m) => m.couldNotDelete(entry.title), () => this.whileTakingEntry(async () => {
			const rules = this.scheduleRules();
			const taken: { before?: string; after?: string; removed?: string; offset?: number } = {};
			const changed = await rewriteNote(this.app, entry.path, (before) => {
				const out = this.holds(before, entry) ? deleteEntry(before, entry.start, rules, entry.line) : null;
				if (!out) return null;
				this.deletions.takingOut(entry.path, out.text);
				Object.assign(taken, { before, after: out.text, removed: out.removed, offset: out.offset });
				return out.text;
			});
			if (!changed || taken.before === undefined || taken.after === undefined || taken.removed === undefined || taken.offset === undefined) {
				new LastingNotice(this.messages().changedBeforeConvert(entry.title));
				return;
			}
			const { record, dropped } = this.deletions.add({ path: entry.path, title: entry.title, day: entry.start, before: taken.before, after: taken.after, offset: taken.offset, removed: taken.removed });
			this.reconcileDeletions(true);
			if (dropped) this.offerDropped(dropped);
			const words = DAY_LIST_STRINGS[this.settings.settingsLanguage];
			const said = this.undoRowLabel(entry.title, entry.start, null);
			const topic = placeTopic(entry.path, entry.title);
			if (from) this.speaker.say(said, topic);
			else this.noticeWithUndo(said, words.undoLabel(entry.title), record.id, topic);
		}));
	}

	/**
	 * Says `said` in a notice with the Undo of the record `id`, for a change made from a note's own menu.
	 * It stays long enough to be found, and the command and the day list's row stay after it goes.
	 */
	private noticeWithUndo(said: string, label: string, id: number, topic: string): void {
		const note = new Notice(
			createFragment((frag) => {
				frag.createSpan({ text: said });
				const undo = frag.createEl('button', { cls: 'sidebar-calendar__notice-button', text: DAY_LIST_STRINGS[this.settings.settingsLanguage].undo, attr: { 'aria-label': label } });
				undo.addEventListener('click', () => {
					note.hide();
					void this.undoDelete(id);
				});
			}),
			20000,
			said,
			topic,
		);
	}

	/** Days as the rows of deletions and moves name them. */
	shortDays(start: DayKey, end: DayKey): string {
		return formatRange(start, end, this.dateLocale());
	}

	/** What a row says in full, and a screen reader is told when it comes: the entry of `day` deleted, or moved to `target`. */
	undoRowLabel(title: string, day: DayKey, target: { start: DayKey; end: DayKey } | null): string {
		const words = DAY_LIST_STRINGS[this.settings.settingsLanguage];
		const from = this.shortDays(day, day);
		return target ? words.movedRow(title, from, this.shortDays(target.start, target.end)) : words.deleted(title, from);
	}

	/**
	 * Undoes the deletion or move `id`, and only that one; without an `id` the newest that can be
	 * undone now. Every note it changed is read first, and nothing is written unless each is exactly
	 * as it was left, or already as it was before (Ctrl+Z in one note of a move); else it says why,
	 * and the row stays with Copy lines. Then the notes still as they were left are put back, each
	 * proven to be exactly the text from before (`undoText`). When nothing is left to put back the row
	 * leaves with a notice. In one note the newest record goes first. A note renamed since is followed
	 * (`DeletionLog.rename`).
	 */
	async undoDelete(id?: number, command = false): Promise<void> {
		const record = id === undefined ? this.deletions.newestLive() : this.deletions.find(id);
		if (!record || this.undoing.has(record.id)) return;
		const first = this.deletions.undoFirst().get(record.id);
		if (first) {
			new LastingNotice(this.messages().undoNewerFirst(record.title, first.title));
			return;
		}
		this.undoing.add(record.id);
		// Without a row to leave, a notice shows what was undone. The command always does: it names no entry,
		// and the row may be folded, or its calendar closed. One for a move from longer ago stays.
		const unseen = !this.deletions.list().includes(record);
		try {
			await this.queue((m) => record.target ? m.couldNotUndoMove(record.title) : m.couldNotRestore(record.title), () => this.whileTakingEntry(async () => {
				for (const { path } of changesOf(record)) {
					const text = await noteText(this.app, path);
					this.deletions.noteChanged(path, text);
					if (text === null) throw new LocalizedError((m) => m.noteNotFound(path));
				}
				const m = this.messages();
				const state = this.deletions.state(record.id);
				if (state === 'live' && (await this.putBack(this.deletions.toUndo(record.id)))) {
					const day = formatRange(record.day, record.day, this.dateLocale());
					const said = record.target ? m.movedBack(record.title, day) : m.restored(record.title, day);
					// A notice is read out by itself.
					const topic = placeTopic(record.path, record.title);
					this.forgetUndone(record);
					if (command && unseen && record.target) new LastingNotice(said, topic);
					else if (command || unseen) this.confirm(said, topic);
					else this.speaker.say(said, topic);
				} else if (state === 'back') {
					this.forgetUndone(record);
					this.confirm(record.target ? m.moveAlreadyBack(record.title) : m.alreadyBack(record.title), placeTopic(record.path, record.title));
				} else {
					// What is left to do, as its row now offers it, if it has one.
					const trouble = this.deletions.trouble(record.id);
					const way = trouble === 'neither' && this.deletions.state(record.id) !== 'live' ? 'copy' : trouble === 'both' ? 'both' : 'none';
					new LastingNotice(record.target ? m.cannotUndoMove(record.title, way) : m.cannotUndo(record.title));
					return;
				}
				this.deletions.close(record.id);
				// Read now, so the entry's row is there for the focus when the lists are drawn below.
				for (const { path } of changesOf(record)) {
					const day = this.dailyNotes.dayAt(path);
					const text = await noteText(this.app, path);
					if (day !== null && text !== null) this.eventStore.updateNote(path, day, text);
				}
				for (const view of this.calendarViews()) view.focusRestored(`${record.path}:${record.line}`);
			}));
		} finally {
			this.undoing.delete(record.id);
			this.reconcileDeletions();
		}
	}

	/**
	 * Undoes `changes` in their notes, all or none: when a note turns out to have changed since it was
	 * read, or cannot be written, those already put back are made as they were again. Returns whether
	 * it did; throws what a write threw.
	 */
	private async putBack(changes: readonly NoteChange[]): Promise<boolean> {
		const done: { path: string; was: string; now: string }[] = [];
		let finished = false;
		try {
			for (const change of changes) {
				let was = '';
				let now: string | null = null;
				await rewriteNote(this.app, change.path, (text) => {
					was = text;
					return (now = undoText(change, text));
				});
				if (now === null) {
					this.deletions.noteChanged(change.path, was);
					return false;
				}
				this.deletions.noteChanged(change.path, now);
				done.push({ path: change.path, was, now });
			}
			finished = true;
			return true;
		} finally {
			// If this fails too, the entry is in both notes, and its row says so.
			if (!finished) {
				for (const { path, was, now } of done) {
					const again = await rewriteNote(this.app, path, (text) => (text === now ? was : null)).catch(() => false);
					if (again) this.deletions.noteChanged(path, was);
				}
			}
		}
	}

	/**
	 * Drops the rows whose notes are exactly as they were before (Ctrl+Z), saying so unless a move or
	 * delete made here just now brought that about (`own`), redraws, and has a screen reader told of a
	 * row that lost its Undo or got it back. An entry now found to be in neither note of its move, or
	 * in both, is told of in a notice, which goes once that is over: whoever pressed Ctrl+Z is looking at the note. A row being
	 * undone right now is left alone: its own writes are what makes its notes differ, and it leaves by itself.
	 */
	reconcileDeletions(own = false): void {
		this.deletions.reopen();
		this.holdRows();
		const words = this.messages();
		for (const record of this.deletions.backRows(this.undoing)) {
			this.deletions.close(record.id);
			this.forgetUndone(record);
			if (!own && this.shownStates.has(record.id)) this.confirm(record.target ? words.moveAlreadyBack(record.title) : words.alreadyBack(record.title), placeTopic(record.path, record.title));
		}
		const { off, on } = this.deletions.moves(this.shownStates, this.undoing);
		const states = this.deletions.states();
		const first = this.deletions.undoFirst();
		const trouble = new Map<number, { trouble: MoveTrouble; undoable: boolean }>();
		/** The records a notice below says it of, with whether they can be undone. */
		const told = new Set<number>();
		for (const [id, notice] of this.troubleNotices) {
			if (this.undoing.has(id) || (this.deletions.trouble(id) !== null && this.deletions.list().some((record) => record.id === id))) continue;
			notice.hide();
			this.speaker.drop(`undo:${id}`);
			this.troubleNotices.delete(id);
		}
		for (const { id, title } of this.deletions.list()) {
			const was = this.shownTrouble.get(id);
			if (this.undoing.has(id)) {
				if (was) trouble.set(id, was);
				continue;
			}
			const now = this.deletions.trouble(id);
			if (now === null) continue;
			const undoable = states.get(id) === 'live' || (states.get(id) === 'blocked' && this.deletions.list().some((record) => record === first.get(id)));
			trouble.set(id, { trouble: now, undoable });
			// The same trouble, and the notice still right about whether Undo is the way out.
			if (was?.trouble === now && was.undoable === undoable) continue;
			told.add(id);
			const said = now === 'both' ? (undoable ? words.nowInBoth(title) : words.nowInBothOff(title)) : undoable ? words.nowInNeither(title) : words.nowInNeitherOff(title);
			this.troubleNotices.get(id)?.hide();
			this.troubleNotices.set(id, new LastingNotice(said, `undo:${id}`));
		}
		for (const record of off) if (!told.has(record.id)) this.announce(words.undoOff(record.title), `undo:${record.id}`);
		for (const record of on) if (!told.has(record.id)) this.announce(words.undoOn(record.title), `undo:${record.id}`);
		this.shownStates = new Map(this.deletions.list().map(({ id }) => [id, states.get(id) ?? 'changed']));
		this.shownTrouble = trouble;
		this.refreshViews();
	}

	/**
	 * Another day was selected in a calendar: the row of the move just made leaves, unless something
	 * is amiss (`DeletionLog.settle`). Nothing is said of it, since nothing is lost. The day a move
	 * itself shows does not count; that move takes the rows of those before it away.
	 */
	daySelected(): void {
		if (this.takingEntry) return;
		this.deletions.settle();
		this.holdRows();
		const rows = new Set(this.deletions.list().map(({ id }) => id));
		for (const id of [...this.shownStates.keys()]) if (!rows.has(id)) this.shownStates.delete(id);
	}

	/** Has a row that holds the keyboard focus wait with leaving until the focus is elsewhere (`rowReleased`). */
	holdRows(): void {
		this.deletions.hold(new Set(this.calendarViews().flatMap((view) => view.focusedRow() ?? [])));
	}

	/** The focus went from an Undo row to something else: a row that only waited for that leaves. */
	rowReleased(): void {
		this.reconcileIfDiffering();
	}

	private reconcileUnlessEditing(): void {
		if (!this.takingEntry) this.reconcileDeletions();
	}

	/** Runs a move, a delete or an Undo, `edit`, with the rows left alone until it is done. */
	private async whileTakingEntry(edit: () => Promise<void>): Promise<void> {
		this.takingEntry = true;
		try {
			await edit();
		} finally {
			this.takingEntry = false;
			this.reconcileIfDiffering();
		}
	}

	/** Whether some row would be drawn or told of differently than it last was. */
	private rowsDiffer(): boolean {
		return this.deletions.differs(this.shownStates) || this.deletions.list().some(({ id }) => this.deletions.trouble(id) !== (this.shownTrouble.get(id)?.trouble ?? null));
	}

	/** Has a screen reader told `text` about the rows, when a calendar has them. */
	private announce(text: string, topic: string): void {
		if (this.calendarViews().length > 0) this.speaker.say(text, topic);
	}

	/** A notice that only confirms; a later one of the same `topic` is read out in its place. */
	private confirm(text: string, topic: string): void {
		new Notice(text, undefined, text, topic);
	}

	/** What waits to be read of a deletion or move that is over: where its entry went, and whether it could be undone. */
	private forgetUndone(record: DeletionRecord): void {
		this.speaker.drop(`undo:${record.id}`);
		if (record.target) this.speaker.drop(placeTopic(record.target.path, record.title));
	}

	/**
	 * After an edit gave `entry` another line, or another note `path`, the focus goes along with it to
	 * its row there: rows are told apart by their line, which now is another entry's. The entry is the
	 * last one that fits, since it is put after the others of its kind.
	 */
	private async focusFollows(entry: EntryRef, path: string, kind: string, onCalendar: boolean): Promise<void> {
		// Read now, so its row is there when the lists are drawn next, which the caller sees to: the change is no news to the store after.
		for (const note of new Set([entry.path, path])) {
			const day = this.dailyNotes.dayAt(note);
			// The edit is done by now; a note that cannot be read only leaves the focus where it falls.
			const text = await noteText(this.app, note).catch(() => null);
			if (day !== null && text !== null) this.eventStore.updateNote(note, day, text);
		}
		const line = Math.max(...this.eventStore.getEvents()
			.filter((e) => e.path === path && e.title === entry.title && e.kind === kind && e.onCalendar === onCalendar)
			.map((e) => e.line));
		if (line >= 0) for (const view of this.calendarViews()) view.focusMoved(`${entry.path}:${entry.line}`, `${path}:${line}`);
	}

	/**
	 * Tells the log what the note `path` holds now, when a deletion or move of it is kept; `text` is read from its
	 * editor if it is open. The log learns at once, since the check on a press reads the note itself; the
	 * rows are redrawn, shortly after, only when some row's state changed, so typing stays light.
	 */
	private async deletionNoteChanged(path: string, text?: string): Promise<void> {
		if (!this.deletions.has(path)) return;
		let now = text ?? openEditor(this.app, path)?.getValue();
		if (now === undefined) {
			const file = this.app.vault.getFileByPath(path);
			now = file ? await this.app.vault.read(file) : undefined;
		}
		this.deletions.noteChanged(path, now ?? null);
		this.reconcileIfDiffering();
	}

	private reconcileIfDiffering(): void {
		if (this.takingEntry) return;
		this.deletions.reopen();
		this.holdRows();
		if (this.rowsDiffer()) this.reconcileSoon();
	}

	/** A record that was pushed out to make room: its lines are offered for 20 s before they go. */
	private offerDropped(dropped: DeletionRecord): void {
		const words = DAY_LIST_STRINGS[this.settings.settingsLanguage];
		const said = this.messages().undoDropped(dropped.title);
		const note = new Notice(
			createFragment((frag) => {
				frag.createSpan({ text: said });
				const copy = frag.createEl('button', { cls: 'sidebar-calendar__notice-button', text: words.copyLines, attr: { 'aria-label': words.copyLinesLabel(dropped.title) } });
				copy.addEventListener('click', () => {
					note.hide();
					void this.copyRemoved(dropped);
				});
			}),
			20000,
			said,
		);
	}

	/** Puts the lines of the record `id` on the clipboard, for lines that cannot go back where they were. */
	async copyDeleted(id: number): Promise<void> {
		const record = this.deletions.find(id);
		if (record) await this.copyRemoved(record);
	}

	private async copyRemoved(record: DeletionRecord): Promise<void> {
		const m = this.messages();
		try {
			await navigator.clipboard.writeText(record.lines);
			new Notice(m.copiedLines(record.title));
		} catch (err) {
			console.error(err);
			new LastingNotice(m.couldNotRestore(record.title));
		}
	}

	dismissDeleted(id: number): void {
		this.deletions.dismiss(id);
		this.reconcileDeletions();
	}

	/**
	 * Asks for a new title for `entry`, in a dialog that has the title as written in its note, and
	 * writes it into the line (see `retitleLine`).
	 */
	async promptTitle(entry: EntryRef): Promise<void> {
		const text = await noteText(this.app, entry.path);
		const line = text?.split(/\r?\n/)[entry.line];
		if (text === null || line === undefined || !this.holds(text, entry)) {
			new LastingNotice(this.messages().changedBeforeConvert(entry.title));
			return;
		}
		openDialog(new TitleModal(this.app, this.strings(), lineTitle(line, entry.start) ?? entry.title, (title) => retitleLine(line, entry.start, title) !== null, (title) => void this.setEntryTitle(entry, title)), this.lang());
	}

	/** Replaces the title of `entry`'s line, and nothing else of the note, by the same write path as `setEntryEnd`. */
	async setEntryTitle(entry: EntryRef, title: string): Promise<void> {
		await this.queue((m) => m.couldNotChange(entry.title), () =>
			rewriteLine(this.app, entry.path, entry.line, (text) => this.holds(text, entry) ? retitleEntry(text, entry.start, this.scheduleRules(), entry.line, title) : null),
		);
	}

	/**
	 * Copies `entry`, with its indented lines, to the day `to`: under the same category of that day's
	 * note, as the same kind (a to-do under the to-do sub-heading), made from the template when there
	 * is none, as adding does. The original stays; the copy's checkbox starts open and its range keeps
	 * its length. Copying to the entry's own day adds a second line. The calendar's selected day
	 * stays, and a notice says where the copy went, except on a phone whose calendar shows those days.
	 */
	async copyEntryTo(entry: EntryRef, to: DayKey, from?: EditOrigin): Promise<void> {
		await this.queue((m) => m.couldNotCopy(entry.title), async () => {
			const rules = this.scheduleRules();
			const source = await noteText(this.app, entry.path);
			const copy = source !== null && this.holds(source, entry) ? copyEntry(source, entry.start, rules, entry.line, to) : null;
			if (!copy) {
				new LastingNotice(this.messages().changedBeforeConvert(entry.title));
				return;
			}
			const level = this.subheadingLevel(copy.block.kind);
			const written = await this.dailyNotes.withNote(to, async (target) => {
				// Checked before anything is written, so a note that cannot take the copy never gets a made one.
				const targetText = await noteText(this.app, target.path);
				if (targetText !== null) assertEditable(target.path, targetText);
				return rewriteNote(this.app, target.path, (text) => putEntry(text, copy.block, rules.hiddenSubheading, level));
			});
			if (written === null) new LastingNotice(this.messages().coreOffAdd);
			if (!written || this.confirmedOnScreen(from, to, copy.end)) return;
			new Notice(this.messages().copied(entry.title, formatRange(to, copy.end, this.dateLocale())));
		});
	}

	/**
	 * Makes `entry` run from `start` to `end`, as its start or end handle or its duration dialog
	 * asks. A new end alone rewrites its line (`setEntryEnd`). A new start moves it to that day's
	 * note, where an entry lives, ending on `end` (`moveEntry`).
	 */
	async changeEntryDates(entry: EntryRef, start: DayKey, end: DayKey, from?: EditOrigin): Promise<void> {
		if (start !== entry.start) await this.moveEntry(entry, start, from, end);
		else if (end !== entry.end) await this.setEntryEnd(entry, end);
	}

	/**
	 * Moves `entry`, with its indented lines, to the daily note of `to` (created if missing), keeping
	 * its length (or ending on `end` when given), its kind, and whether it is a to-do, and says where
	 * it went: it may now be out of view. A move made in a calendar (`from`: a drop, its menu, Move
	 * to today, a start handle) is shown there: that view keeps a selected day the entry now covers,
	 * as a drop's, or else selects and shows `to`, and on a phone or tablet the notice is then left
	 * out, as it is for a move from Overdue to a day in the weeks shown (`confirmedOnScreen`).
	 * The new note gets it first, so a failure between the two writes leaves a copy rather than
	 * nothing; a note made for a move that is then refused is removed again (`withNote`). What both
	 * writes did goes to `deletions`, whose row in the calendars' day lists undoes them together, as a
	 * delete's does (`undoDelete`): Ctrl+Z reaches only one of the notes, and only an open one.
	 */
	async moveEntry(entry: EntryRef, to: DayKey, from?: EditOrigin, end?: DayKey): Promise<void> {
		if (to === entry.start) return;
		await this.queue((m) => m.couldNotMove(entry.title), () => this.whileTakingEntry(async () => {
			const rules = this.scheduleRules();
			const subheadings = this.template.subheadings ?? [];
			const take = (text: string) =>
				this.holds(text, entry) ? takeEntry(text, entry.start, rules, entry.line, to, subheadings, this.settings.subheadingLevel, end) : null;
			const source = await noteText(this.app, entry.path);
			const taken = source === null ? null : take(assertEditable(entry.path, source));
			if (!taken) {
				new LastingNotice(this.messages().changedBeforeMove(entry.title));
				return;
			}
			let targetPath = '';
			/** Each note's text around the move, for its Undo. */
			const around = { source: { before: '', after: '' }, target: { before: '', after: '' } };
			const copied = await this.dailyNotes.withNote(to, async (target) => {
				targetPath = target.path;
				if (target.path === entry.path) {
					new LastingNotice(this.messages().sameNote(entry.title));
					return false;
				}
				// Checked before anything is written, so a note that cannot take the entry never costs it.
				const targetText = await noteText(this.app, target.path);
				if (targetText !== null) assertEditable(target.path, targetText);
				const level = this.subheadingLevel(taken.block.kind);
				return rewriteNote(this.app, target.path, (before) => {
					const after = putEntry(before, taken.block, rules.hiddenSubheading, level);
					around.target = { before, after };
					return after;
				});
			});
			if (copied === null) new LastingNotice(this.messages().coreOffMove);
			if (!copied) return;
			let removed = false;
			/** Why the entry is still in its old note, and that note's text: the new one has it already. */
			let failed: { err: unknown; now: string } | null = null;
			try {
				removed = await rewriteNote(this.app, entry.path, (before) => {
					const after = take(before)?.text ?? null;
					if (after === null) return null;
					around.source = { before, after };
					this.deletions.takingOut(entry.path, after);
					return after;
				});
			} catch (err) {
				const now = (await noteText(this.app, entry.path).catch(() => null)) ?? source ?? '';
				const after = take(now)?.text ?? null;
				// Neither: the write went through all the same, or the old note changed meanwhile.
				removed = after !== null || now === around.source.after;
				if (after !== null) {
					// The log ties this move to those before it, whether the write got as far as that or not.
					if (around.source.before === '') this.deletions.takingOut(entry.path, after);
					around.source = { before: now, after };
					failed = { err, now };
				} else if (!removed) console.error(err);
			}
			const m = this.messages();
			const until = end ?? addDays(to, diffDays(entry.start, entry.end));
			if (!removed) {
				new LastingNotice(m.copiedTwice(entry.title, targetPath, entry.path));
				return;
			}
			// As the note had them; the ones put into the other note have their dates rewritten.
			const lines = deleteEntry(around.source.before, entry.start, rules, entry.line)?.removed.replace(/^\r?\n|\r?\n$/g, '') ?? '';
			const { record, dropped } = this.deletions.addMove({
				title: entry.title,
				day: entry.start,
				source: { path: entry.path, ...around.source, lines, line: entry.line, now: failed?.now },
				target: { path: targetPath, ...around.target, lines: taken.block.lines.join('\n'), start: to, end: until },
			});
			// Typed into it, or synced, while the other note was written.
			await this.deletionNoteChanged(targetPath).catch((err: unknown) => console.error(err));
			// Shown where it went before the rows are drawn, so the focus is not first put on another entry.
			if (!failed) {
				await this.focusFollows(entry, targetPath, entry.kind, entry.onCalendar);
				this.follow(from, to, until);
			}
			this.reconcileDeletions(true);
			if (dropped) this.offerDropped(dropped);
			// In both notes, as its row and a notice now say; here comes why.
			if (failed) throw failed.err;
			const topic = placeTopic(targetPath, entry.title);
			this.speaker.drop(placeTopic(entry.path, entry.title));
			// A notice is read out by itself.
			if (this.confirmedOnScreen(from, to, until)) {
				this.announce(this.undoRowLabel(entry.title, entry.start, record.target), topic);
				return;
			}
			const range = formatRange(to, until, this.dateLocale());
			const said = end === undefined ? m.moved(entry.title, range) : m.datesChanged(entry.title, range);
			if (from) this.confirm(said, topic);
			else this.noticeWithUndo(said, DAY_LIST_STRINGS[this.settings.settingsLanguage].undoMoveLabel(entry.title), record.id, topic);
		}));
	}

	/**
	 * Adds `entry` under the `# kind` section of its start day's note, creating the note if needed:
	 * an event outside the hidden sub-heading's region, a to-do under it. Goes through the same
	 * queue and editor-first write as the other edits, so an unsaved edit in the open note is kept
	 * and the add can be undone there. A failure shows a notice with the title, so it can be retyped.
	 */
	async addEntry(entry: NewEntry, kind: string, onCalendar: boolean): Promise<void> {
		await this.queue((m) => m.couldNotAdd(entry.title), async () => {
			const level = this.subheadingLevel(kind);
			const added = await this.dailyNotes.withNote(entry.start, (note) =>
				rewriteNote(this.app, note.path, (text) => appendScheduleLine(text, kind, entry, this.settings.hiddenSubheading, onCalendar, level)),
			);
			if (added === null) new LastingNotice(this.messages().coreOffAdd);
		});
	}

	/**
	 * Makes `entry` end on `end`. An open note is edited in its editor, so the change can be undone
	 * there, is never overwritten by the editor's pending save, and reaches the calendar through
	 * `editor-change` at once. A closed note is edited on disk.
	 */
	async setEntryEnd(entry: EntryRef, end: DayKey): Promise<void> {
		await this.queue((m) => m.couldNotChange(entry.title), () => rewriteLine(this.app, entry.path, entry.line, (text) => this.holds(text, entry) ? setEntryEnd(text, entry.start, this.scheduleRules(), entry.line, end) : null));
	}

	/** Checks or unchecks `entry`'s task box, by the same write path as `setEntryEnd`; `written` hears when it is done, not when it fails. */
	async setEntryTask(entry: EntryRef, done: boolean, written: () => void = () => {}): Promise<void> {
		await this.queue((m) => m.couldNotChange(entry.title), () => rewriteLine(this.app, entry.path, entry.line, (text) => this.holds(text, entry) ? setEntryTask(text, entry.start, this.scheduleRules(), entry.line, done) : null).then(written));
	}

	/** Which list items of the note `file` the calendar does not read, for the empty day's hint; see `unreadItems`. */
	async unreadIn(file: TFile): Promise<UnreadItems | null> {
		const text = openEditor(this.app, file.path)?.getValue() ?? (await this.app.vault.cachedRead(file).catch(() => null));
		return text === null ? null : unreadItems(text, this.scheduleRules());
	}

	/** Whether `text` still has `entry` on its line; a stale line may now hold another entry or none. */
	private holds(text: string, entry: EntryRef): boolean {
		return parseSchedule(text, entry.start, this.scheduleRules()).some((e) => e.line === entry.line && e.title === entry.title);
	}

	/** How many sub-headings named `name` the daily notes have, by the metadata cache (see `countSubheadings`). */
	countSubheadings(name: string): number {
		let count = 0;
		for (const file of this.dailyNotes.all()) count += countSubheadings(this.app.metadataCache.getFileCache(file)?.headings ?? [], name);
		return count;
	}

	/** The level a new to-do sub-heading under `# kind` gets: the template's, or else the setting's. */
	private subheadingLevel(kind: string): number {
		const { hiddenSubheading, subheadingLevel } = this.settings;
		return templateSubheadingLevel(this.template.subheadings ?? [], kind, hiddenSubheading) ?? subheadingLevel;
	}

	private scheduleRules(): ScheduleRules {
		const { hiddenSubheading, plainItems } = this.settings;
		return { kinds: this.activeKinds().map((k) => k.name), hiddenSubheading, plainItems };
	}

	/** The enabled kinds the template has, in template order. */
	activeKinds(): Kind[] {
		return activeKinds(this.settings.kinds, this.template.h1s);
	}

	/**
	 * Re-reads the template's H1s and matches the stored kinds to them, saving only on a change (and
	 * not at all without `write`; see `showTakenSettings`).
	 * Returns whether the kinds or the template changed.
	 */
	async syncKinds(write = true): Promise<boolean> {
		const generation = ++this.syncGeneration;
		const before = this.template;
		const read = await this.dailyNotes.templateHeadings();
		if (generation !== this.syncGeneration) return false;
		const { settings } = this;
		let save = false;
		if (read.status === 'ok' && read.h1s.join('\n') !== settings.templateH1s.join('\n')) {
			settings.templateH1s = [...read.h1s];
			save = true;
		}
		const subheadings = read.subheadings ?? [];
		if (read.status === 'ok' && JSON.stringify(subheadings) !== JSON.stringify(settings.templateSubheadings)) {
			settings.templateSubheadings = [...subheadings];
			save = true;
		}
		this.template = kindsTemplate(read, settings.templateH1s, settings.templateSubheadings);
		const kinds = reconcileKinds(settings.kinds, this.template.h1s);
		const kindsChanged = kinds.length !== settings.kinds.length || kinds.some((k, i) => k !== settings.kinds[i]);
		if (kindsChanged) settings.kinds = kinds;
		if (write && (save || kindsChanged)) await this.persistSettings();
		return kindsChanged || before.status !== this.template.status || before.h1s.join('\n') !== this.template.h1s.join('\n');
	}

	/** Syncs the kinds with the template, then re-reads the daily notes. */
	async refresh(write = true): Promise<void> {
		this.refreshedFor = this.dailyNotes.signature();
		await this.rememberFormat(write);
		await this.syncKinds(write);
		await this.reloadEvents();
	}

	/**
	 * Notes the core Daily notes date format once notes are named in it, and the one before it, so
	 * notes still named in the old format are warned about and never get a second note for their
	 * day (see `confirmFormat`). Also rebuilds the daily note index here, off the render path.
	 */
	private async rememberFormat(write: boolean): Promise<void> {
		const format = this.dailyNotes.format();
		if (format === null || !confirmFormat(this.settings, format, this.dailyNotes.noteCount())) return;
		if (write) await this.persistSettings();
	}

	/**
	 * Obsidian does not update the core Daily notes options when the folder or template they name
	 * is renamed, so the calendar would go empty without saying why. Say it once, at the rename.
	 */
	private noticeMovedSetting(file: TAbstractFile, oldPath: string): void {
		if (file instanceof TFolder && oldPath !== '' && oldPath === this.dailyNotes.folder()) {
			new LastingNotice(this.messages().folderMoved(file.path), 'folder');
		} else if (file instanceof TFile && this.template.status === 'ok' && oldPath === this.template.path) {
			new LastingNotice(this.messages().templateMoved(file.path), 'template');
		}
	}

	async reloadEvents(): Promise<void> {
		await this.eventStore.reload();
		this.refreshViews();
	}

	refreshViews(): void {
		for (const view of this.calendarViews()) view.render();
	}

	private calendarViews(): CalendarView[] {
		return this.app.workspace
			.getLeavesOfType(VIEW_TYPE_SIDEBAR_CALENDAR)
			.map((leaf) => leaf.view)
			.filter((view): view is CalendarView => view instanceof CalendarView);
	}

	/**
	 * Has the calendar an edit was made in show the entry, now on the days from `start` to `end`: a
	 * selected day it covers, or else `start`, selected and in view. One that stays where it is does not.
	 */
	private follow(from: EditOrigin | undefined, start: DayKey, end: DayKey): void {
		if (from && !from.stays && !from.view.shows(start, end)) from.view.showDay(start);
	}

	/** Whether the calendar an edit was made in already shows it on the days from `start` to `end`; see `confirmedOnScreen`. */
	private confirmedOnScreen(from: EditOrigin | undefined, start: DayKey, end: DayKey): boolean {
		return confirmedOnScreen(Platform.isMobile, from?.view, start, end);
	}
}
