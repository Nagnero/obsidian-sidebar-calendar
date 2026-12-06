import { App, SuggestModal } from 'obsidian';
import { kindColorCss } from '../kindColor';
import type { Kind } from '../settingsData';

/**
 * Picks the category an entry moves to, from `kinds` in template order, each with its color as in
 * the add dialog. Typing narrows the list; the arrows and Enter choose, Escape closes.
 */
export class KindModal extends SuggestModal<Kind> {
	constructor(
		app: App,
		private kinds: readonly Kind[],
		prompt: string,
		private onChoose: (kind: string) => void,
	) {
		super(app);
		this.setPlaceholder(prompt);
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
