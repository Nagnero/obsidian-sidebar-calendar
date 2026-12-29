import { App, Modal } from 'obsidian';
import type { CalendarStrings } from '../i18n';
import { trapFocus } from './trapFocus';

/**
 * Asks for an entry's new title, with the title as written in the note in the field, selected. Enter
 * or Save writes it; Escape closes. An empty title, or one the line cannot take (`writable`), is shown in the dialog and cannot be saved. The title stays as typed, markup and all.
 */
export class TitleModal extends Modal {
	constructor(
		app: App,
		private t: CalendarStrings,
		private title: string,
		/** Whether the line can take a title and still be read with its own days and checkbox. */
		private writable: (title: string) => boolean,
		private onSubmit: (title: string) => void,
	) {
		super(app);
	}

	/** Lets the focus out again; see `trapFocus`. */
	private releaseFocus = () => {};

	onOpen(): void {
		this.releaseFocus = trapFocus(this.modalEl);
		this.setTitle(this.t.editTitleHeading);
		const input = this.contentEl.createEl('input', {
			type: 'text',
			cls: 'sidebar-calendar__entry-input',
			attr: { placeholder: this.t.titlePlaceholder },
		});
		input.value = this.title;
		const problem = this.contentEl.createDiv({ cls: 'sidebar-calendar__entry-problem', attr: { 'aria-live': 'polite' } });
		const buttons = this.contentEl.createDiv({ cls: 'modal-button-container' });
		const save = buttons.createEl('button', { cls: 'mod-cta', text: this.t.save });
		const reason = () => {
			const typed = input.value.trim();
			if (typed === '' || /[\r\n]/.test(input.value)) return this.t.titleEmpty;
			return this.writable(typed) ? null : this.t.titleReadsDifferently;
		};
		const update = () => {
			const why = reason();
			problem.setText(why ?? '');
			save.disabled = why !== null;
		};
		const submit = () => {
			if (reason() !== null) return;
			this.close();
			if (input.value.trim() !== this.title) this.onSubmit(input.value.trim());
		};
		input.addEventListener('input', update);
		input.addEventListener('keydown', (evt) => {
			// Enter also confirms a Korean or Japanese IME composition; only a plain Enter submits.
			if (evt.key !== 'Enter' || evt.isComposing) return;
			evt.preventDefault();
			submit();
		});
		save.addEventListener('click', submit);
		update();
		input.focus();
		input.select();
	}

	onClose(): void {
		this.releaseFocus();
		this.contentEl.empty();
	}
}
