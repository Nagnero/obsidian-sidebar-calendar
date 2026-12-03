import { EditorView } from '@codemirror/view';
import { debounce, Editor, MarkdownView, Menu, Notice, Plugin, TAbstractFile, TFile, TFolder, WorkspaceLeaf } from 'obsidian';
import { VIEW_TYPE_SIDEBAR_CALENDAR } from './constants';
import { sanitizeSettings, SidebarCalendarSettings, SidebarCalendarSettingTab } from './settings';
import { activeKinds, Kind, kindsTemplate, reconcileKinds } from './settingsData';
import { DayKey, todayKey } from './date/dayKey';
import { DailyNotes, errorText, TemplateHeadings } from './data/DailyNotes';
import { assertEditable, createEditQueue } from './data/editQueue';
import { EventStore } from './data/EventStore';
import { appendScheduleLine, NewEntry, parseSchedule, putEntry, ScheduleRules, setEntryEnd, setEntryTask, takeEntry } from './data/parseSchedule';
import type { CalendarEvent } from './types';
import { appLocale, CalendarView } from './ui/CalendarView';
import { DurationModal } from './ui/DurationModal';
import { MoveModal } from './ui/MoveModal';

/** An entry as its context menu, its dialogs and their writes need it. */
type EntryRef = Pick<CalendarEvent, 'path' | 'line' | 'title' | 'start' | 'end' | 'onCalendar'>;

export default class SidebarCalendarPlugin extends Plugin {
	settings!: SidebarCalendarSettings;
	eventStore!: EventStore;
	dailyNotes!: DailyNotes;
	/** Runs entry edits one at a time; a failed one shows a notice. See `createEditQueue`. */
	private queue = createEditQueue((failure, err) => {
		console.error(err);
		new Notice(`${failure}: ${errorText(err)}`);
	});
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
		await this.loadSettings();
		this.dailyNotes = new DailyNotes(this.app);
		this.eventStore = new EventStore(this.app, this.dailyNotes, () => this.scheduleRules());

		this.registerView(VIEW_TYPE_SIDEBAR_CALENDAR, (leaf) => new CalendarView(leaf, this));

		this.addRibbonIcon('calendar-range', 'Open sidebar calendar', () => {
			void this.activateView();
		});

		this.addCommand({
			id: 'open-view',
			name: 'Open calendar',
			callback: () => {
				void this.activateView();
			},
		});

		this.addCommand({
			id: 'reload-events',
			name: 'Reload events',
			callback: async () => {
				await this.refresh();
				this.eventStore.logToConsole();
				new Notice(`Sidebar Calendar: ${this.eventStore.summary()}`);
			},
		});

		this.addSettingTab(new SidebarCalendarSettingTab(this.app, this));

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

		// Open the view the first time the plugin runs; afterwards the workspace layout restores it,
		// and a user who closed it opens it again from the ribbon or the command.
		this.app.workspace.onLayoutReady(() => {
			void this.refresh();
			if (!this.settings.viewOpened) void this.activateView(false);
		});
	}

	/**
	 * Keeps the calendar in sync with the vault. Bursts of changes (a sync, a bulk rename) are
	 * collapsed into one reload. A daily note is re-read when its content changes, and the kinds
	 * when the template's does; any markdown file appearing, disappearing or moving can add or
	 * remove a daily note or the template, so those always refresh. A daily note edited in the
	 * editor is re-read from the editor at once, since its file changes only when Obsidian saves it
	 * about two seconds later.
	 */
	private registerAutoRefresh(): void {
		const refresh = debounce(() => void this.refresh(), 300, true);
		const isMarkdown = (file: TAbstractFile) => file instanceof TFile && file.extension === 'md';
		// Any file or folder appearing, disappearing or moving can change which notes are daily notes.
		const vaultChanged = (file: TAbstractFile) => {
			this.dailyNotes.invalidate();
			if (isMarkdown(file) || file instanceof TFolder) refresh();
		};

		// Not reset by each keystroke, so the calendar keeps up with continuous typing.
		const renderEdit = debounce(() => this.refreshViews(), 50);
		// A pending refresh must not run, and save settings, after the plugin is unloaded.
		this.register(() => {
			refresh.cancel();
			renderEdit.cancel();
		});
		this.registerEvent(this.app.workspace.on('editor-change', (editor, { file }) => {
			const day = file ? this.dailyNotes.dayOf(file) : null;
			if (file && day !== null && this.eventStore.updateNote(file.path, day, editor.getValue())) renderEdit();
		}));

		this.registerEvent(this.app.metadataCache.on('changed', (file) => {
			if (this.dailyNotes.dayOf(file) !== null || file.path === this.dailyNotes.templatePath()) refresh();
		}));
		this.registerEvent(this.app.vault.on('create', vaultChanged));
		this.registerEvent(this.app.vault.on('delete', vaultChanged));
		this.registerEvent(this.app.vault.on('rename', (file, oldPath) => {
			// A renamed folder moves its notes without a per-file event.
			vaultChanged(file);
			this.noticeMovedSetting(file, oldPath);
		}));
		// Until the metadata cache has read every file once, `getFileCache` is null for some notes;
		// one refresh after that catches anything read before it.
		const resolved = this.app.metadataCache.on('resolved', () => {
			this.app.metadataCache.offref(resolved);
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

	async activateView(reveal = true): Promise<void> {
		const { workspace } = this.app;
		if (!this.settings.viewOpened) {
			this.settings.viewOpened = true;
			await this.saveData(this.settings);
		}

		let leaf: WorkspaceLeaf | null =
			workspace.getLeavesOfType(VIEW_TYPE_SIDEBAR_CALENDAR)[0] ?? null;
		if (!leaf) {
			leaf = workspace.getRightLeaf(false);
			if (!leaf) return;
			await leaf.setViewState({ type: VIEW_TYPE_SIDEBAR_CALENDAR, active: true });
		}
		if (reveal) await workspace.revealLeaf(leaf);
	}

	async loadSettings() {
		this.settings = sanitizeSettings(await this.loadData());
	}

	async saveSettings() {
		await this.saveData(this.settings);
		await this.reloadEvents();
	}

	/**
	 * Adds an entry's items to a context menu: "Change duration…" for an entry on the calendar (a
	 * to-do is meant for its one day) and "Move to date…" for either.
	 */
	addEntryItems(menu: Menu, entry: EntryRef): void {
		if (entry.onCalendar) {
			menu.addItem((item) =>
				item.setTitle('Change duration…').setIcon('calendar-range').onClick(() => {
					new DurationModal(this.app, entry, appLocale(), (end) => void this.setEntryEnd(entry, end)).open();
				}),
			);
		}
		menu.addItem((item) =>
			item.setTitle('Move to date…').setIcon('calendar-days').onClick(() => {
				new MoveModal(this.app, entry, appLocale(), (to) => void this.moveEntry(entry, to)).open();
			}),
		);
	}

	/**
	 * Moves `entry`, with its indented lines, to the daily note of `to` (created if missing), keeping
	 * its length, its kind, and whether it is a to-do. The new note gets it first, so a failure
	 * between the two writes leaves a copy rather than nothing.
	 */
	async moveEntry(entry: EntryRef, to: DayKey): Promise<void> {
		if (to === entry.start) return;
		await this.queue(`Could not move "${entry.title}"`, async () => {
			const rules = this.scheduleRules();
			const source = await this.noteText(entry.path);
			const taken = source !== null && this.holds(source, entry) ? takeEntry(source, entry.start, rules, entry.line, to) : null;
			if (!taken) {
				new Notice(`"${entry.title}" changed before it could be moved. Try again.`);
				return;
			}
			const target = await this.dailyNotes.noteFor(to);
			if (!target) {
				new Notice('Turn on the core daily notes plugin to move entries.');
				return;
			}
			if (target.path === entry.path) {
				new Notice(`"${entry.title}" stays where it is: with this daily note format, one note holds both dates.`);
				return;
			}
			// Checked before anything is written, so a note that cannot take the entry never costs it.
			const targetText = await this.noteText(target.path);
			if (targetText !== null) assertEditable(target.path, targetText);
			await this.rewriteNote(target.path, (text) => putEntry(assertEditable(target.path, text), taken.block, rules.hiddenSubheading));
			await this.rewriteNote(entry.path, (text) =>
				this.holds(text, entry) ? (takeEntry(text, entry.start, rules, entry.line, to)?.text ?? null) : null,
			);
		});
	}

	/**
	 * Adds `entry` under the `# kind` section of its start day's note, creating the note if needed:
	 * an event outside the hidden sub-heading's region, a to-do under it. Goes through the same
	 * queue and editor-first write as the other edits, so an unsaved edit in the open note is kept
	 * and the add can be undone there. A failure shows a notice with the title, so it can be retyped.
	 */
	async addEntry(entry: NewEntry, kind: string, onCalendar: boolean): Promise<void> {
		await this.queue(`Could not add "${entry.title}"`, async () => {
			const note = await this.dailyNotes.noteFor(entry.start);
			if (!note) {
				new Notice('Turn on the core daily notes plugin to add entries.');
				return;
			}
			const { hiddenSubheading } = this.settings;
			await this.rewriteNote(note.path, (text) => appendScheduleLine(assertEditable(note.path, text), kind, entry, hiddenSubheading, onCalendar));
		});
	}

	private async noteText(path: string): Promise<string | null> {
		const editor = this.openEditor(path);
		if (editor) return editor.getValue();
		const file = this.app.vault.getFileByPath(path);
		return file ? this.app.vault.read(file) : null;
	}

	/** Like `rewriteEntryLine` for a change of any size: an open editor gets only the changed span. */
	private async rewriteNote(path: string, rewrite: (text: string) => string | null): Promise<void> {
		const editor = this.openEditor(path);
		if (editor) {
			const before = editor.getValue();
			const next = rewrite(before);
			if (next === null || next === before) return;
			let from = 0;
			while (from < before.length && from < next.length && before[from] === next[from]) from++;
			let tail = 0;
			while (tail < before.length - from && tail < next.length - from && before[before.length - 1 - tail] === next[next.length - 1 - tail]) tail++;
			editor.replaceRange(next.slice(from, next.length - tail), editor.offsetToPos(from), editor.offsetToPos(before.length - tail));
			return;
		}
		const file = this.app.vault.getFileByPath(path);
		if (!file) throw new Error(`${path} was not found`);
		await this.app.vault.process(file, (text) => rewrite(text) ?? text);
	}

	/**
	 * Makes `entry` end on `end`. An open note is edited in its editor, so the change can be undone
	 * there, is never overwritten by the editor's pending save, and reaches the calendar through
	 * `editor-change` at once. A closed note is edited on disk.
	 */
	async setEntryEnd(entry: EntryRef, end: DayKey): Promise<void> {
		await this.queue(`Could not change "${entry.title}"`, () => this.rewriteEntryLine(entry, (text) => setEntryEnd(text, entry.start, this.scheduleRules(), entry.line, end)));
	}

	/** Checks or unchecks `entry`'s task box, by the same write path as `setEntryEnd`. */
	async setEntryTask(entry: EntryRef, done: boolean): Promise<void> {
		await this.queue(`Could not change "${entry.title}"`, () => this.rewriteEntryLine(entry, (text) => setEntryTask(text, entry.start, this.scheduleRules(), entry.line, done)));
	}

	/** Whether `text` still has `entry` on its line; a stale line may now hold another entry or none. */
	private holds(text: string, entry: EntryRef): boolean {
		return parseSchedule(text, entry.start, this.scheduleRules()).some((e) => e.line === entry.line && e.title === entry.title);
	}

	private async rewriteEntryLine(entry: EntryRef, rewrite: (text: string) => string | null): Promise<void> {
		const checked = (text: string) => (this.holds(text, entry) ? rewrite(text) : null);
		const editor = this.openEditor(entry.path);
		if (editor) {
			const next = checked(editor.getValue());
			if (next !== null) editor.setLine(entry.line, next.split(/\r?\n/)[entry.line] ?? '');
			return;
		}
		const file = this.app.vault.getFileByPath(entry.path);
		if (file) await this.app.vault.process(file, (text) => checked(text) ?? text);
	}

	/** The editor of a view that has the note at `path` open, if any. */
	private openEditor(path: string): Editor | null {
		for (const leaf of this.app.workspace.getLeavesOfType('markdown')) {
			// A leaf not shown since startup holds a placeholder view without an editor.
			const { file, editor } = leaf.view as Partial<MarkdownView>;
			if (file?.path === path && editor) return editor;
		}
		return null;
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
	 * Re-reads the template's H1s and matches the stored kinds to them, saving only on a change.
	 * Returns whether the kinds or the template changed.
	 */
	async syncKinds(): Promise<boolean> {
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
		this.template = kindsTemplate(read, settings.templateH1s);
		const kinds = reconcileKinds(settings.kinds, this.template.h1s);
		const kindsChanged = kinds.length !== settings.kinds.length || kinds.some((k, i) => k !== settings.kinds[i]);
		if (kindsChanged) settings.kinds = kinds;
		if (save || kindsChanged) await this.saveData(settings);
		return kindsChanged || before.status !== this.template.status || before.h1s.join('\n') !== this.template.h1s.join('\n');
	}

	/** Syncs the kinds with the template, then re-reads the daily notes. */
	async refresh(): Promise<void> {
		this.refreshedFor = this.dailyNotes.signature();
		await this.syncKinds();
		await this.reloadEvents();
	}

	/**
	 * Obsidian does not update the core Daily notes options when the folder or template they name
	 * is renamed, so the calendar would go empty without saying why. Say it once, at the rename.
	 */
	private noticeMovedSetting(file: TAbstractFile, oldPath: string): void {
		if (file instanceof TFolder && oldPath !== '' && oldPath === this.dailyNotes.folder()) {
			new Notice(`The daily notes folder moved to "${file.path}". Update the folder in Settings → Daily notes so the calendar finds the notes there.`);
		} else if (file instanceof TFile && this.template.status === 'ok' && oldPath === this.template.path) {
			new Notice(`The daily notes template moved to "${file.path}". Update the template in Settings → Daily notes.`);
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
}

