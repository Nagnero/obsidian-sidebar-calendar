import assert from 'node:assert/strict';
import { test } from 'node:test';
import { flowTitle, graphemes } from '../src/layout/flowTitle';

/** Same units as tests/flowTitle.test.ts: a Hangul syllable 12, a space 4, anything else 7. */
function measure(text: string): number {
	return graphemes(text).reduce((sum, g) => sum + (/^\s$/.test(g) ? 4 : /\p{Script=Hangul}/u.test(g) ? 12 : 7), 0);
}

test('a short first word moves on whole when the rest still fits in the rows after it (tablet: 연말 | 가족 여행…)', () => {
	assert.deepEqual(flowTitle('연말 가족 여행 강릉 바다 보러 가기', [50, 400], measure), ['연말', '가족 여행 강릉 바다 보러 가기']);
});

test('a one-day first row keeps Korean words whole when the next row has room (팀 | 워크숍)', () => {
	assert.deepEqual(flowTitle('팀 워크숍', [36, 74], measure), ['팀', '워크숍']);
});

test('control: a long first word that does not fit anywhere whole is still cut (no space to go back to), four letters kept on each side', () => {
	// "Quarter" | "ly" would leave two stray letters.
	assert.deepEqual(flowTitle('Quarterly planning workshop', [50, 40], measure), ['Quart', 'erly planning workshop']);
});

test('control: a long first part still breaks at a space as before', () => {
	assert.deepEqual(flowTitle('부산 출장 컨퍼런스 발표 준비', [115, 70], measure), ['부산 출장 컨퍼런스', '발표 준비']);
});

test('a short word is never cut: it goes on whole to a later row that holds it (시무 | 식, 연 | 말, Famil | y)', () => {
	assert.deepEqual(flowTitle('시무식 준비', [30, 100], measure), ['', '시무식 준비']);
	assert.deepEqual(flowTitle('연말 가족 여행 강릉 바다 보러 가기', [22, 300], measure), ['', '연말 가족 여행 강릉 바다 보러 가기']);
	assert.deepEqual(flowTitle('Family dinner', [35, 100], measure), ['', 'Family dinner']);
});

test('a short word no later row holds stays whole in its own row, for the ellipsis there, and the next word goes on (Famil | y dinner, 치 | 과)', () => {
	assert.deepEqual(flowTitle('Family dinner', [35, 35], measure), ['Family', 'dinner']);
	assert.deepEqual(flowTitle('치과', [20, 20], measure), ['치과', '']);
});

test('after whole words, a word is cut only when both pieces keep two syllables (팀 워 | 크숍, 팀 워크 | 숍)', () => {
	assert.deepEqual(flowTitle('팀 워크숍 준비 회의', [42, 40], measure), ['팀', '워크숍 준비 회의']);
	assert.deepEqual(flowTitle('팀 컨퍼런스 발표', [58, 40], measure), ['팀 컨퍼', '런스 발표']);
	// A last row of 30 would show "런…" after the cut; "컨퍼런스" fits in neither row, so it stays
	// shortened where more of it shows, after "팀".
	assert.deepEqual(flowTitle('팀 컨퍼런스 발표', [58, 30], measure), ['팀 컨퍼런스', '발표']);
});

test('a word no row holds whole goes where more of it shows: after the words before it, or alone in the next row', () => {
	assert.deepEqual(flowTitle('Go International', [73, 20], measure), ['Go International', '']);
	assert.deepEqual(flowTitle('Family dinner', [80, 40], measure), ['Family', 'dinner']);
});

test('at any widths, a cut leaves at least four letters or two syllables on each side, all shown, and a row but the last overflows only for a word no later row holds', () => {
	const titles = [
		'부산 출장 컨퍼런스 발표 준비',
		'연말 가족 여행 강릉 바다 보러 가기',
		'시무식 준비',
		'치과',
		'팀 워크숍',
		'컨퍼런스준비회의',
		'Family dinner',
		'Quarterly planning workshop',
		'Go International',
		'Offsite: design sprint and roadmap review with leadership',
		'Supercalifragilistic expialidocious',
	];
	const widths = [0, 10, 20, 30, 40, 55, 70, 100, 150];
	const weight = (word: string) => graphemes(word).reduce((sum, g) => sum + (/\p{Script=Hangul}/u.test(g) ? 2 : 1), 0);
	/** What a row `room` wide shows of `piece`: all of it, or as much as fits with an ellipsis. */
	const shown = (piece: string, room: number) => {
		if (measure(piece) <= room) return piece;
		const chars = graphemes(piece);
		let n = 0;
		while (n < chars.length && measure(chars.slice(0, n + 1).join('')) + measure('…') <= room) n++;
		return chars.slice(0, n).join('');
	};
	for (const title of titles) {
		for (const a of widths) {
			for (const rooms of widths.flatMap((b) => [[a, b], [a, 300, b], [a, b, a]])) {
				const pieces = flowTitle(title, rooms, measure);
				const what = `${title} in ${rooms.join(', ')}: ${pieces.join(' | ')}`;
				assert.equal(pieces.join('').replace(/\s/g, ''), title.replace(/\s/g, ''), what);
				pieces.slice(0, -1).forEach((piece, i) => {
					if (measure(piece) <= (rooms[i] ?? 0)) return;
					const last = piece.split(' ').pop() ?? '';
					assert.ok(!rooms.slice(i + 1).some((room) => measure(last) <= room), what);
				});
				let at = 0;
				let previous: string | null = null;
				pieces.forEach((piece, i) => {
					if (piece === '') return;
					while (!title.startsWith(piece, at)) at++;
					// No space between this piece and the one before: a word was cut there.
					if (previous !== null && /\S/.test(title[at - 1] ?? ' ')) {
						assert.ok(weight(previous.split(/\s/).pop() ?? '') >= 4, what);
						assert.ok(weight(shown(piece, rooms[i] ?? 0).split(/\s/)[0] ?? '') >= 4, what);
					}
					at += piece.length;
					previous = piece;
				});
			}
		}
	}
});

// j1-review: the rule's promises, checked as displayed over the layouts a calendar draws: [first part, full weeks…, last part].
const LAYOUT_TITLES = [
	'東京出張の準備会議', '歯医者に行く日', 'https://example.com/a/very/long/path/that/never/ends', 'Supercalifragilisticexpialidocious',
	'2027년 시무식 준비', '회의 📅 Q4 리뷰', '가족여행 준비'.normalize('NFD'), 'Dr. Kimberly visit', '오늘의할일목록정리하기',
	'Housewarming party', 'Quarterly planning workshop', '부산 출장 컨퍼런스 발표 준비', 'Family dinner', '치과', '시무식 준비',
	'👨‍👩‍👧👨‍👩‍👧👨‍👩‍👧👨‍👩‍👧 party', 'Ünïcödé façade déjà vu', 'ab-cd-ef-gh-ij-kl-mn',
];

test('over the layouts a calendar draws, every cut shows four units of the word on each side, and its second piece is in the very next row', () => {
	const WIDE_CHAR = /[\p{Script=Hangul}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Extended_Pictographic}]/u;
	const width = (text: string) => graphemes(text).reduce((sum, g) => sum + (/^\s$/.test(g) ? 4 : WIDE_CHAR.test(g) ? (/\p{Extended_Pictographic}/u.test(g) ? 16 : 12) : 7), 0);
	const units = (s: string) => graphemes(s).reduce((sum, g) => sum + (WIDE_CHAR.test(g) ? 2 : 1), 0);
	/** What a row `room` wide shows of `piece`: all of it, or as much as fits before an ellipsis. */
	const shown = (piece: string, room: number) => {
		if (width(piece) <= room) return piece;
		const chars = graphemes(piece);
		let n = 0;
		while (n < chars.length && width(chars.slice(0, n + 1).join('')) + width('…') <= room) n++;
		return chars.slice(0, n).join('');
	};
	const problems = new Set<string>();
	const parts = [10, 20, 26, 36, 52, 96, 210, 330];
	for (const title of LAYOUT_TITLES) {
		for (const full of [96, 210, 420]) {
			for (const p of parts.filter((r) => r <= full)) {
				for (const q of parts.filter((r) => r <= full)) {
					for (const rooms of [[p, q], [p, full, q], [full, q], [p, full], [p, full - 4, full - 2]]) {
						const pieces = flowTitle(title, rooms, width);
						let at = 0;
						const starts = pieces.map((piece) => {
							if (piece === '') return -1;
							while (!title.startsWith(piece, at)) at++;
							at += piece.length;
							return at - piece.length;
						});
						for (let i = 1; i < pieces.length; i++) {
							const start = starts[i] ?? -1;
							const before = title[start - 1];
							if (start === -1 || before === undefined || /\s/.test(before)) continue;
							const what = `${JSON.stringify(title)} ${JSON.stringify(rooms)} => ${JSON.stringify(pieces)}`;
							if (starts[i - 1] === -1) problems.add(`an empty row between the pieces of a cut word: ${what}`);
							const head = shown(pieces[i - 1] ?? '', rooms[i - 1] ?? 0).split(/\s/).pop() ?? '';
							const tail = shown(pieces[i] ?? '', rooms[i] ?? 0).split(/\s/)[0] ?? '';
							if (units(head) < 4 || units(tail) < 4) problems.add(`a stray piece "${head}" | "${tail}": ${what}`);
						}
					}
				}
			}
		}
	}
	assert.deepEqual([...problems].slice(0, 10), []);
});
