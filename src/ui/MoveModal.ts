import { App, Modal } from 'obsidian';
import { addDays, DayKey, diffDays, parseDayKey, todayKey } from '../date/dayKey';
import type { CalendarStrings } from '../i18n';
import { announcer } from './announcer';
import { trapFocus } from './trapFocus';
import type { EntryRange } from './DurationModal';
import { formatRange } from '../date/formatDay';
import { DATE_FIELD_MAX, startYearsOver } from './dateField';
import { FIRST_DAY, FIRST_YEAR, inBounds, LAST_YEAR } from './durationDates';

/**
 * Asks which day an entry should start on, previewing its new range at the same length. Move or
 * Enter moves it (or, as a `copy`, copies it); Cancel or Escape closes. The same start moves nothing (a copy there adds a second line), and neither does one that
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
		/** A copy: the button says so, and the entry's own day is allowed, since the original stays. */
		private copy = false,
	) {
		super(app);
	}

	/** Lets the focus out again; see `trapFocus`. */
	private releaseFocus = () => {};
	/** Drops a reading out that waits, so none comes after the dialog; see `announcer`. */
	private hush = () => {};

	onOpen(): void {
		this.releaseFocus = trapFocus(this.modalEl);
		const { contentEl, entry, t } = this;
		this.setTitle(this.copy ? `${t.copyHeading}: ${entry.title}` : entry.title);
		const length = diffDays(entry.start, entry.end);
		let start: DayKey | null = entry.start;

		const row = contentEl.createEl('label', { cls: 'sidebar-calendar__duration' });
		row.createSpan({ cls: 'sidebar-calendar__duration-label', text: t.starts });
		const date = row.createEl('input', { type: 'date', cls: 'sidebar-calendar__duration-date', attr: { min: FIRST_DAY, max: DATE_FIELD_MAX } });
		date.value = entry.start;
		const preview = contentEl.createDiv({ cls: 'sidebar-calendar__duration-preview' });
		// Read out once typing pauses: the dates are what Enter writes, and a year typed wrong shows only here.
		const live = announcer(contentEl);
		this.hush = live.stop;
		const buttons = contentEl.createDiv({ cls: 'modal-button-container' });
		buttons.createEl('button', { text: t.cancel }).addEventListener('click', () => this.close());
		const move = buttons.createEl('button', { cls: 'mod-cta', text: this.copy ? t.copy : t.move });

		const update = () => {
			const typed = parseDayKey(date.value);
			start = inBounds(typed) && inBounds(addDays(typed, length)) ? typed : null;
			move.disabled = start === null;
			const shown =
				typed === null ? t.chooseDate
				: !inBounds(typed) ? t.datesOutOfRange(FIRST_YEAR, LAST_YEAR)
				: start === null ? t.endsAfter(LAST_YEAR)
				: formatRange(start, addDays(start, length), this.locale, todayKey(), entry);
			preview.setText(shown);
			live.say([shown]);
		};
		const submit = () => {
			if (start === null) return;
			this.close();
			if (this.copy || start !== entry.start) this.onSubmit(start);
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
		// Only a change is read out: on open a screen reader reads the title and the field with the focus.
		live.stop();
		date.focus();
	}

	onClose(): void {
		this.hush();
		this.releaseFocus();
		this.contentEl.empty();
	}
}
