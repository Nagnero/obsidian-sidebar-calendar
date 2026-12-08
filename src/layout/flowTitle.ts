/**
 * A break moves back to the last space before it when the words up to that space fill at least
 * this share of the segment, so a word is cut in two only where keeping it whole would leave the
 * segment mostly empty.
 */
const SPACE_BREAK_FILL = 0.5;

/** A space a line may break at; a no-break space keeps its words together. */
const BREAK_SPACE = /^[^\S\u00a0\u2007\u202f]+$/;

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
 * Each segment but the last takes as many whole graphemes as fit, breaking at a space instead
 * when one is close enough (`SPACE_BREAK_FILL`) or when the rest fits in the segments after it;
 * the space itself is dropped. The last segment
 * takes the rest whether it fits or not, so only it may need an ellipsis. Segments after the
 * title's end get an empty string, and so does a segment too narrow for the next grapheme, which
 * leaves it to the one after.
 */
export function flowTitle(title: string, rooms: readonly number[], measure: (text: string) => number): string[] {
	const chars = graphemes(title);
	const isSpace = (i: number) => BREAK_SPACE.test(chars[i] ?? '');
	const text = (from: number, to: number) => chars.slice(from, to).join('');
	let at = 0;
	return rooms.map((room, index) => {
		while (at < chars.length && isSpace(at)) at++;
		const from = at;
		if (index === rooms.length - 1) {
			at = chars.length;
			return text(from, at);
		}
		let fit = fitting(chars.length - from, (n) => measure(text(from, from + n)) <= room) + from;
		if (fit < chars.length && !isSpace(fit)) {
			let space = fit - 1;
			while (space > from && !isSpace(space)) space--;
			// Also when the rest still fits in the segments that follow: no word need be cut at all.
			const later = rooms.slice(index + 1).reduce((sum, r) => sum + r, 0);
			if (space > from && (measure(text(from, space)) >= room * SPACE_BREAK_FILL || measure(text(space + 1, chars.length)) <= later)) fit = space;
		}
		at = fit;
		while (fit > from && isSpace(fit - 1)) fit--;
		return text(from, fit);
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
