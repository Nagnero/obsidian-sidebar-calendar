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

test('control: a first word that does not fit anywhere whole is still cut (no space to go back to)', () => {
	assert.deepEqual(flowTitle('Quarterly planning workshop', [50, 30], measure), ['Quarter', 'ly planning workshop']);
});

test('control: a long first part still breaks at a space as before', () => {
	assert.deepEqual(flowTitle('부산 출장 컨퍼런스 발표 준비', [115, 70], measure), ['부산 출장 컨퍼런스', '발표 준비']);
});
