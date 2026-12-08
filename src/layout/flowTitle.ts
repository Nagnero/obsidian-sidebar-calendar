/**
 * A break moves back to the last space before it when the words up to that space fill at least
 * this share of the segment, so a word is cut in two only where keeping it whole would leave the
 * segment mostly empty.
 */
const SPACE_BREAK_FILL = 0.5;

/**
 * A word is cut only where each piece keeps at least this much of it, so neither reads as one or
 * two stray letters. A Hangul syllable, a CJK character or an emoji counts 2, a syllable or a word
 * in itself and as wide as two letters; anything else counts 1. So the shortest words that can be
 * cut have 8 letters or 4 syllables; a shorter word stays whole.
 */
const MIN_PIECE = 4;
const WIDE = /[\p{Script=Hangul}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Extended_Pictographic}]/u;

/** A space a line may break at; a no-break space keeps its words together. */
const BREAK_SPACE = /^[^\S\u00a0\u2007\u202f]+$/;
/** Any space, a no-break one too: where a word ends, for what a cut leaves of it. */
const SPACE = /^\s+$/;
/** What `text-overflow: ellipsis` draws where it shortens a title. */
const ELLIPSIS = '…';

let graphemeSegmenter: Intl.Segmenter | null | undefined;

/**
 * The user-perceived characters of `text`: a Hangul syllable written as separate jamo, an emoji
 * sequence or a letter with combining marks is one. Code points where `Intl.Segmenter` is missing.
 */
export function graphemes(text: string): string[] {
	graphemeSegmenter ??= typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
	return graphemeSegmenter ? Array.from(graphemeSegmenter.segment(text), (s) => s.segment) : Array.from(text);
}

/**
 * Splits `title` over the segments of a bar that runs across several week rows, so it reads on
 * from one to the next instead of starting again in each. `rooms` are the widths the segments
 * have for text, in order, and `measure` gives the width `text` takes in the same units.
 *
 * Each segment but the last takes as many whole words as fit. Where the room ends inside a word,
 * the segment breaks at the space before it, unless that leaves the segment mostly empty
 * (`SPACE_BREAK_FILL`) while the rest of the title does not fit in the segments after it; then the
 * word is cut where the room ends, if both pieces keep enough of it (`MIN_PIECE`) and the next
 * segment shows enough of the second, ellipsis and all. A word that can be neither cut nor kept
 * whole in its segment goes on to a later segment that holds it whole, or, with none, stays where
 * more of it shows, wider than the room, for an ellipsis to shorten as it would a bar of its own:
 * in its segment when it starts it, else after the words before it or alone in the next. The space
 * at a break is dropped, and the last segment takes the rest whether it fits or not. Segments after
 * the title's end get an empty string, and so does a segment too narrow for the next grapheme,
 * which leaves it to the one after.
 */
export function flowTitle(title: string, rooms: readonly number[], measure: (text: string) => number): string[] {
	const chars = graphemes(title);
	const isBreak = (i: number) => BREAK_SPACE.test(chars[i] ?? '');
	const isSpace = (i: number) => SPACE.test(chars[i] ?? '');
	const text = (from: number, to: number) => chars.slice(from, to).join('');
	const weight = (from: number, to: number) => chars.slice(from, to).reduce((sum, g) => sum + (WIDE.test(g) ? 2 : 1), 0);

	/**
	 * Whether a segment `room` wide, starting at `from`, shows `MIN_PIECE` of the word that ends at
	 * `to` before an ellipsis, or holds the whole rest of the title and needs none.
	 */
	const shows = (from: number, to: number, room: number): boolean => {
		if (measure(text(from, chars.length)) <= room) return true;
		let enough = from;
		while (enough < to && weight(from, enough) < MIN_PIECE) enough++;
		return measure(text(from, enough)) + measure(ELLIPSIS) <= room;
	};

	/**
	 * The last place after `start` and at most `fit` where the word there can be cut, both pieces
	 * keeping `MIN_PIECE` of it and the second shown in a segment `next` wide, or -1.
	 */
	const cutAt = (start: number, fit: number, next: number): number => {
		for (let cut = fit; cut > start; cut--) {
			if (isSpace(cut - 1) || isSpace(cut)) continue;
			let head = cut;
			while (head > start && !isSpace(head - 1)) head--;
			let tail = cut;
			while (tail < chars.length && !isSpace(tail)) tail++;
			if (weight(head, cut) >= MIN_PIECE && weight(cut, tail) >= MIN_PIECE && shows(cut, tail, next)) return cut;
		}
		return -1;
	};

	/** Where the piece of a segment `room` wide ends when it starts at `from`, with `later` the rooms after it. */
	const end = (from: number, room: number, later: readonly number[]): number => {
		const fit = fitting(chars.length - from, (n) => measure(text(from, from + n)) <= room) + from;
		if (fit === chars.length || isBreak(fit)) return fit;
		let space = fit - 1;
		while (space > from && !isBreak(space)) space--;
		// Where the word the room ends in starts and ends.
		const word = space > from ? space + 1 : from;
		let wordEnd = fit;
		while (wordEnd < chars.length && !isBreak(wordEnd)) wordEnd++;
		const cut = cutAt(word, fit, later[0] ?? 0);
		if (cut >= 0 && space > from) {
			const rest = later.reduce((sum, r) => sum + r, 0);
			// Also when the rest still fits in the segments that follow: no word need be cut at all.
			const atSpace = measure(text(from, space)) >= room * SPACE_BREAK_FILL || measure(text(space + 1, chars.length)) <= rest;
			return atSpace ? space : cut;
		}
		if (cut >= 0) return cut;
		if (fit === from) return from;
		const whole = measure(text(word, wordEnd));
		if (later.some((r) => whole <= r)) return space > from ? space : from;
		// Held whole nowhere, it stays where more of it shows: after the words before it, or alone in the next segment.
		if (space > from && room - measure(text(from, word)) <= (later[0] ?? 0)) return space;
		return wordEnd;
	};

	let at = 0;
	return rooms.map((room, index) => {
		while (at < chars.length && isBreak(at)) at++;
		const from = at;
		if (index === rooms.length - 1) {
			at = chars.length;
			return text(from, at);
		}
		at = end(from, room, rooms.slice(index + 1));
		let to = at;
		while (to > from && isBreak(to - 1)) to--;
		return text(from, to);
	});
}

/** The most of `count` graphemes that `fits`, which holds for a prefix only if it holds for every shorter one. */
function fitting(count: number, fits: (n: number) => boolean): number {
	if (fits(count)) return count;
	let lo = 0;
	let hi = count;
	while (hi - lo > 1) {
		const mid = (lo + hi) >> 1;
		if (fits(mid)) lo = mid;
		else hi = mid;
	}
	return lo;
}
