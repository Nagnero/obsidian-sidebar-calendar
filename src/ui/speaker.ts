/** How long the region stays empty before a text comes into it, so the same text said twice is read twice. */
const GAP_MS = 100;
/** The same for a text with a topic, which more presses of one button soon replace. */
const TOPIC_GAP_MS = 400;
/** The same for a text that replaces one just read, so of several quick changes only the last is read after the first. */
const SETTLE_MS = 1000;

interface Announcement {
	text: string;
	topic: string | null;
	urgent: boolean;
}

/**
 * Has a screen reader say the plugin's texts politely, whether or not a calendar is open, from an
 * unseen region at the end of the window in use. A region is made once per window and never rebuilt,
 * since one made along with its text is often not read out. It says one announcement at a time, each
 * left in the region long enough to be read whole, so a later one never cuts an earlier one short.
 * Whatever came while one was read is joined into the next, in order, so a burst is read once.
 *
 * An announcement with a `topic`, such as the month shown or whether a to-do is done, is about how
 * things are now: it takes the place of one of the same topic, waiting or being read, and is read on
 * its own. An `urgent` one, a refusal, goes before all that are not, and takes over from one being
 * read, which a screen reader has by then.
 */
export class Speaker {
	private regions: HTMLElement[] = [];
	private waiting: Announcement[] = [];
	private reading: { items: Announcement[]; topic: string | null; urgent: boolean; heard: boolean; settling: boolean } | null = null;
	private timers: number[] = [];

	/** `lang` gives the language the texts are in, for the voice they are read with. */
	constructor(private lang: () => string) {}

	/** Makes the region of the window in use ahead of the first text. */
	prepare(): void {
		this.region();
	}

	say(text: string, topic: string | null = null, urgent = false): void {
		if (text === '') return;
		this.waiting = this.waiting.filter((item) => item.text !== text && (topic === null || item.topic !== topic));
		this.waiting.push({ text, topic, urgent });
		const now = this.reading;
		if (now === null) {
			this.next();
		} else if (topic !== null && now.topic === topic) {
			this.next(now.heard || now.settling ? topic : null);
		} else if (urgent && !now.urgent) {
			// One the region does not have yet has not been read: it waits again.
			if (!now.heard) this.waiting.unshift(...now.items);
			this.next();
		}
	}

	/** Leaves out what waits about `topic`, which is no longer so. */
	drop(topic: string): void {
		this.waiting = this.waiting.filter((item) => item.topic !== topic);
		if (this.reading?.topic === topic && !this.reading.heard) this.next();
	}

	/** Says nothing more, and takes the regions away. */
	stop(): void {
		this.clearTimers();
		this.waiting = [];
		this.reading = null;
		for (const region of this.regions) region.remove();
		this.regions = [];
	}

	/** Reads what comes next; `replaced` is the topic it was already heard on, when a newer text on it cuts that short. */
	private next(replaced: string | null = null): void {
		this.clearTimers();
		const items = this.takeNext();
		const text = items.map((item) => item.text).join(' ');
		const topic = items.length === 1 ? (items[0]?.topic ?? null) : null;
		const region = text === '' ? null : this.region();
		if (region === null) {
			this.reading = null;
			return;
		}
		const urgent = items.some((item) => item.urgent);
		const settling = !urgent && topic !== null && topic === replaced;
		const reading = { items, topic, urgent, heard: false, settling };
		this.reading = reading;
		const gap = settling ? SETTLE_MS : topic === null || urgent ? GAP_MS : TOPIC_GAP_MS;
		region.setText('');
		this.timers = [
			window.setTimeout(() => {
				region.setAttr('lang', this.lang());
				region.setText(text);
				reading.heard = true;
			}, gap),
			window.setTimeout(() => {
				region.setText('');
				this.next();
			}, gap + Math.max(4000, 1500 + 70 * text.length)),
		];
	}

	/** Takes from those waiting what is read together next: the urgent ones, else one with a topic, else those up to the next with one. */
	private takeNext(): Announcement[] {
		const { waiting } = this;
		const own = waiting.findIndex((item) => item.topic !== null);
		const items = waiting.some((item) => item.urgent)
			? waiting.filter((item) => item.urgent)
			: waiting.slice(0, own === 0 ? 1 : own < 0 ? waiting.length : own);
		this.waiting = waiting.filter((item) => !items.includes(item));
		return items;
	}

	private clearTimers(): void {
		for (const timer of this.timers) window.clearTimeout(timer);
		this.timers = [];
	}

	/** Lets go of the window of `doc`, which is closing: its region would keep the whole document in memory. */
	leave(doc: Document): void {
		this.regions = this.regions.filter((region) => region.doc !== doc);
	}

	private region(): HTMLElement | null {
		const doc = window.activeDocument as Document | undefined;
		if (!doc) return null;
		const known = this.regions.find((region) => region.doc === doc);
		if (known) return known;
		const region = doc.body.createDiv({ cls: 'sidebar-calendar__sr-only sidebar-calendar__live', attr: { 'aria-live': 'polite', 'aria-atomic': 'true' } });
		this.regions.push(region);
		return region;
	}
}
