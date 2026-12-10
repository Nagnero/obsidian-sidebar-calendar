import { App, Modal } from 'obsidian';
import { titleEnd } from '../data/parseSchedule';
import type { DayKey } from '../date/dayKey';
import type { CalendarStrings } from '../i18n';
import { FIRST_YEAR, inBounds, LAST_DAY, LAST_YEAR } from './durationDates';
import { trapFocus } from './trapFocus';
import { kindColorCss } from '../kindColor';
import type { Kind } from '../settingsData';

/**
 * Asks for one schedule entry's title, kind, and whether it is an event or a to-do. Enter or the
 * Add button submits, the button for a soft keyboard whose Enter is hard to find or first ends an
 * IME composition; both wait for a title, and Escape adds nothing. Clicking a button or moving with
 * the arrow keys on a row of buttons selects it, and a kind shows chosen in its own color, the one
 * its entry will have. A to-do is meant for one day, so a range of days can only be an event.
 * The placeholder and `hint` show what a title can say besides its name: a time, and a range.
 * A title `refuse` has a word against, such as a range ending in a year typed wrong, is not added.
 */
/**
 * What the add dialog says against a title for an entry from `start` to `end`, or null. Only one
 * day takes its end from a `~` date ending the title: a range dragged across has its own written
 * after the title, which leaves the typed one title text. That end must be a day on the calendar
 * (`~02-30` is none, and would only show in the title), within the dialogs' years, and not before
 * the start: one with its year written out that comes before it is a year typed wrong, which would
 * otherwise be read as no range at all and stay unseen in the note. A short `~MM-DD` before the
 * start is the next year's, so it never comes before; past the dialogs' last year it is the entry
 * that would end too late, as a number of days in Change dates would make it, not a year typed.
 */
export function refuseTitle(t: CalendarStrings, start: DayKey, end: DayKey): (title: string) => string | null {
	return (title) => {
		if (start !== end) return null;
		const token = titleEnd(title, start);
		if (token === null) return null;
		const typed = token.end;
		if (typed === null) return t.titleEndNoDay;
		if (typed === start) return null;
		const late = !token.dated && typed > LAST_DAY;
		if (!inBounds(typed)) return late ? t.endsAfter(LAST_YEAR) : t.datesOutOfRange(FIRST_YEAR, LAST_YEAR);
		return typed < start ? t.titleEndBeforeStart : null;
	};
}

export class AddEntryModal extends Modal {
	constructor(
		app: App,
		private t: CalendarStrings,
		private range: string,
		/** For one day: the `token` that, ending a title, makes the entry last `until` a later day. */
		private hint: { token: string; until: string } | null,
		private kinds: readonly Kind[],
		private kind: string,
		private multiDay: boolean,
		/** Why a title cannot be added as it stands, or null. */
		private refuse: (title: string) => string | null,
		private onSubmit: (title: string, kind: string, onCalendar: boolean) => void,
	) {
		super(app);
	}

	/** Lets the focus out again; see `trapFocus`. */
	private releaseFocus = () => {};

	onOpen(): void {
		this.releaseFocus = trapFocus(this.modalEl);
		this.setTitle(this.range);
		const input = this.contentEl.createEl('input', {
			type: 'text',
			cls: 'sidebar-calendar__entry-input',
			attr: { placeholder: this.t.titlePlaceholder },
		});
		const problem = this.contentEl.createDiv({ cls: 'sidebar-calendar__entry-problem', attr: { 'aria-live': 'polite' } });
		if (this.hint) renderHint(this.contentEl.createDiv({ cls: 'sidebar-calendar__entry-hint' }), this.t.rangeHint(this.hint.token, this.hint.until), this.hint.token);
		const kindIndex = Math.max(0, this.kinds.findIndex((k) => k.name === this.kind));
		// With no kind remembered yet, or one that is gone, the first is the one shown as chosen.
		this.kind = this.kinds[kindIndex]?.name ?? this.kind;
		buttonRow(this.contentEl, this.t.category, this.kinds.map((kind) => ({
			label: kind.name,
			attr: { 'data-kind': kind.name },
			color: kindColorCss(kind.color),
		})), kindIndex, (i) => {
			this.kind = this.kinds[i]?.name ?? this.kind;
			input.focus();
		});

		let onCalendar = true;
		buttonRow(this.contentEl, this.t.type, [
			{ label: this.t.event, attr: { 'data-type': 'event' } },
			{ label: this.t.todo, attr: { 'data-type': 'todo' }, disabled: this.multiDay },
		], 0, (i) => {
			onCalendar = i === 0;
			input.focus();
		});

		const submit = () => {
			const title = input.value.trim();
			if (!title || this.refuse(title) !== null) return;
			this.close();
			this.onSubmit(title, this.kind, onCalendar);
		};
		input.addEventListener('keydown', (evt) => {
			// Enter also confirms a Korean or Japanese IME composition; only a plain Enter submits.
			if (evt.key !== 'Enter' || evt.isComposing) return;
			evt.preventDefault();
			submit();
		});
		const buttons = this.contentEl.createDiv({ cls: 'modal-button-container' });
		const add = buttons.createEl('button', { cls: 'mod-cta', text: this.t.add });
		add.addEventListener('click', submit);
		const update = () => {
			const title = input.value.trim();
			const refused = title === '' ? null : this.refuse(title);
			problem.setText(refused ?? '');
			add.disabled = title === '' || refused !== null;
		};
		input.addEventListener('input', update);
		update();
		input.focus();
	}

	onClose(): void {
		this.releaseFocus();
		this.contentEl.empty();
	}
}

interface ButtonSpec {
	label: string;
	attr: Record<string, string>;
	/** Swatch color; null is the theme accent, undefined draws no swatch. */
	color?: string | null;
	disabled?: boolean;
}

/** `text` with its `token` set apart as code, so it reads as what to type. */
function renderHint(el: HTMLElement, text: string, token: string): void {
	const at = text.indexOf(token);
	if (at < 0) {
		el.setText(text);
		return;
	}
	el.appendText(text.slice(0, at));
	el.createEl('code', { text: token });
	el.appendText(text.slice(at + token.length));
}

/** Tells the captions apart, so each row of buttons is named by its own. */
let captions = 0;

/**
 * A captioned row of buttons of which one is selected, by click or by the arrow keys on the row.
 * The one selected is marked by `aria-pressed`, in its own color when it has one; the dialog's
 * accent color is for its Add button alone. The row is one stop for the Tab key, on the button
 * selected, so a category and a type are each a Tab and an arrow away from the title.
 */
function buttonRow(parent: HTMLElement, label: string, specs: ButtonSpec[], initial: number, onSelect: (index: number) => void): void {
	const id = `sidebar-calendar-caption-${++captions}`;
	parent.createDiv({ cls: 'sidebar-calendar__caption', text: label, attr: { id } });
	const group = parent.createDiv({ cls: 'sidebar-calendar__kind-buttons', attr: { role: 'group', 'aria-labelledby': id } });
	const buttons = specs.map((spec) => {
		const button = group.createEl('button', { cls: 'sidebar-calendar__kind-btn', attr: spec.attr });
		if (spec.color !== undefined) button.createSpan({ cls: 'sidebar-calendar__kind-swatch' });
		if (spec.color) button.setCssProps({ '--sidebar-calendar-bar-color': spec.color });
		button.appendText(spec.label);
		button.disabled = spec.disabled ?? false;
		return button;
	});
	const enabled = buttons.map((_, i) => i).filter((i) => !specs[i]?.disabled);
	const select = (index: number) => {
		buttons.forEach((button, i) => {
			button.setAttr('aria-pressed', String(i === index));
			button.tabIndex = i === index ? 0 : -1;
		});
	};
	select(initial);
	buttons.forEach((button, i) => {
		button.addEventListener('click', () => {
			select(i);
			onSelect(i);
		});
		button.addEventListener('keydown', (evt) => {
			const step = evt.key === 'ArrowRight' || evt.key === 'ArrowDown' ? 1 : evt.key === 'ArrowLeft' || evt.key === 'ArrowUp' ? -1 : 0;
			if (step === 0) return;
			evt.preventDefault();
			const at = enabled.indexOf(i);
			const next = enabled[(at + step + enabled.length) % enabled.length] ?? i;
			select(next);
			onSelect(next);
			buttons[next]?.focus();
		});
	});
}
