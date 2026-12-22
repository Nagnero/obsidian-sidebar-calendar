import { Notice as ObsidianNotice } from 'obsidian';
import type { SettingsLanguage } from '../i18n';

/** What a notice needs of the plugin: the language it is written in, and a way to have it read out. */
export interface NoticeVoice {
	lang: () => SettingsLanguage;
	say: (text: string) => void;
}

let voice: NoticeVoice | null = null;

/** Gives the plugin's notices their voice while it is loaded; null when it unloads. */
export function setNoticeVoice(next: NoticeVoice | null): void {
	voice = next;
}

/**
 * Obsidian's notice, which a screen reader does not hear of, also read out and marked with its
 * language. Every notice of the plugin is one of these. `spoken` is what is read out when that is
 * not all the text the notice shows, as for one with a button.
 */
export class Notice extends ObsidianNotice {
	constructor(message: string | DocumentFragment, duration?: number, spoken?: string) {
		// Read before the notice takes the fragment's children.
		const text = spoken ?? (typeof message === 'string' ? message : (message.textContent ?? ''));
		super(message, duration);
		if (!voice) return;
		(this.messageEl as HTMLElement | undefined)?.setAttr('lang', voice.lang());
		voice.say(text);
	}
}

/** The most lasting notices on screen at once, so refusals never pile up over the window. */
const MOST_LASTING = 3;

/** The lasting notices on screen, by what they say, the oldest first. */
const lasting = new Map<string, Notice>();

/**
 * A notice that refuses something or asks the person to do something: it stays until it is clicked,
 * so nobody has to read it against the clock, or closed from the keyboard (`closeLasting`). Said
 * again, it takes the place of the one before, and one too many takes the place of the oldest.
 */
export class LastingNotice extends Notice {
	constructor(message: string) {
		lasting.get(message)?.hide();
		super(message, 0);
		lasting.set(message, this);
		if (lasting.size > MOST_LASTING) lasting.values().next().value?.hide();
	}

	/** Obsidian calls this for a click too. */
	hide(): void {
		for (const [message, notice] of lasting) if (notice === this) lasting.delete(message);
		super.hide();
	}
}

/** How many lasting notices are on screen. */
export function lastingCount(): number {
	return lasting.size;
}

/** Closes every lasting notice, without moving the focus. */
export function closeLasting(): void {
	for (const notice of [...lasting.values()]) notice.hide();
}
