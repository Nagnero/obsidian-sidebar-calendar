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

/** The lasting notices on screen, by what they say. */
const lasting = new Map<string, Notice>();

/**
 * A notice that refuses something or asks the person to do something: it stays until it is clicked,
 * so nobody has to read it against the clock. Said again, it takes the place of the one before.
 */
export class LastingNotice extends Notice {
	constructor(message: string) {
		lasting.get(message)?.hide();
		super(message, 0);
		lasting.set(message, this);
	}
}
