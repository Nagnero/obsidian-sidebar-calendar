import { App, debounce, Platform, PluginSettingTab, Setting, ToggleComponent } from 'obsidian';
import { sameSubheading } from './data/parseSchedule';
import type { TemplateHeadings } from './data/DailyNotes';
import { Around, dailyNotesWarnings, isSettingsLanguage, LANGUAGE_NAMES, SETTINGS_LANGUAGES, SETTINGS_STRINGS, SettingsStrings, WARNING_STRINGS } from './i18n';
import {
	DEFAULT_SETTINGS,
	isBarStyle,
	Kind,
	MAX_LANES,
	MAX_WEEKS,
	MIN_LANES,
	renameWarning,
	sanitizeSubheading,
	sanitizeSubheadingLevel,
	sanitizeWeeks,
	SubheadingRename,
} from './settingsData';
import type SidebarCalendarPlugin from './main';
import { canOpenSettingsTab, closeSettings, openSettingsTab } from './settingsNav';
import { renderKindColorControl } from './ui/kindColorControl';
import { LastingNotice } from './ui/Notice';

export { DEFAULT_SETTINGS, sanitizeSettings } from './settingsData';
export type { SidebarCalendarSettings } from './settingsData';

export class SidebarCalendarSettingTab extends PluginSettingTab {
	plugin: SidebarCalendarPlugin;
	/**
	 * The to-do sub-heading's name when the tab opened, and how many sub-headings still have it once
	 * it is renamed; see `hide`. Kept on the tab, so a render for another language keeps the warning.
	 */
	private rename: SubheadingRename | null = null;
	/** Closes the color popover that is open, if any; it must not outlive the row it is in. */
	private closeColors: (() => void)[] = [];

	constructor(app: App, plugin: SidebarCalendarPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	/** Opening the tab re-reads the template first, so the kinds match what it has now. */
	display(): void {
		this.render();
		void this.plugin.syncKinds().then(async (changed) => {
			if (!changed) return;
			this.render();
			await this.plugin.reloadEvents();
		});
	}

	/** Draws the tab again if it is on screen, as when the settings changed on another device. */
	refreshIfShown(): void {
		if (this.containerEl.isShown()) this.render();
	}

	private render(): void {
		const { containerEl, plugin } = this;
		const { settings, template } = plugin;
		const t = SETTINGS_STRINGS[settings.settingsLanguage];
		this.dropColors();
		containerEl.empty();
		containerEl.addClass('sidebar-calendar-settings');
		containerEl.setAttr('lang', settings.settingsLanguage);

		new Setting(containerEl)
			.setName(t.language)
			.setDesc(t.languageDesc)
			.addDropdown((dropdown) => {
				for (const language of SETTINGS_LANGUAGES) dropdown.addOption(language, LANGUAGE_NAMES[language]);
				dropdown.setValue(settings.settingsLanguage).onChange(async (value) => {
					if (!isSettingsLanguage(value)) return;
					settings.settingsLanguage = value;
					await plugin.saveSettings();
					plugin.applyLanguage();
					this.display();
				});
			});

		new Setting(containerEl).setName(t.dailyNotesHeading).setHeading();
		const warnings = dailyNotesWarnings(template, plugin.dailyNotes.issues(), WARNING_STRINGS[settings.settingsLanguage], {
			template: false,
			localeFormat: true,
		});
		const templateRow = this.templateRow(template, t, warnings.length > 0);
		// Inside the template row, so they read as part of what was found in the core settings.
		for (const warning of warnings) {
			templateRow.infoEl.createDiv({ cls: 'setting-item-description mod-warning sidebar-calendar-settings-warning', text: warning });
		}

		const kindsHeading = new Setting(containerEl).setName(t.kinds).setDesc(t.kindsDesc).setHeading();
		const note = (text: string) => kindsHeading.infoEl.createDiv({ cls: 'setting-item-description sidebar-calendar-settings-note', text });
		// Only a template that was read can say a kind is gone; one that is off, unset or missing for
		// now (moved, not synced yet) must not lead anyone to delete kinds and lose their colors.
		const canDelete = template.status === 'ok';
		if (template.status === 'off' || template.status === 'no-template') {
			// Without a template every kind would look gone; the template row says what to do.
			if (settings.kinds.length > 0) note(t.kindsWaiting);
		} else {
			const inTemplate = settings.kinds.filter((k) => template.h1s.includes(k.name));
			const stale = settings.kinds.filter((k) => !template.h1s.includes(k.name));
			for (const kind of inTemplate) this.kindRow(kind, t);
			if (inTemplate.length === 0 && canDelete) note(template.status === 'ok' && template.variableH1 ? t.noKindsVariable : t.noKinds);
			for (const kind of stale) {
				new Setting(containerEl)
					.setName(kind.name)
					.setDesc(t.staleKind)
					.setClass('sidebar-calendar-kind-setting')
					.setClass('is-stale')
					.then((setting) => setting.settingEl.setAttr('data-kind', kind.name))
					.then((setting) => canDelete && setting.addExtraButton((button) =>
						button
							.setIcon('trash-2')
							.setTooltip(t.deleteKind)
							.onClick(async () => {
								settings.kinds = settings.kinds.filter((k) => k !== kind);
								await plugin.saveSettings();
								this.render();
							}),
					));
			}
		}

		new Setting(containerEl).setName(t.calendar).setHeading();

		new Setting(containerEl)
			.setName(t.weekStart)
			.addDropdown((dropdown) =>
				dropdown
					.addOption('0', t.sunday)
					.addOption('1', t.monday)
					.setValue(String(settings.weekStart))
					.onChange(async (value) => {
						settings.weekStart = value === '1' ? 1 : 0;
						await plugin.saveSettings();
					}),
			);

		// Both are shown on every device, so a phone can be set up from the phone; this device's first.
		const weekRows: ['weeksShown' | 'phoneWeeksShown', string][] = [
			['weeksShown', t.weeksDesktop],
			['phoneWeeksShown', t.weeksPhone],
		];
		if (Platform.isPhone) weekRows.reverse();
		weekRows.forEach(([key, name], i) => {
			new Setting(containerEl)
				.setName(name)
				.setDesc([
					i === 0 ? `${t.weeksThisDevice} ${t.weeksDesc}` : key === 'phoneWeeksShown' ? t.weeksOnPhone : t.weeksOnDesktop,
					key === 'phoneWeeksShown' ? t.weeksPhoneTip : '',
				].join(' ').trim())
				.addDropdown((dropdown) => {
					dropdown.addOption('month', t.weeksMonth);
					for (let weeks = 1; weeks <= MAX_WEEKS; weeks++) dropdown.addOption(String(weeks), t.weeksCount(weeks));
					dropdown.setValue(String(settings[key])).onChange(async (value) => {
						settings[key] = sanitizeWeeks(value);
						await plugin.saveSettings();
					});
				});
		});

		new Setting(containerEl)
			.setName(t.barStyle)
			.setDesc(t.barStyleDesc)
			.addDropdown((dropdown) =>
				dropdown
					.addOption('title', t.barStyleTitle)
					.addOption('line', t.barStyleLine)
					.setValue(settings.barStyle)
					.onChange(async (value) => {
						if (!isBarStyle(value)) return;
						settings.barStyle = value;
						await plugin.saveSettings();
					}),
			);

		new Setting(containerEl)
			.setName(t.maxLanes)
			.setDesc(t.maxLanesDesc)
			.then((setting) => {
				// A slider shows its value only while it is dragged, so the number sits beside it.
				const value = setting.controlEl.createSpan({ cls: 'sidebar-calendar-slider-value', text: String(settings.maxLanes) });
				setting.addSlider((slider) => {
					slider
						.setLimits(MIN_LANES, MAX_LANES, 1)
						.setValue(settings.maxLanes)
						.onChange(async (lanes) => {
							settings.maxLanes = lanes;
							await plugin.saveSettings();
						});
					slider.sliderEl.addEventListener('input', () => value.setText(slider.sliderEl.value));
				});
			});

		new Setting(containerEl).setName(t.todos).setHeading();

		new Setting(containerEl)
			.setName(t.showOverdue)
			.setDesc(t.showOverdueDesc)
			.addToggle((toggle) =>
				reportState(toggle.setValue(settings.showOverdue).onChange(async (value) => {
					settings.showOverdue = value;
					await plugin.saveSettings();
				})),
			);

		// The level options show the sub-heading as it would be written, so they follow its name.
		let levelOptions = () => {};
		// The notes are not rewritten, so sub-headings with the name it had when the tab opened now
		// hold events; say how many, as soon as the new name is saved, until it is set back.
		const rename = (this.rename ??= { from: settings.hiddenSubheading, count: 0 });
		let renamed: HTMLElement | null = null;
		const showRename = () => {
			const warning = renameWarning(t, rename, settings.hiddenSubheading);
			renamed?.setText(warning ?? '');
			renamed?.toggle(warning !== null);
		};
		const checkRename = () => {
			rename.count = sameSubheading(rename.from, settings.hiddenSubheading) ? 0 : plugin.countSubheadings(rename.from);
			showRename();
		};
		// Saved, and the notes read with it, once typing pauses or the field is left, not with every half-typed name.
		const saveName = debounce(() => {
			void plugin.saveSettings();
			checkRename();
		}, 500, true);
		new Setting(containerEl)
			.setName(t.hiddenSubheading)
			.setDesc(t.hiddenSubheadingDesc)
			.then((setting) => {
				renamed = setting.infoEl.createDiv({ cls: 'setting-item-description mod-warning sidebar-calendar-settings-note' });
				showRename();
			})
			.addText((text) => {
				text
					.setPlaceholder(DEFAULT_SETTINGS.hiddenSubheading)
					.setValue(settings.hiddenSubheading)
					.onChange((value) => {
						settings.hiddenSubheading = sanitizeSubheading(value);
						levelOptions();
						saveName();
					});
				text.inputEl.addEventListener('blur', () => saveName.run());
			});

		new Setting(containerEl)
			.setName(t.subheadingLevel)
			.setDesc(t.subheadingLevelDesc)
			.addDropdown((dropdown) => {
				levelOptions = () => {
					dropdown.selectEl.empty();
					for (let level = 2; level <= 6; level++) dropdown.addOption(String(level), `${'#'.repeat(level)} ${settings.hiddenSubheading}`);
					dropdown.setValue(String(settings.subheadingLevel));
				};
				levelOptions();
				dropdown.onChange(async (value) => {
					settings.subheadingLevel = sanitizeSubheadingLevel(value);
					await plugin.saveSettings();
				});
			});

		new Setting(containerEl)
			.setName(t.plainItems)
			.setDesc(t.plainItemsDesc)
			.addToggle((toggle) =>
				reportState(toggle.setValue(settings.plainItems).onChange(async (value) => {
					settings.plainItems = value;
					await plugin.saveSettings();
				})),
			);
		nameControls(containerEl);
	}

	/**
	 * Closing the tab with the to-do sub-heading renamed while notes still use the old name says so
	 * once more, as a notice, in case the warning under the field went unread.
	 */
	hide(): void {
		this.dropColors();
		const { settings } = this.plugin;
		const warning = renameWarning(SETTINGS_STRINGS[settings.settingsLanguage], this.rename, settings.hiddenSubheading);
		if (warning !== null) new LastingNotice(warning);
		this.rename = null;
	}

	private dropColors(): void {
		for (const close of this.closeColors) close();
		this.closeColors = [];
	}

	/**
	 * What was read from the core Daily notes template, with a way to the template or its setting.
	 * The way to the setting stands out when something there needs fixing, `warned` included.
	 */
	private templateRow(template: TemplateHeadings, t: SettingsStrings, warned: boolean): Setting {
		const { app } = this;
		const setting = new Setting(this.containerEl)
			.setName(t.template)
			.setDesc(templateStatus(template, t))
			.setClass('sidebar-calendar-template-status');
		if (template.status !== 'ok') setting.descEl.addClass('mod-warning');

		const file = template.status === 'ok' ? app.vault.getFileByPath(template.path) : null;
		if (file) {
			setting.addButton((button) =>
				button.setButtonText(t.openTemplate).onClick(() => {
					closeSettings(app);
					void app.workspace.getLeaf('tab').openFile(file);
				}),
			);
		}
		// The core plugin's own tab exists only while it is on; while it is off, its switch is in Core plugins.
		const [tab, label] = template.status === 'off' ? ['plugins', t.openCorePlugins] : ['daily-notes', t.openDailyNotesSettings];
		if (canOpenSettingsTab(app, tab)) {
			setting.addButton((button) => {
				button.setButtonText(label).onClick(() => openSettingsTab(app, tab));
				if (template.status !== 'ok' || warned) button.setCta();
			});
		}
		return setting;
	}

	private kindRow(kind: Kind, t: SettingsStrings): void {
		const { plugin } = this;
		new Setting(this.containerEl)
			.setName(kind.name)
			.setClass('sidebar-calendar-kind-setting')
			.then((setting) => setting.settingEl.setAttr('data-kind', kind.name))
			.then((setting) => setting.setDesc(kind.enabled ? '' : t.kindOff))
			.then((setting) => setting.addToggle((toggle) =>
				reportState(toggle
					.setTooltip(t.useAsKind)
					.setValue(kind.enabled)
					.onChange(async (value) => {
						kind.enabled = value;
						setting.setDesc(value ? '' : t.kindOff);
						await plugin.saveSettings();
					})),
			))
			.then((setting) =>
				this.closeColors.push(renderKindColorControl(plugin.app, setting.controlEl, idOf(setting.nameEl), kind.color, t, async (color) => {
					kind.color = color;
					await plugin.saveSettings();
				})),
			);
	}
}

/** Tells the elements that name others apart. */
let ids = 0;

function idOf(el: HTMLElement): string {
	el.id ||= `sidebar-calendar-setting-${++ids}`;
	return el.id;
}

/**
 * Names each dropdown, slider, field, switch and icon button after its row, which Obsidian leaves to
 * the eye. One with a tooltip, such as a category's switch, is named by both: "Work Use this
 * category". Not `aria-label`, which Obsidian shows as a tooltip on hover. The color controls name
 * their own (see `renderKindColorControl`).
 */
function nameControls(tab: HTMLElement): void {
	for (const row of Array.from(tab.querySelectorAll<HTMLElement>('.setting-item'))) {
		const name = row.querySelector<HTMLElement>('.setting-item-name');
		if (!name) continue;
		for (const control of Array.from(row.querySelectorAll<HTMLElement>('select, input, .checkbox-container, .clickable-icon'))) {
			if (control.closest('.sidebar-calendar-color')) continue;
			// A switch is a box with the tooltip around the input that has the focus.
			const tip = control.closest<HTMLElement>('[aria-label]');
			control.setAttr('aria-labelledby', tip && row.contains(tip) ? `${idOf(name)} ${idOf(tip)}` : idOf(name));
		}
	}
}

/**
 * Has a switch report whether it is on. Obsidian draws that by a class and leaves the checkbox inside
 * unchecked, which is what a screen reader hears. Newer versions put the focus on the box around the
 * checkbox instead, so there the box is the switch. Only what is reported changes: Obsidian's own
 * listeners, set before these, still do the switching.
 */
function reportState(toggle: ToggleComponent): void {
	const box = toggle.toggleEl;
	const input = box.querySelector('input');
	const show = () => {
		const on = toggle.getValue();
		if (input) input.checked = on;
		if (input && input.tabIndex >= 0) return;
		// Else it would be read as a second control of the same name.
		input?.setAttr('aria-hidden', 'true');
		box.setAttr('role', 'switch');
		box.setAttr('aria-checked', String(on));
	};
	show();
	box.addEventListener('change', show);
	box.addEventListener('keydown', show);
}

/** A note's path as Obsidian names it in links and its own settings: without `.md`. */
function templateName(path: string): string {
	return path.replace(/\.md$/i, '');
}

function templateStatus(template: TemplateHeadings, t: SettingsStrings): DocumentFragment {
	return createFragment((frag) => {
		const withPath = ({ before, after }: Around, path: string) => {
			frag.appendText(before);
			frag.createEl('code', { text: path });
			frag.appendText(after);
		};
		switch (template.status) {
			case 'off':
				frag.appendText(t.templateOff);
				break;
			case 'no-template':
				frag.appendText(t.templateNone);
				break;
			case 'missing':
				withPath(t.templateMissing, template.path);
				break;
			case 'ok':
				frag.appendText(templateName(template.path));
				break;
		}
	});
}
