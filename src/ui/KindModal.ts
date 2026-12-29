import { App, SuggestModal } from 'obsidian';
import { kindColorCss } from '../kindColor';
import type { Kind } from '../settingsData';
import { trapFocus } from './trapFocus';

/**
 * Picks the category an entry moves to, from `kinds` in template order, each with its color as in
 * the add dialog. Typing narrows the list; the arrows and Enter choose, Escape closes. The focus
 * stays in it, as in the other dialogs (see `trapFocus`).
 */
export class KindModal extends SuggestModal<Kind> {
	/** Lets the focus out again; see `trapFocus`. */
	private releaseFocus: () => void = () => {};

	constructor(
		app: App,
		private kinds: readonly Kind[],
		prompt: string,
		private onChoose: (kind: string) => void,
	) {
		super(app);
		this.setPlaceholder(prompt);
		// A list of suggestions shows no title; its dialog is still named by one (see `openDialog`).
		this.setTitle(prompt);
		this.titleEl.addClass('sidebar-calendar__sr-only');
		this.modalEl.prepend(this.titleEl);
	}

	async onOpen(): Promise<void> {
		this.releaseFocus = trapFocus(this.modalEl);
		await super.onOpen();
	}

	onClose(): void {
		this.releaseFocus();
		super.onClose();
	}

	getSuggestions(query: string): Kind[] {
		const typed = query.trim().toLowerCase();
		return this.kinds.filter((kind) => kind.name.toLowerCase().includes(typed));
	}

	renderSuggestion(kind: Kind, el: HTMLElement): void {
		el.addClass('sidebar-calendar__kind-suggestion');
		const swatch = el.createSpan({ cls: 'sidebar-calendar__kind-swatch' });
		const color = kindColorCss(kind.color);
		if (color) swatch.setCssProps({ '--sidebar-calendar-bar-color': color });
		el.appendText(kind.name);
	}

	onChooseSuggestion(kind: Kind): void {
		this.onChoose(kind.name);
	}
}
