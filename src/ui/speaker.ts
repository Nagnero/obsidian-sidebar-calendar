/** How long the region stays empty before a text comes into it, so the same text said twice is read twice. */
const GAP_MS = 100;
/** The same for a text with a topic, which more presses of one button soon replace. */
const TOPIC_GAP_MS = 400;

interface Announcement {
	text: string;
	topic: string | null;
}

/**
 * Has a screen reader say the plugin's texts politely, whether or not a calendar is open, from an
 * unseen region at the end of the window in use. A region is made once per window and never rebuilt,
 * since one made along with its text is often not read out. It says one announcement at a time, each
 * left in the region long enough to be read whole, so a later one never cuts an earlier one short.
 * Whatever came while one was read is joined into the next, in order, so a burst is read once,
 * completely, and no text in it is dropped.
 *
 * An announcement with a `topic`, such as the month shown, is about how things are now: it takes the
 * place of one of the same topic, waiting or being read, and is read on its own.
 */
export class Speaker {
	private regions: HTMLElement[] = [];
	private waiting: Announcement[] = [];
	private reading: { topic: string | null } | null = null;
	private timers: number[] = [];

	/** `lang` gives the language the texts are in, for the voice they are read with. */
	constructor(private lang: () => string) {}

	/** Makes the region of the window in use ahead of the first text. */
	prepare(): void {
		this.region();
	}

	say(text: string, topic: string | null = null): void {
		if (text === '') return;
		if (topic !== null) this.waiting = this.waiting.filter((item) => item.topic !== topic);
		this.waiting.push({ text, topic });
		if (this.reading === null || (topic !== null && this.reading.topic === topic)) this.next();
	}

	/** Says nothing more, and takes the regions away. */
	stop(): void {
		this.clearTimers();
		this.waiting = [];
		this.reading = null;
		for (const region of this.regions) region.remove();
		this.regions = [];
	}

	private next(): void {
		this.clearTimers();
		const topic = this.waiting[0]?.topic ?? null;
		const own = this.waiting.findIndex((item) => item.topic !== null);
		const text = this.waiting.splice(0, topic !== null ? 1 : own < 0 ? this.waiting.length : own).map((item) => item.text).join(' ');
		const region = text === '' ? null : this.region();
		if (region === null) {
			this.reading = null;
			return;
		}
		this.reading = { topic };
		const gap = topic === null ? GAP_MS : TOPIC_GAP_MS;
		region.setText('');
		this.timers = [
			window.setTimeout(() => {
				region.setAttr('lang', this.lang());
				region.setText(text);
			}, gap),
			window.setTimeout(() => {
				region.setText('');
				this.next();
			}, gap + Math.max(4000, 1500 + 70 * text.length)),
		];
	}

	private clearTimers(): void {
		for (const timer of this.timers) window.clearTimeout(timer);
		this.timers = [];
	}

	private region(): HTMLElement | null {
		const doc = window.activeDocument as Document | undefined;
		if (!doc) return null;
		const known = this.regions.find((region) => region.doc === doc);
		if (known) return known;
		const region = doc.body.createDiv({ cls: 'sidebar-calendar__sr-only sidebar-calendar__live', attr: { 'aria-live': 'polite', 'aria-atomic': 'true' } });
		// Those of windows closed since are gone with them.
		this.regions = [...this.regions.filter((other) => other.isConnected), region];
		return region;
	}
}
