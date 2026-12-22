import { App, Modal, Platform } from 'obsidian';
import { DayKey, diffDays, parseDayKey, todayKey } from '../date/dayKey';
import type { CalendarStrings } from '../i18n';
import { announcer } from './announcer';
import { trapFocus } from './trapFocus';
import type { CalendarEvent } from '../types';
import { formatRange } from '../date/formatDay';
import { DATE_FIELD_MAX, startYearsOver } from './dateField';
import { DatesEdit, DialogDates, editDates, FIRST_DAY, FIRST_YEAR, inBounds, LAST_DAY, LAST_YEAR, rangeDays } from './durationDates';

/** What the duration dialog needs to know about an entry. */
export type EntryRange = Pick<CalendarEvent, 'title' | 'start' | 'end'>;

/** The preset chips' lengths in days. */
const PRESETS = [1, 2, 3, 7] as const;

/** Tells the dialogs' number of days fields apart, so each is named by its own word. */
let dayFields = 0;

/**
 * Asks when an entry starts and how long it lasts: a start date, a number of days with − and +
 * buttons, preset chips, and an end date, kept in sync (see `editDates`: a new start keeps the
 * end; the days and chips count from the start) and previewed as a range, with a word on the note
 * the entry goes to when its start changes. Apply or Enter in a field writes the new dates; Cancel
 * or Escape closes. Unchanged dates write nothing, and neither do dates out of bounds (`inBounds`),
 * however they were typed: the date fields' own limits hold only for their picker. Typing in a field
 * changes nothing but the dialog; only Apply or Enter does.
 */
export class DurationModal extends Modal {
	constructor(
		app: App,
		private entry: EntryRange,
		private t: CalendarStrings,
		private locale: string,
		private onSubmit: (start: DayKey, end: DayKey) => void,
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
		this.setTitle(entry.title);
		let dates: DialogDates = { start: entry.start, end: entry.end };

		const startRow = contentEl.createEl('label', { cls: 'sidebar-calendar__duration' });
		startRow.createSpan({ cls: 'sidebar-calendar__duration-label', text: t.starts });
		const startDate = startRow.createEl('input', {
			type: 'date',
			cls: 'sidebar-calendar__duration-date sidebar-calendar__duration-start',
			attr: { min: FIRST_DAY, max: DATE_FIELD_MAX },
		});

		const daysRow = contentEl.createDiv({ cls: 'sidebar-calendar__duration' });
		// The buttons share the row, so it is no label element; the word names the field by its id.
		const daysLabel = `sidebar-calendar-days-${++dayFields}`;
		daysRow.createSpan({ cls: 'sidebar-calendar__duration-label', text: t.days, attr: { id: daysLabel } });
		const minus = daysRow.createEl('button', { cls: 'sidebar-calendar__duration-step', text: '−', attr: { 'aria-label': t.oneDayShorter } });
		const input = daysRow.createEl('input', {
			type: 'number',
			cls: 'sidebar-calendar__duration-input',
			attr: { min: 1, step: 1, 'aria-labelledby': daysLabel },
		});
		const plus = daysRow.createEl('button', { cls: 'sidebar-calendar__duration-step', text: '+', attr: { 'aria-label': t.oneDayLonger } });

		const presetRow = contentEl.createDiv({ cls: 'sidebar-calendar__duration-presets' });
		const presets = PRESETS.map((days) => {
			const chip = presetRow.createEl('button', { cls: 'sidebar-calendar__duration-preset', text: t.presetDays(days) });
			chip.addEventListener('click', () => edit({ days }));
			return { days, chip };
		});

		const endRow = contentEl.createEl('label', { cls: 'sidebar-calendar__duration' });
		endRow.createSpan({ cls: 'sidebar-calendar__duration-label', text: t.ends });
		const date = endRow.createEl('input', {
			type: 'date',
			cls: 'sidebar-calendar__duration-date sidebar-calendar__duration-end',
			attr: { min: FIRST_DAY, max: DATE_FIELD_MAX },
		});

		const preview = contentEl.createDiv({ cls: 'sidebar-calendar__duration-preview' });
		const moves = contentEl.createDiv({ cls: 'sidebar-calendar__duration-note' });
		// Both read out once typing pauses: the dates are what Enter writes, and a year typed wrong shows only here.
		const live = announcer(contentEl);
		this.hush = live.stop;
		const buttons = contentEl.createDiv({ cls: 'modal-button-container' });
		buttons.createEl('button', { text: t.cancel }).addEventListener('click', () => this.close());
		const apply = buttons.createEl('button', { cls: 'mod-cta', text: t.apply });

		/** Applies `change` and shows the dates everywhere except in the field typed in, which keeps the user's text. */
		const edit = (change: DatesEdit, typedIn?: HTMLInputElement) => {
			dates = editDates(dates, change);
			// An end the start and the days put past the last year names no year to put right; one typed or picked does.
			const pushedPast = !('end' in change) && dates.end !== null && dates.end > LAST_DAY;
			const endTyped = 'end' in change;
			const { start, end } = dates;
			const days = rangeDays(dates);
			if (typedIn !== startDate) startDate.value = start ?? '';
			if (typedIn !== input) input.value = days === null ? '' : String(days);
			if (typedIn !== date) date.value = end ?? '';
			const from = inBounds(start) ? start : null;
			// Setting a bound builds a date field's parts anew, which would drop the year being typed in it.
			if (date.min !== (from ?? FIRST_DAY)) date.min = from ?? FIRST_DAY;
			input.max = from === null ? '' : String(diffDays(from, LAST_DAY) + 1);
			minus.disabled = days === null || days <= 1;
			plus.disabled = days === null || end === LAST_DAY;
			apply.disabled = days === null;
			for (const { days: preset, chip } of presets) {
				chip.disabled = from === null;
				chip.setAttr('aria-pressed', String(preset === days));
			}
			const shown =
				start === null ? t.chooseDate
				: !inBounds(start) ? t.datesOutOfRange(FIRST_YEAR, LAST_YEAR)
				: end === null ? (endTyped ? t.chooseDate : t.invalidDuration)
				: !inBounds(end) ? (pushedPast ? t.endsAfter(LAST_YEAR) : t.datesOutOfRange(FIRST_YEAR, LAST_YEAR))
				: days === null ? t.invalidDuration
				: formatRange(start, end, this.locale, todayKey(), entry);
			const moving = start !== null && days !== null && start !== entry.start ? t.startMoves(formatRange(start, start, this.locale, todayKey(), entry)) : '';
			preview.setText(shown);
			moves.setText(moving);
			live.say([shown, moving]);
		};
		/** The number of days now plus `by`, when the dates are a range and that is at least one day. */
		const step = (by: number) => {
			const days = rangeDays(dates);
			if (days !== null && days + by >= 1) edit({ days: days + by });
		};

		startDate.addEventListener('input', () => edit({ start: parseDayKey(startDate.value) }, startDate));
		startYearsOver(startDate);
		startYearsOver(date);
		input.addEventListener('input', () => edit({ days: input.value === '' ? null : Number(input.value) }, input));
		date.addEventListener('input', () => edit({ end: parseDayKey(date.value) }, date));
		minus.addEventListener('click', () => step(-1));
		plus.addEventListener('click', () => step(1));

		const submit = () => {
			const { start, end } = dates;
			if (start === null || end === null || rangeDays(dates) === null) return;
			this.close();
			if (start !== entry.start || end !== entry.end) this.onSubmit(start, end);
		};
		apply.addEventListener('click', submit);
		for (const field of [startDate, input, date]) {
			field.addEventListener('keydown', (evt) => {
				// Enter also confirms a Korean or Japanese IME composition; only a plain Enter applies.
				if (evt.key !== 'Enter' || evt.isComposing) return;
				evt.preventDefault();
				submit();
			});
		}

		edit({ start: entry.start });
		// Only a change is read out: on open a screen reader reads the title and the field with the focus.
		live.stop();
		// Obsidian focuses a dialog's first control once `onOpen` returns, here the start date, where
		// typed digits would change the year; the number of days stays the field typed in first. On a
		// phone or tablet a focused field would raise the keyboard over the dialog before it is read,
		// so the title takes the focus there: a screen reader reads it, and Tab goes on to the start
		// date (see `trapFocus`).
		queueMicrotask(() => {
			if (Platform.isMobile) {
				this.titleEl.tabIndex = -1;
				this.titleEl.focus();
				return;
			}
			input.focus();
			input.select();
		});
	}

	onClose(): void {
		this.hush();
		this.releaseFocus();
		this.contentEl.empty();
	}
}
