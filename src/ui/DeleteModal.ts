import { App, Modal } from 'obsidian';
import type { CalendarStrings } from '../i18n';
import { trapFocus } from './trapFocus';

/**
 * Asks before an entry is deleted, naming it and its days. The focus starts on Cancel, so a
 * stray Enter closes the dialog; the delete needs Tab to its button, a click, or its Enter. Escape
 * closes without deleting.
 */
export class DeleteModal extends Modal {
	constructor(
		app: App,
		private t: CalendarStrings,
		private title: string,
		private range: string,
		private onConfirm: () => void,
	) {
		super(app);
	}

	/** Lets the focus out again; see `trapFocus`. */
	private releaseFocus = () => {};

	onOpen(): void {
		this.releaseFocus = trapFocus(this.modalEl);
		this.setTitle(this.t.deleteHeading);
		this.contentEl.createEl('p', { cls: 'sidebar-calendar__delete-message', text: this.t.deleteMessage(this.title, this.range) });
		const buttons = this.contentEl.createDiv({ cls: 'modal-button-container' });
		const cancel = buttons.createEl('button', { cls: 'sidebar-calendar__delete-cancel', text: this.t.cancel });
		cancel.addEventListener('click', () => this.close());
		const confirm = buttons.createEl('button', { cls: 'mod-warning sidebar-calendar__delete-confirm', text: this.t.delete });
		confirm.addEventListener('click', () => {
			this.close();
			this.onConfirm();
		});
		cancel.focus();
	}

	onClose(): void {
		this.releaseFocus();
		this.contentEl.empty();
	}
}
