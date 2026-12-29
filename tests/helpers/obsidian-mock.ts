/**
 * Just enough of the `obsidian` module for `DailyNotes` and the dialogs, with a vault that behaves the way
 * Obsidian's does as far as these tests need: lookups by exact path, `create`/`createFolder` that
 * throw when the path exists or its parent folder does not, and optionally a case-insensitive
 * file system (Windows, macOS) that also refuses a name differing only in case.
 */
import moment from 'moment';
import 'moment/locale/ko';

// Loading a locale makes it the current one; tests run as an English app unless they say otherwise.
moment.locale('en');

export { moment };

export function normalizePath(path: string): string {
	const p = path.replace(/[\\/]+/g, '/').replace(/^\/+|\/+$/g, '').replace(/[\u00A0\u202F]/g, ' ').normalize('NFC');
	return p === '' ? '/' : p;
}

export const notices: string[] = [];

/** How long each of `notices` shows: undefined for Obsidian's own time, 0 until it is clicked. */
export const durations: (number | undefined)[] = [];

export class Notice {
	constructor(message: string, duration?: number) {
		notices.push(message);
		durations.push(duration);
	}
	hide(): void {}
}

export class TAbstractFile {
	parent: TFolder | null = null;
	constructor(public path: string) {}
	get name(): string {
		return this.path.slice(this.path.lastIndexOf('/') + 1);
	}
}

export class TFile extends TAbstractFile {
	get extension(): string {
		return this.name.includes('.') ? this.name.slice(this.name.lastIndexOf('.') + 1) : '';
	}
	get basename(): string {
		return this.name.includes('.') ? this.name.slice(0, this.name.lastIndexOf('.')) : this.name;
	}
}

export class TFolder extends TAbstractFile {
	children: TAbstractFile[] = [];
}

export class App {}

/** A plugin with its data.json in the vault's adapter, read and written as Obsidian's `loadData` and `saveData` do. */
export class Plugin {
	constructor(public app: { vault: { adapter: { read(path: string): Promise<string>; write(path: string, text: string): Promise<void> } } }, public manifest: { id: string; dir: string }) {}
	async loadData(): Promise<unknown> {
		try {
			return JSON.parse(await this.app.vault.adapter.read(`${this.manifest.dir}/data.json`));
		} catch (err) {
			return (err as { code?: string }).code === 'ENOENT' ? null : undefined;
		}
	}
	async saveData(data: unknown): Promise<void> {
		await this.app.vault.adapter.write(`${this.manifest.dir}/data.json`, JSON.stringify(data, null, 2));
	}
	addCommand(): void {}
	removeCommand(): void {}
	addRibbonIcon(): FakeElement {
		return new FakeElement('DIV', new FakeDocument());
	}
	addSettingTab(): void {}
	register(): void {}
	registerView(): void {}
	registerEvent(): void {}
	registerInterval(): void {}
	registerEditorExtension(): void {}
}

/** Only there to be extended or compared with; no test draws them. */
export class ItemView {}
export class Menu {}
export class Scope {}
export class Setting {}
export class SuggestModal {}
export class WorkspaceLeaf {}
export class WorkspaceWindow {}
export class PluginSettingTab {
	containerEl = { isShown: () => false };
}
export const Keymap = { isModEvent: () => false };
export const setIcon = (): void => {};
export const setTooltip = (): void => {};
/** False, so the first run does not open the calendar. */
export const requireApiVersion = (): boolean => false;

/** Runs `fn` at once: what is tested is what happens, not how long it is held back. */
export function debounce<A extends unknown[]>(fn: (...args: A) => unknown) {
	return Object.assign((...args: A) => void fn(...args), { cancel: () => {}, run: () => {} });
}

/**
 * The device the code under test runs on; a test sets what it needs and puts it back. Not in
 * Obsidian's typings, `hasPhysicalKeyboard` decides what its `Modal.open` focuses (see `Modal`).
 */
export const Platform = { isMobile: false, isPhone: false, hasPhysicalKeyboard: true };

interface ElementOptions {
	cls?: string;
	text?: string;
	type?: string;
	attr?: Record<string, string | number>;
	prepend?: boolean;
}

/** The document a dialog's elements are in, which knows which of them has the focus and tells its `focusin` listeners. */
export class FakeDocument {
	activeElement: FakeElement | null = null;
	defaultView = { setTimeout: (fn: () => void) => setTimeout(fn, 0) };
	focusin: ((evt: { target: FakeElement }) => void)[] = [];
	addEventListener(type: string, fn: (evt: { target: FakeElement }) => void): void {
		if (type === 'focusin') this.focusin.push(fn);
	}
	removeEventListener(type: string, fn: (evt: { target: FakeElement }) => void): void {
		if (type === 'focusin') this.focusin = this.focusin.filter((f) => f !== fn);
	}
}

/** Elements focusable without a `tabindex`. */
const NATIVE = new Set(['A', 'BUTTON', 'INPUT', 'SELECT', 'TEXTAREA']);

/** Just enough of an element for a dialog's `onOpen`: children, attributes, listeners and focus. */
export class FakeElement {
	children: FakeElement[] = [];
	parent: FakeElement | null = null;
	attrs: Record<string, string> = {};
	cls: string;
	text: string;
	type: string;
	id = '';
	value = '';
	min = '';
	max = '';
	disabled = false;
	selected = false;
	listeners: Record<string, ((evt: unknown) => void)[]> = {};
	constructor(public tagName: string, public doc: FakeDocument, opts: ElementOptions = {}) {
		this.cls = opts.cls ?? '';
		this.text = opts.text ?? '';
		this.type = opts.type ?? '';
		for (const [name, value] of Object.entries(opts.attr ?? {})) this.attrs[name] = String(value);
	}
	/** As in a browser, the `tabindex` attribute's, and set, it sets that attribute. */
	get tabIndex(): number {
		return this.attrs.tabindex !== undefined ? Number(this.attrs.tabindex) : NATIVE.has(this.tagName) ? 0 : -1;
	}
	set tabIndex(value: number) {
		this.attrs.tabindex = String(value);
	}
	createEl(tag: string, opts?: ElementOptions): FakeElement {
		const child = new FakeElement(tag.toUpperCase(), this.doc, opts);
		child.parent = this;
		if (opts?.prepend) this.children.unshift(child);
		else this.children.push(child);
		return child;
	}
	createDiv(opts?: ElementOptions): FakeElement {
		return this.createEl('div', opts);
	}
	createSpan(opts?: ElementOptions): FakeElement {
		return this.createEl('span', opts);
	}
	/** The window the element is in, whose timers are the test's own, so `mock.timers` drives them. */
	get win() {
		return { setTimeout: (fn: () => void, ms?: number) => setTimeout(fn, ms), clearTimeout: (id: ReturnType<typeof setTimeout>) => clearTimeout(id) };
	}
	setText(text: string): void {
		this.text = text;
	}
	appendText(text: string): void {
		this.text += text;
	}
	setCssProps(): void {}
	addClass(cls: string): void {
		this.cls = `${this.cls} ${cls}`.trim();
	}
	setAttr(name: string, value: string | number | boolean): void {
		this.attrs[name] = String(value);
	}
	addEventListener(type: string, fn: (evt: unknown) => void): void {
		(this.listeners[type] ??= []).push(fn);
	}
	dispatchEvent(evt: { type: string }): boolean {
		for (const fn of [...(this.listeners[evt.type] ?? [])]) fn(evt);
		return true;
	}
	/** As in a browser, the element's own `focus` listeners hear only of a focus it did not have. */
	focus(): void {
		const had = this.doc.activeElement === this;
		this.doc.activeElement = this;
		for (const fn of this.doc.focusin) fn({ target: this });
		if (!had) for (const fn of this.listeners.focus ?? []) fn({ target: this });
	}
	select(): void {
		this.selected = true;
	}
	empty(): void {
		this.children = [];
	}
	remove(): void {
		if (this.parent) this.parent.children = this.parent.children.filter((child) => child !== this);
	}
	isShown(): boolean {
		return true;
	}
	contains(node: unknown): boolean {
		return node === this || this.children.some((child) => child.contains(node));
	}
	querySelectorAll(): FakeElement[] {
		return this.children.flatMap((child) => [child, ...child.querySelectorAll()]);
	}
}

/**
 * A dialog with a title and content in its own document; `close` runs `onClose`, and `open` does
 * what Obsidian's does (1.12.7 and 1.15.1, read from its app.js): it runs `onOpen`, then, on a
 * device with a physical keyboard, focuses the first element of `modalEl` that matches
 * `a[href], button, input, select, textarea, [contenteditable], [tabindex]`, each
 * `:not([disabled]):not([tabindex="-1"])`.
 */
export class Modal {
	modalEl: FakeElement;
	titleEl: FakeElement;
	contentEl: FakeElement;
	constructor(public app: App) {
		this.modalEl = new FakeElement('DIV', new FakeDocument());
		this.titleEl = this.modalEl.createDiv({ cls: 'modal-title' });
		this.contentEl = this.modalEl.createDiv({ cls: 'modal-content' });
	}
	setTitle(title: string): this {
		this.titleEl.setText(title);
		return this;
	}
	open(): void {
		this.onOpen();
		if (!Platform.hasPhysicalKeyboard) return;
		this.modalEl
			.querySelectorAll()
			.find((el) => !el.disabled && el.attrs.tabindex !== '-1' && (NATIVE.has(el.tagName) || el.attrs.tabindex !== undefined))
			?.focus();
	}
	close(): void {
		this.onClose();
	}
	onOpen(): void {}
	onClose(): void {}
}

interface MockOptions {
	files: Record<string, string>;
	folders?: string[];
	daily?: { folder?: string; format?: string; template?: string } | null;
	insensitiveFs?: boolean;
	/** Paths whose read throws, like a file a sync service has not downloaded. */
	unreadable?: string[];
	/** Obsidian's "Default location for new notes" when it is a folder; the root otherwise. */
	newFileFolder?: string;
	/** Paths the metadata cache has not indexed yet, as while Obsidian starts or after a sync. */
	uncached?: string[];
}

export function mockApp(opts: MockOptions) {
	const root = new TFolder('');
	const byPath = new Map<string, TAbstractFile>([['', root]]);
	const contents = new Map<string, string>();
	const log: string[] = [];

	const clash = (path: string) =>
		opts.insensitiveFs === true && [...byPath.keys()].some((p) => p !== '' && p.toLowerCase() === path.toLowerCase());
	const parentOf = (path: string) => {
		const parent = byPath.get(path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '');
		return parent instanceof TFolder ? parent : null;
	};
	const add = (node: TAbstractFile) => {
		const parent = parentOf(node.path);
		if (!parent) throw new Error(`ENOENT: no folder for ${node.path}`);
		node.parent = parent;
		parent.children.push(node);
		byPath.set(node.path, node);
	};
	const addFolderTree = (path: string) => {
		const parts = path.split('/');
		for (let i = 1; i <= parts.length; i++) {
			const p = parts.slice(0, i).join('/');
			if (!byPath.has(p)) add(new TFolder(p));
		}
	};
	for (const folder of opts.folders ?? []) addFolderTree(folder);
	for (const [path, text] of Object.entries(opts.files)) {
		if (path.includes('/')) addFolderTree(path.slice(0, path.lastIndexOf('/')));
		add(new TFile(path));
		contents.set(path, text);
	}

	const tick = () => new Promise((resolve) => setTimeout(resolve, 1));
	const vault = {
		getRoot: () => root,
		getAbstractFileByPath: (path: string) => byPath.get(path) ?? null,
		getFileByPath: (path: string) => {
			const file = byPath.get(path);
			return file instanceof TFile ? file : null;
		},
		getMarkdownFiles: () => [...byPath.values()].filter((f): f is TFile => f instanceof TFile && f.extension === 'md'),
		async createFolder(path: string) {
			await tick();
			if (byPath.has(path) || clash(path)) throw new Error('Folder already exists.');
			add(new TFolder(path));
			log.push(`mkdir ${path}`);
		},
		async create(path: string, text: string) {
			await tick();
			if (byPath.has(path) || clash(path)) throw new Error('File already exists.');
			const file = new TFile(path);
			add(file);
			contents.set(path, text);
			log.push(`create ${path}`);
			return file;
		},
		async read(file: TFile) {
			if (opts.unreadable?.includes(file.path)) throw new Error('EACCES');
			return contents.get(file.path) ?? '';
		},
		async cachedRead(file: TFile) {
			reads.set(file.path, (reads.get(file.path) ?? 0) + 1);
			return contents.get(file.path) ?? '';
		},
		async process(file: TFile, fn: (text: string) => string) {
			const next = fn(contents.get(file.path) ?? '');
			contents.set(file.path, next);
			return next;
		},
	};
	const uncached = new Set(opts.uncached ?? []);
	/** Reads per path, to tell a note read from the file from one whose headings the cache gave. */
	const reads = new Map<string, number>();
	const metadataCache = {
		getFirstLinkpathDest: (link: string) => {
			const file = byPath.get(link.endsWith('.md') ? link : `${link}.md`);
			return file instanceof TFile ? file : null;
		},
		/** Headings as Obsidian's cache lists them, from the text as it is now; null while `uncached`. */
		getFileCache: (file: TFile) => {
			if (uncached.has(file.path) || !contents.has(file.path)) return null;
			const headings = (contents.get(file.path) ?? '')
				.split('\n')
				.map((line) => /^(#{1,6})\s+(.*?)\s*$/.exec(line))
				.filter((match) => match !== null)
				.map((match) => ({ level: match[1]?.length ?? 1, heading: match[2] ?? '' }));
			return headings.length > 0 ? { headings } : {};
		},
	};
	const state = { daily: opts.daily === undefined ? {} : opts.daily };
	const fileManager = {
		getNewFileParent: () => {
			const folder = byPath.get(opts.newFileFolder ?? '');
			return folder instanceof TFolder ? folder : root;
		},
		async trashFile(file: TAbstractFile) {
			await tick();
			byPath.delete(file.path);
			contents.delete(file.path);
			if (file.parent) file.parent.children = file.parent.children.filter((child) => child !== file);
			log.push(`trash ${file.path}`);
		},
	};
	const app = {
		vault,
		metadataCache,
		fileManager,
		internalPlugins: {
			getPluginById: (id: string) =>
				id === 'daily-notes' ? { enabled: state.daily !== null, instance: { options: { ...state.daily } } } : null,
		},
	};
	/** Adds a file behind the app's back, as sync or the core plugin would. */
	const addFile = (path: string, text: string) => {
		add(new TFile(path));
		contents.set(path, text);
	};
	return {
		app,
		vault,
		contents,
		log,
		addFile,
		reads,
		/** The metadata cache indexes `path`, as it does some time after Obsidian starts or a sync. */
		index: (path: string) => uncached.delete(path),
		setDaily: (next: MockOptions['daily']) => (state.daily = next ?? null),
	};
}
