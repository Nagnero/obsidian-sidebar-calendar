import type { Menu, MenuItem, Modal } from 'obsidian';
import type { SettingsLanguage } from '../i18n';

/** Tells the dialogs' titles apart, so each is named by its own. */
let dialogs = 0;

/**
 * Opens `modal` as a dialog named by its title and written in `lang`, which Obsidian's own dialogs
 * do not say of themselves. Not `aria-label`, which Obsidian shows as a tooltip on hover.
 */
export function openDialog(modal: Modal, lang: SettingsLanguage): void {
	const { modalEl, titleEl } = modal;
	titleEl.id = `sidebar-calendar-dialog-${++dialogs}`;
	modalEl.addClass('sidebar-calendar-dialog');
	modalEl.setAttr('role', 'dialog');
	modalEl.setAttr('aria-modal', 'true');
	modalEl.setAttr('aria-labelledby', titleEl.id);
	modalEl.setAttr('lang', lang);
	modal.open();
}

/** Marks a menu, or one item of a menu that is not all the plugin's, as written in `lang`. `dom` is not in the API's types. */
export function setMenuLang(part: Menu | MenuItem, lang: SettingsLanguage): void {
	(part as (Menu | MenuItem) & { dom?: HTMLElement }).dom?.setAttr('lang', lang);
}
