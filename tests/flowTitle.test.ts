import assert from 'node:assert/strict';
import { test } from 'node:test';
import { flowTitle, graphemes } from '../src/layout/flowTitle';

/** A Hangul syllable 12 wide, a space 4, an emoji 16, anything else 7. */
function measure(text: string): number {
	return graphemes(text).reduce((sum, g) => sum + (/^\s$/.test(g) ? 4 : /\p{Script=Hangul}/u.test(g) ? 12 : /\p{Extended_Pictographic}/u.test(g) ? 16 : 7), 0);
}

test("the mockup's entries: the long title goes on in the next row, the short one leaves it empty", () => {
	assert.deepEqual(flowTitle('부산 출장 컨퍼런스 발표 준비', [115, 70], measure), ['부산 출장 컨퍼런스', '발표 준비']);
	assert.deepEqual(flowTitle('치과', [30, 60], measure), ['치과', '']);
});

test('a title over three rows breaks twice, each time at a space', () => {
	assert.deepEqual(flowTitle('부산 출장 컨퍼런스 발표 준비 자료', [60, 60, 60], measure), ['부산 출장', '컨퍼런스', '발표 준비 자료']);
});

test('a break goes back to a space close before it, and the space is shown in neither row', () => {
	// "Team offsite r" does not fit in 88; the space before "review" is 7 back.
	assert.deepEqual(flowTitle('Team offsite review', [88, 60], measure), ['Team offsite', 'review']);
	// The break falls right on the space.
	assert.deepEqual(flowTitle('Team offsite review', [82, 60], measure), ['Team offsite', 'review']);
});

test('a word is cut between letters when the last space would leave the row mostly empty', () => {
	assert.deepEqual(flowTitle('Go International', [60, 50], measure), ['Go Intern', 'ational']);
	// Not when the rest fits whole in the rows after it: then no word needs cutting.
	assert.deepEqual(flowTitle('Go International', [60, 100], measure), ['Go', 'International']);
	// Not after "Quarter": "ly" would be two stray letters. Each piece keeps four, and the next row shows them.
	assert.deepEqual(flowTitle('Quarterly planning workshop', [50, 40], measure), ['Quart', 'erly planning workshop']);
	// A next row of 30 would show only "erl…": the word is shortened whole in its own row instead.
	assert.deepEqual(flowTitle('Quarterly planning workshop', [50, 30], measure), ['Quarterly', 'planning workshop']);
});

test('a no-break space is not a place to break', () => {
	// "Dr." would fill more than half of 40, so a plain space there would be taken. Cut at the end of
	// the row instead, "Kimberly" would leave "Ki", so the two go on whole to the next row.
	assert.deepEqual(flowTitle('Dr. Kimberly visit', [40, 100], measure), ['Dr.', 'Kimberly visit']);
	assert.deepEqual(flowTitle('Dr.\u00a0Kimberly visit', [40, 100], measure), ['', 'Dr.\u00a0Kimberly visit']);
});

test('a grapheme is never split, and what a cut leaves is counted in graphemes: a letter with its accent, an emoji sequence, Hangul written as jamo', () => {
	const accent = 'e\u0301';
	const family = '\u{1f468}\u200d\u{1f469}\u200d\u{1f467}';
	const jamo = '\u1112\u1161\u11ab';
	const title = `${accent}${family}${jamo}x`;
	assert.equal(graphemes(title).length, 4);
	// They take 7, 16, 12 and 7 and count 1, 2, 2 and 1, though they are 11 code points: too short
	// a word to cut, so it goes whole to a row that holds it, or stays in the first to be shortened.
	assert.deepEqual(flowTitle(title, [23, 50], measure), ['', title]);
	assert.deepEqual(flowTitle(title, [20, 20, 25], measure), [title, '', '']);
	// Long enough, they are cut between graphemes, each piece keeping two syllables, two emoji or four letters.
	assert.deepEqual(flowTitle('\uac00\uc871\uc5ec\ud589'.normalize('NFD'), [30, 100], measure), ['\uac00\uc871'.normalize('NFD'), '\uc5ec\ud589'.normalize('NFD')]);
	assert.deepEqual(flowTitle(family.repeat(4), [40, 100], measure), [family.repeat(2), family.repeat(2)]);
	assert.deepEqual(flowTitle(accent.repeat(8), [40, 100], measure), [accent.repeat(4), accent.repeat(4)]);
});

test('the last row takes the rest even when it does not fit, so only it is cut with an ellipsis', () => {
	assert.deepEqual(flowTitle('Quarterly planning workshop', [30, 40], measure), ['Quar', 'terly planning workshop']);
	// Cut there, a last row of 30 would show only "ter…"; so "Quarterly" is shortened in its own row.
	assert.deepEqual(flowTitle('Quarterly planning workshop', [30, 30], measure), ['Quarterly', 'planning workshop']);
});

test('a row too narrow for the next grapheme stays empty and the title goes on in the next', () => {
	assert.deepEqual(flowTitle('치과 예약', [8, 100], measure), ['', '치과 예약']);
	assert.deepEqual(flowTitle('치과 예약', [0, 0, 100], measure), ['', '', '치과 예약']);
});

test('a title that fits in its first row leaves the rows after it empty', () => {
	assert.deepEqual(flowTitle('Dentist', [200, 50, 50], measure), ['Dentist', '', '']);
});

test('one row keeps the whole title, and no row gets nothing', () => {
	assert.deepEqual(flowTitle('Quarterly planning workshop', [10], measure), ['Quarterly planning workshop']);
	assert.deepEqual(flowTitle('Dentist', [], measure), []);
});

test('the rows put back together give the title, and each row but the last fits', () => {
	const title = 'Weekly sync with the design team about the new onboarding flow';
	for (const room of [20, 35, 50, 80, 120]) {
		const pieces = flowTitle(title, [room, room, room, room, 400], measure);
		assert.equal(pieces.join('').replace(/\s/g, ''), title.replace(/\s/g, ''), `room ${room}`);
		pieces.slice(0, -1).forEach((piece) => assert.ok(measure(piece) <= room, `"${piece}" fits in ${room}`));
	}
});

test('a long word whose rest fits nowhere after the cut is measured about once per place, not the whole rest at every place it could be cut', () => {
	// j1-review #6: a 200-letter word in rows [450, 20] measured 11,378 characters, 57 times the title.
	for (const title of ['x'.repeat(200), 'https://example.com/' + 'abcdefghij'.repeat(18), '가'.repeat(200)]) {
		let measured = 0;
		const pieces = flowTitle(title, [450, 20], (text) => {
			measured += text.length;
			return [...text].length * 7;
		});
		assert.equal(pieces.join(''), title);
		assert.ok(measured <= 10 * title.length, `${title.slice(0, 10)}…: ${measured} characters measured`);
	}
});
