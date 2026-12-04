import type { App } from 'obsidian';

/**
 * The Settings modal's own methods. They are not part of Obsidian's public API, so every use is
 * guarded and a missing one hides the button that needs it.
 */
interface InternalSettings {
	open?: unknown;
	close?: unknown;
	openTabById?: unknown;
	settingTabs?: unknown;
	pluginTabs?: unknown;
}

function internalSettings(app: App): InternalSettings | null {
	const setting = (app as unknown as { setting?: unknown }).setting;
	return typeof setting === 'object' && setting !== null ? setting : null;
}

/** Whether `openSettingsTab(app, id)` can show that tab, such as a core plugin's that is turned on. */
export function canOpenSettingsTab(app: App, id: string): boolean {
	const setting = internalSettings(app);
	if (typeof setting?.openTabById !== 'function') return false;
	const tabs = [setting.settingTabs, setting.pluginTabs].flatMap((list) => (Array.isArray(list) ? (list as unknown[]) : []));
	// Without the tab lists to check against, trust openTabById to cope with an unknown id.
	return tabs.length === 0 || tabs.some((tab) => typeof tab === 'object' && tab !== null && (tab as { id?: unknown }).id === id);
}

/** Switches the open Settings to the tab `id`, as clicking it in the sidebar would. */
export function openSettingsTab(app: App, id: string): void {
	const setting = internalSettings(app);
	if (typeof setting?.openTabById === 'function') (setting.openTabById as (id: string) => unknown).call(setting, id);
}

/** Closes Settings, so a note opened from it is not hidden behind it. */
export function closeSettings(app: App): void {
	const setting = internalSettings(app);
	if (typeof setting?.close === 'function') (setting.close as () => unknown).call(setting);
}

/** Opens Settings on the tab `id`, from outside it, such as from the calendar's warnings. */
export function showSettingsTab(app: App, id: string): void {
	const setting = internalSettings(app);
	if (typeof setting?.open !== 'function') return;
	(setting.open as () => unknown).call(setting);
	openSettingsTab(app, id);
}
