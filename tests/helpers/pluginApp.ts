/**
 * The plugin running in a fake app: notes and data.json in memory, and tabs that hold notes as
 * Obsidian's `MarkdownView` does (1.12.7 and 1.15.1, read from its app.js). A tab has one text per
 * mode. Only the current mode's text is saved, replaced when the file changes, and given to other
 * tabs of the note, so in reading view the editor is hidden and what is written into it goes nowhere.
 */
import type { App, PluginManifest } from 'obsidian';
import type * as Mock from './obsidian-mock';

const { mockApp, TFile } = (await import('obsidian')) as unknown as typeof Mock;
const { default: SidebarCalendarPlugin } = await import('../../src/main');

const globals = globalThis as unknown as { sleep: (ms: number) => Promise<void>; window: unknown };
globals.sleep = (ms) => new Promise((resolve) => setTimeout(resolve, Math.min(ms, 1)));
globals.window = { setInterval: () => 0 };
// A notice with a button: its words are what the tests look at.
Object.assign(globalThis, {
	createFragment: (fill: (frag: unknown) => void) => {
		const words: string[] = [];
		const createEl = (opts?: { text?: string }) => (words.push(opts?.text ?? ''), { addEventListener: () => {} });
		fill({ createSpan: createEl, createEl: (_tag: string, opts?: { text?: string }) => createEl(opts) });
		return words.join(' | ');
	},
});

export const DIR = '.obsidian/plugins/sidebar-calendar';
export const DATA = `${DIR}/data.json`;

type Mode = 'source' | 'preview';
type Listener = (...args: unknown[]) => void;

class Events {
	private listeners = new Map<string, Listener[]>();
	on(name: string, fn: Listener) {
		this.listeners.set(name, [...(this.listeners.get(name) ?? []), fn]);
		return { name, fn };
	}
	offref(ref: { name: string; fn: Listener }): void {
		this.listeners.set(ref.name, (this.listeners.get(ref.name) ?? []).filter((fn) => fn !== ref.fn));
	}
	trigger(name: string, ...args: unknown[]): void {
		for (const fn of this.listeners.get(name) ?? []) fn(...args);
	}
}

/** A tab with a note open. */
export class Tab {
	saving = false;
	/** The text as last loaded; null while the tab still reads its note, when its editor is empty. */
	data: string | null = '';
	/** Makes the next saves fail, as a locked file does. */
	failSaves = false;
	/** The editor's texts before each change of it, for Ctrl+Z. */
	private history: string[] = [];
	private texts: Record<Mode, string>;
	private savedText: string;
	editor = {
		getValue: () => this.texts.source,
		setLine: (line: number, text: string) => {
			this.edit(this.texts.source.split('\n').map((old, i) => (i === line ? text : old)).join('\n'));
		},
		offsetToPos: (offset: number) => offset,
		replaceRange: (text: string, from: number, to: number) => {
			this.edit(this.texts.source.slice(0, from) + text + this.texts.source.slice(to));
		},
	};
	constructor(private env: Env, readonly file: { path: string }, private mode: Mode) {
		this.savedText = env.contents.get(file.path) ?? '';
		this.texts = { source: this.savedText, preview: this.savedText };
	}
	/** Puts the tab back to before its note was read, and gives the function that ends the loading. */
	loading(): () => void {
		this.data = null;
		this.texts = { source: '', preview: '' };
		return () => {
			this.data = this.savedText = this.env.contents.get(this.file.path) ?? '';
			this.texts = { source: this.savedText, preview: this.savedText };
		};
	}
	getMode(): Mode {
		return this.mode;
	}
	getViewData(): string {
		return this.texts[this.mode];
	}
	/** Typing in the editor, or a write into it; saved only by `save`, which Obsidian calls about two seconds later. */
	edit(text: string): void {
		this.history.push(this.texts.source);
		this.setSource(text);
	}
	/** Ctrl+Z in the editor; returns whether there was something to undo. */
	undo(): boolean {
		const text = this.history.pop();
		if (text !== undefined) this.setSource(text);
		return text !== undefined;
	}
	private setSource(text: string): void {
		this.texts.source = text;
		this.env.workspace.trigger('editor-change', this.editor, this);
		if (this.mode === 'source') this.share();
	}
	/** A box ticked in reading view, which saves at once. */
	tick(text: string): Promise<void> {
		this.texts.preview = text;
		this.share();
		return this.save();
	}
	private share(): void {
		for (const tab of this.env.tabs) if (tab !== this && tab.file.path === this.file.path) tab.show(this.getViewData());
	}
	show(text: string): void {
		this.texts[this.mode] = text;
		if (this.mode === 'source') this.env.workspace.trigger('editor-change', this.editor, this);
	}
	fileChanged(text: string): void {
		if (this.saving || this.data === null) return;
		this.savedText = text;
		this.show(text);
	}
	async save(): Promise<void> {
		const text = this.getViewData();
		if (this.saving || this.data === null || text === this.savedText) return;
		this.saving = true;
		await new Promise((resolve) => setTimeout(resolve, 5));
		try {
			if (this.failSaves) throw new Error('EBUSY');
			this.savedText = text;
			this.env.write(this.file.path, text);
		} finally {
			this.saving = false;
		}
	}
	/** Saves, then shows the text that was saved in the other mode. */
	async setMode(mode: Mode): Promise<void> {
		const text = this.getViewData();
		if (this.mode === 'source') await this.save();
		this.mode = mode;
		this.texts[mode] = text;
	}
}

type Env = ReturnType<typeof environment>;

function environment(files: Record<string, string>) {
	const unreadable = new Set<string>();
	const mock = mockApp({ files: { 'T.md': '# Work\n\n# Home\n', ...files }, daily: { template: 'T' } });
	const workspace = new Events();
	const vaultEvents = new Events();
	const cacheEvents = new Events();
	const tabs: Tab[] = [];
	/** Paths in the order they were written on disk. */
	const writes: string[] = [];
	const write = (path: string, text: string) => {
		mock.contents.set(path, text);
		writes.push(path);
		const file = mock.vault.getFileByPath(path) ?? new TFile(path);
		for (const tab of tabs) if (tab.file.path === path) tab.fileChanged(text);
		vaultEvents.trigger('modify', file);
		cacheEvents.trigger('changed', file, text);
	};
	const data = new Map<string, string>();
	const blocked = { copy: false };
	const adapter = {
		exists: async (path: string) => data.has(path),
		read: async (path: string) => {
			const text = data.get(path);
			if (text === undefined) throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' });
			return text;
		},
		write: async (path: string, text: string) => void data.set(path, text),
		copy: async (from: string, to: string) => {
			if (blocked.copy) throw new Error('ENOSPC');
			data.set(to, data.get(from) ?? '');
		},
	};
	const readable = (path: string) => {
		if (unreadable.has(path)) throw new Error('EACCES');
		return mock.contents.get(path) ?? '';
	};
	const app = {
		...mock.app,
		metadataCache: Object.assign(cacheEvents, mock.app.metadataCache),
		vault: Object.assign(vaultEvents, mock.vault, {
			adapter,
			configDir: '.obsidian',
			read: async (file: { path: string }) => readable(file.path),
			cachedRead: async (file: { path: string }) => readable(file.path),
			process: async (file: { path: string }, fn: (text: string) => string) => {
				const next = fn(readable(file.path));
				if (next !== mock.contents.get(file.path)) write(file.path, next);
				return next;
			},
		}),
		workspace: Object.assign(workspace, {
			getLeavesOfType: (type: string) => (type === 'markdown' ? tabs.map((view) => ({ view })) : []),
			onLayoutReady: (fn: () => void) => fn(),
		}),
	};
	return { app, contents: mock.contents, workspace, tabs, writes, write, data, blocked, unreadable };
}

/** Starts the plugin on `files`, with the template `T.md` and `data.json` holding `settings` (text is written as it is). */
export async function startPlugin(files: Record<string, string>, settings?: string | object) {
	const env = environment(files);
	if (settings !== undefined) env.data.set(DATA, typeof settings === 'string' ? settings : JSON.stringify(settings));
	const plugin = new SidebarCalendarPlugin(env.app as unknown as App, { id: 'sidebar-calendar', dir: DIR } as PluginManifest);
	const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 25));
	await plugin.onload();
	await settle();
	return {
		...env,
		plugin,
		/** Waits for what an event set off. */
		settle,
		disk: (path: string) => env.contents.get(path),
		saved: () => JSON.parse(env.data.get(DATA) ?? 'null') as Record<string, unknown>,
		open: (path: string, mode: Mode) => {
			const tab = new Tab(env, env.app.vault.getFileByPath(path) ?? new TFile(path), mode);
			env.tabs.push(tab);
			return tab;
		},
		titles: () => plugin.eventStore.getEvents().map((e) => `${e.start} ${e.title}:${e.task}`),
		entry: (title: string) => {
			const found = plugin.eventStore.getEvents().find((e) => e.title === title);
			if (!found) throw new Error(`no entry ${title}`);
			return found;
		},
	};
}
