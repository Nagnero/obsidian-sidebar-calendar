import { App, Scope, setTooltip } from 'obsidian';
import type { SettingsStrings } from '../i18n';
import { KindColor, kindColorCss, PALETTE, parseKindColor } from '../kindColor';

const COLOR_VAR = '--sidebar-calendar-bar-color';

/**
 * A kind's color in its settings row: a swatch that opens a popover of color dots (theme accent,
 * then the named colors), and a `+` button that opens the native color input for a custom color.
 * `onChange` gets each chosen color; the swatch already shows it. The buttons are named after the
 * category too, by `nameId`, its name in the row. Returns what closes the popover, for a tab that is
 * drawn again or hidden while it is open.
 */
export function renderKindColorControl(
	app: App,
	parent: HTMLElement,
	nameId: string,
	initial: KindColor,
	t: SettingsStrings,
	onChange: (color: KindColor) => Promise<void>,
): () => void {
	let current = initial;
	const wrap = parent.createDiv({ cls: 'sidebar-calendar-color' });
	const swatch = wrap.createEl('button', {
		cls: 'sidebar-calendar-color__swatch',
		attr: { 'aria-haspopup': 'true', 'aria-expanded': 'false' },
	});
	setTooltip(swatch, t.color);
	// Which color it is, in words; its look says it only to the eye.
	const colorName = wrap.createSpan({ cls: 'sidebar-calendar__sr-only', attr: { id: `${nameId}-color`, 'aria-hidden': 'true' } });
	const show = (color: KindColor) => {
		paint(swatch, color);
		colorName.setText(color in t.colorNames ? t.colorNames[color as keyof typeof t.colorNames] : `${t.customColor} ${color}`);
	};
	show(current);
	swatch.id = `${nameId}-swatch`;
	swatch.setAttr('aria-labelledby', `${nameId} ${swatch.id} ${colorName.id}`);
	const custom = wrap.createEl('button', { cls: 'sidebar-calendar-color__custom' });
	setTooltip(custom, t.customColor);
	custom.id = `${nameId}-custom`;
	custom.setAttr('aria-labelledby', `${nameId} ${custom.id}`);
	const input = wrap.createEl('input', {
		type: 'color',
		cls: 'sidebar-calendar-color__input',
		attr: { tabindex: '-1', 'aria-hidden': 'true' },
	});

	const choose = (color: KindColor) => {
		current = color;
		show(color);
		void onChange(color);
	};

	let popover: HTMLElement | null = null;
	/** The settings' own window on newer versions of Obsidian, which the row is moved into once drawn. */
	let doc = wrap.ownerDocument;
	// Obsidian takes Escape for the dialog the settings are in before a listener here hears of it.
	const keys = new Scope();
	keys.register([], 'Escape', () => {
		close(true);
		return false;
	});
	const onOutside = (evt: PointerEvent) => {
		// The settings tab may have been re-rendered since, leaving this row detached.
		if (!wrap.isConnected || !evt.composedPath().includes(wrap)) close(false);
	};
	const close = (refocus: boolean) => {
		if (!popover) return;
		// Focus first: removing the focused dot would move focus out of the settings tab.
		if (refocus) swatch.focus();
		popover.remove();
		popover = null;
		app.keymap.popScope(keys);
		swatch.setAttr('aria-expanded', 'false');
		doc.removeEventListener('pointerdown', onOutside, true);
	};
	const open = () => {
		popover = wrap.createDiv({ cls: 'sidebar-calendar-color__popover', attr: { role: 'group', 'aria-label': t.color, 'aria-labelledby': `${nameId} ${swatch.id}` } });
		for (const color of PALETTE) {
			const dot = popover.createEl('button', {
				cls: 'sidebar-calendar-color__dot',
				attr: { 'data-color': color, 'aria-pressed': String(color === current) },
			});
			setTooltip(dot, t.colorNames[color]);
			paint(dot, color);
			dot.addEventListener('click', () => {
				close(true);
				choose(color);
			});
		}
		swatch.setAttr('aria-expanded', 'true');
		doc = wrap.ownerDocument;
		doc.addEventListener('pointerdown', onOutside, true);
		app.keymap.pushScope(keys);
		popover.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus();
	};

	swatch.addEventListener('click', () => (popover ? close(true) : open()));
	// Tabbing away closes it. A null relatedTarget is the window losing focus, which keeps it open.
	wrap.addEventListener('focusout', (evt) => {
		if (evt.relatedTarget !== null && !wrap.contains(evt.relatedTarget as Node)) close(false);
	});

	custom.addEventListener('click', () => {
		close(false);
		input.value = cssToHex(getComputedStyle(swatch).backgroundColor) ?? input.value;
		input.click();
	});
	input.addEventListener('input', () => show(parseKindColor(input.value)));
	input.addEventListener('change', () => choose(parseKindColor(input.value)));
	return () => close(false);
}

function paint(el: HTMLElement, color: KindColor): void {
	const css = kindColorCss(color);
	if (css) el.setCssProps({ [COLOR_VAR]: css });
	else el.style.removeProperty(COLOR_VAR);
}

/** `rgb(8, 185, 78)` → `#08b94e`, so the native input opens on the color the swatch shows. */
function cssToHex(css: string): string | null {
	const channels = css.match(/\d+(\.\d+)?/g)?.slice(0, 3);
	if (channels?.length !== 3) return null;
	return '#' + channels.map((c) => Math.round(Number(c)).toString(16).padStart(2, '0')).join('');
}
