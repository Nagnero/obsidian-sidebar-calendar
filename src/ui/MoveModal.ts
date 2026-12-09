import { App, Modal } from 'obsidian';
import { addDays, DayKey, diffDays, parseDayKey, todayKey } from '../date/dayKey';
import type { CalendarStrings } from '../i18n';
import { trapFocus } from './trapFocus';
import type { EntryRange } from './DurationModal';
import { formatRange } from '../date/formatDay';
import { DATE_FIELD_MAX, startYearsOver } from './dateField';
import { FIRST_DAY, FIRST_YEAR, inBounds, LAST_YEAR } from './durationDates';

/**
 * Asks which day an entry should start on, previewing its new range at the same length. Move or
 * Enter moves it; Cancel or Escape closes. The same start moves nothing, and neither does one that
 * puts the entry out of bounds (see `inBounds`), however it was typed. Typing in the date changes
 * nothing but the dialog; only Move or Enter does.
 */
export class MoveModal extends Modal {
	constructor(
		app: App,
		private entry: EntryRange,
		private t: CalendarStrings,
		private locale: string,
		private onSubmit: (start: DayKey) => void,
	) {
		super(app);
	}

	/** Lets the focus out again; see `trapFocus`. */
	private releaseFocus = () => {};

	onOpen(): void {
		this.releaseFocus = trapFocus(this.modalEl);
		const { contentEl, entry, t } = this;
		this.setTitle(entry.title);
		const length = diffDays(entry.start, entry.end);
		let start: DayKey | null = entry.start;

		const row = contentEl.createEl('label', { cls: 'sidebar-calendar__duration' });
		row.createSpan({ cls: 'sidebar-calendar__duration-label', text: t.starts });
		const date = row.createEl('input', { type: 'date', cls: 'sidebar-calendar__duration-date', attr: { min: FIRST_DAY, max: DATE_FIELD_MAX } });
		date.value = entry.start;
		// Read out as it changes: the dates are what Enter writes, and a year typed wrong shows only here.
		const preview = contentEl.createDiv({ cls: 'sidebar-calendar__duration-preview', attr: { 'aria-live': 'polite' } });
		const buttons = contentEl.createDiv({ cls: 'modal-button-container' });
		buttons.createEl('button', { text: t.cancel }).addEventListener('click', () => this.close());
		const move = buttons.createEl('button', { cls: 'mod-cta', text: t.move });

		const update = () => {
			const typed = parseDayKey(date.value);
			start = inBounds(typed) && inBounds(addDays(typed, length)) ? typed : null;
			move.disabled = start === null;
			preview.setText(
				typed === null ? t.chooseDate
				: !inBounds(typed) ? t.datesOutOfRange(FIRST_YEAR, LAST_YEAR)
				: start === null ? t.endsAfter(LAST_YEAR)
				: formatRange(start, addDays(start, length), this.locale, todayKey(), entry),
			);
		};
		const submit = () => {
			if (start === null) return;
			this.close();
			if (start !== entry.start) this.onSubmit(start);
		};
		date.addEventListener('input', update);
		startYearsOver(date);
		date.addEventListener('keydown', (evt) => {
			if (evt.key !== 'Enter' || evt.isComposing) return;
			evt.preventDefault();
			submit();
		});
		move.addEventListener('click', submit);
		update();
		date.focus();
	}

	onClose(): void {
		this.releaseFocus();
		this.contentEl.empty();
	}
}
