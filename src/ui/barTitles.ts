import { flowTitle } from '../layout/flowTitle';

const TITLE_SELECTOR = '.sidebar-calendar__bar-title';
/** A canvas and the page can lay the same text out a fraction of a pixel apart; this keeps a piece from spilling. */
const SLACK_PX = 1;
/** More than this many remembered widths or titles, and they are forgotten, so resizing for long never grows them unbounded. */
const CACHE_LIMIT = 4000;

/**
 * Lets the title of an entry whose bar runs over several week rows read on from row to row (see
 * `flowTitle`) instead of starting again in each. Text is measured on a canvas, remembered per
 * font, and each title's pieces per set of widths, so a render or a resize of the pane reads the
 * bars' widths in one go and measures only what it has not seen before.
 */
export class BarTitles {
	private ctx: CanvasRenderingContext2D | null | undefined;
	/** The font the remembered widths were measured in. */
	private font = '';
	private widths = new Map<string, number>();
	private pieces = new Map<string, string[]>();
	/** Each title element's whole title: what it was drawn with, before it was split. */
	private titles = new WeakMap<HTMLElement, string>();
	/** The room for text in a bar of each shape (see `shapeOf`), as `fit` last measured it, and the weeks' width then. */
	private rooms = new Map<string, number>();
	private weeksWidth = 0;
	/** `fit`'s text widths, for `prefill` to use before anything is laid out. */
	private measure: ((text: string) => number) | null = null;

	/**
	 * Before the bars are laid out: splits their titles at the room bars of the same shape had when
	 * `fit` last measured them. Unless the pane's width or the font changed since, `fit` then finds
	 * every title right, and a render does not lay the page out a second time to change them.
	 */
	prefill(weeksEl: HTMLElement): void {
		const measure = this.measure;
		if (!measure) return;
		for (const segments of this.entries(weeksEl)) {
			const rooms = segments.map((el) => this.rooms.get(shapeOf(el)));
			if (rooms.every((room): room is number => room !== undefined)) this.show(segments, rooms, measure);
		}
	}

	/**
	 * Splits the titles of the bars drawn in `weeksEl` over their entry's segments, in the order the
	 * rows show them, so the first segment shown starts the title even when the entry starts in a
	 * week above. A segment that holds more of the title after it shows no ellipsis.
	 */
	fit(weeksEl: HTMLElement): void {
		const split = this.entries(weeksEl);
		const first = split[0]?.[0];
		if (!first) return;
		const style = first.win.getComputedStyle(first);
		const measure = this.measurer(style, first.doc);
		if (!measure) return;
		const padding = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
		// Every width is read before any text is written, so the page is laid out once for all of them.
		const width = weeksEl.getBoundingClientRect().width;
		const measured = split.map((segments) => segments.map((el) => ({ el, width: el.getBoundingClientRect().width })));
		if (width !== this.weeksWidth) this.rooms.clear();
		this.weeksWidth = width;
		for (const segments of measured) {
			// A segment not laid out (its week hidden) has no room to give; the title goes on in the others.
			const shown = segments.filter((segment) => segment.width > 0);
			const rooms = shown.map(({ el, width }) => {
				const room = Math.floor(width - padding - SLACK_PX);
				this.rooms.set(shapeOf(el), room);
				return room;
			});
			this.show(shown.map(({ el }) => el), rooms, measure);
		}
	}

	/** Measures again from scratch: a font has finished loading, so text of the same font name may be wider. */
	forget(): void {
		// The canvas is of the window the view was in, whose fonts it measures.
		this.ctx = undefined;
		this.font = '';
		this.widths.clear();
		this.pieces.clear();
	}

	/** The title elements of each entry drawn in more than one segment, in the order the rows show them. */
	private entries(weeksEl: HTMLElement): HTMLElement[][] {
		const entries = new Map<string, HTMLElement[]>();
		weeksEl.querySelectorAll<HTMLElement>(TITLE_SELECTOR).forEach((el) => {
			const id = el.parentElement?.dataset.event;
			if (id === undefined) return;
			if (!this.titles.has(el)) this.titles.set(el, el.getText());
			const segments = entries.get(id);
			if (segments) segments.push(el);
			else entries.set(id, [el]);
		});
		return [...entries.values()].filter((segments) => segments.length > 1);
	}

	/**
	 * Gives each segment its piece of the title, touching only those whose text changes. A piece
	 * wider than its segment is a word too short to cut, which keeps the usual ellipsis there.
	 */
	private show(segments: HTMLElement[], rooms: number[], measure: (text: string) => number): void {
		const title = segments[0] && this.titles.get(segments[0]);
		if (title === undefined) return;
		const pieces = this.split(title, rooms, measure);
		segments.forEach((el, i) => {
			const text = pieces[i] ?? '';
			if (el.getText() !== text) el.setText(text);
			el.toggleClass('is-flowing', i < segments.length - 1 && measure(text) <= (rooms[i] ?? 0));
		});
	}

	private split(title: string, rooms: number[], measure: (text: string) => number): string[] {
		const key = `${rooms.join(' ')}\n${title}`;
		const known = this.pieces.get(key);
		if (known) return known;
		if (this.pieces.size > CACHE_LIMIT) this.pieces.clear();
		const pieces = flowTitle(title, rooms, measure);
		this.pieces.set(key, pieces);
		return pieces;
	}

	/** Text widths in the titles' font, or null when there is no canvas to measure on. */
	private measurer(style: CSSStyleDeclaration, doc: Document): ((text: string) => number) | null {
		this.ctx ??= doc.createElement('canvas').getContext('2d');
		const ctx = this.ctx;
		if (!ctx) return null;
		const font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
		if (`${font} ${style.letterSpacing}` !== this.font) {
			this.forget();
			this.font = `${font} ${style.letterSpacing}`;
		}
		ctx.font = font;
		ctx.letterSpacing = style.letterSpacing === 'normal' ? '0px' : style.letterSpacing;
		this.measure = (text) => {
			const known = this.widths.get(text);
			if (known !== undefined) return known;
			if (this.widths.size > CACHE_LIMIT) this.widths.clear();
			const width = ctx.measureText(text).width;
			this.widths.set(text, width);
			return width;
		};
		return this.measure;
	}
}

/** What a segment's width depends on: the days its bar spans, and whether it runs on past either end. */
function shapeOf(title: HTMLElement): string {
	const bar = title.parentElement;
	if (!bar) return '';
	return `${bar.style.gridColumn}${bar.hasClass('is-continued-before') ? '<' : ''}${bar.hasClass('is-continued-after') ? '>' : ''}`;
}
