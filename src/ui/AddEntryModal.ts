import { App, Modal } from 'obsidian';
import type { CalendarStrings } from '../i18n';
import { kindColorCss } from '../kindColor';
import type { Kind } from '../settingsData';

/**
 * Asks for one schedule entry's title, kind, and whether it is an event or a to-do. Enter or the
 * Add button submits, the button for a soft keyboard whose Enter is hard to find or first ends an
 * IME composition; Escape or an empty title adds nothing. Clicking a button or moving with the arrow keys on a row
 * of buttons selects it. A to-do is meant for one day, so a range of days can only be an event.
 * The placeholder and `hint` show what a title can say besides its name: a time, and a range.
 */
export class AddEntryModal extends Modal {
	constructor(
		app: App,
		private t: CalendarStrings,
		private range: string,
		private hint: string | null,
		private kinds: readonly Kind[],
		private kind: string,
		private multiDay: boolean,
		private onSubmit: (title: string, kind: string, onCalendar: boolean) => void,
	) {
		super(app);
	}

	onOpen(): void {
		this.setTitle(this.range);
		const input = this.contentEl.createEl('input', {
			type: 'text',
			cls: 'sidebar-calendar__entry-input',
			attr: { placeholder: this.t.titlePlaceholder },
		});
		if (this.hint) this.contentEl.createDiv({ cls: 'setting-item-description sidebar-calendar__entry-hint', text: this.hint });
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
			this.close();
			if (title) this.onSubmit(title, this.kind, onCalendar);
		};
		input.addEventListener('keydown', (evt) => {
			// Enter also confirms a Korean or Japanese IME composition; only a plain Enter submits.
			if (evt.key !== 'Enter' || evt.isComposing) return;
			evt.preventDefault();
			submit();
		});
		const buttons = this.contentEl.createDiv({ cls: 'modal-button-container' });
		buttons.createEl('button', { cls: 'mod-cta', text: this.t.add }).addEventListener('click', submit);
		input.focus();
	}

	onClose(): void {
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

/** A row of buttons of which one is selected, by click or by the arrow keys on the row. */
function buttonRow(parent: HTMLElement, label: string, specs: ButtonSpec[], initial: number, onSelect: (index: number) => void): void {
	const group = parent.createDiv({ cls: 'sidebar-calendar__kind-buttons', attr: { role: 'group', 'aria-label': label } });
	const buttons = specs.map((spec) => {
		const button = group.createEl('button', { cls: 'sidebar-calendar__kind-btn', attr: spec.attr });
		if (spec.color !== undefined) {
			const swatch = button.createSpan({ cls: 'sidebar-calendar__kind-swatch' });
			if (spec.color) swatch.style.setProperty('--sidebar-calendar-bar-color', spec.color);
		}
		button.appendText(spec.label);
		button.disabled = spec.disabled ?? false;
		return button;
	});
	const enabled = buttons.map((_, i) => i).filter((i) => !specs[i]?.disabled);
	const select = (index: number) => {
		buttons.forEach((button, i) => {
			button.setAttr('aria-pressed', String(i === index));
			button.toggleClass('mod-cta', i === index);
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
