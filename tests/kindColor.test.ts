import { test } from 'node:test';
import assert from 'node:assert/strict';
import { barTextColor, contrastRatio, isTransparent, kindColorCss, luminance, NAMED_COLORS, Rgb } from '../src/kindColor';

test('the theme accent draws as no color, so the stylesheet falls back to the accent', () => {
	assert.equal(kindColorCss(''), null);
});

test('named colors draw with the theme variable so they follow light and dark themes', () => {
	for (const color of NAMED_COLORS) assert.equal(kindColorCss(color), `var(--color-${color})`);
});

test('a custom hex draws as itself', () => {
	assert.equal(kindColorCss('#0090ff'), '#0090ff');
});

const YELLOW: Rgb = [224, 172, 0];
const CYAN: Rgb = [0, 191, 188];
const PURPLE: Rgb = [120, 82, 238];

test('contrast follows WCAG: black on white is 21, a color on itself is 1', () => {
	assert.equal(Math.round(contrastRatio([0, 0, 0], [255, 255, 255]) * 10) / 10, 21);
	assert.equal(contrastRatio(YELLOW, YELLOW), 1);
	assert.equal(Math.round(luminance([255, 255, 255]) * 1000), 1000);
	assert.equal(luminance([0, 0, 0]), 0);
});

test('light bars get black text and dark bars white, whichever reads better', () => {
	assert.equal(barTextColor(YELLOW, null), 'black');
	assert.equal(barTextColor(CYAN, null), 'black');
	assert.equal(barTextColor([255, 212, 0], null), 'black', 'a custom yellow');
	assert.equal(barTextColor([20, 40, 120], null), 'white', 'a custom navy');
	assert.equal(barTextColor(PURPLE, null), 'white');
});

test('the theme\'s own text-on-accent color is kept wherever it reads well enough', () => {
	const white: Rgb = [255, 255, 255];
	assert.equal(barTextColor(PURPLE, white), 'theme', 'white on a dark purple passes');
	assert.equal(barTextColor(YELLOW, white), 'black', 'white on yellow does not');
	const dark: Rgb = [30, 30, 46];
	assert.equal(barTextColor(CYAN, dark), 'theme', 'a theme with dark text on its accent keeps it');
	for (const bar of [YELLOW, CYAN, PURPLE, [255, 212, 0] as Rgb, [20, 40, 120] as Rgb]) {
		const text = barTextColor(bar, white);
		const rgb = text === 'theme' ? white : text === 'black' ? [0, 0, 0] as Rgb : white;
		assert.ok(contrastRatio(bar, rgb) >= 4.5, `${bar.join(',')} reads at 4.5:1 or more`);
	}
});

test('a background counts as transparent only when nothing of it shows', () => {
	for (const css of ['rgba(0, 0, 0, 0)', 'transparent', 'rgb(0 0 0 / 0)', 'rgba(255, 255, 255, 0.0)']) assert.equal(isTransparent(css), true, css);
	for (const css of ['rgb(246, 246, 246)', 'rgba(0, 0, 0, 0.5)', '#ffffff', 'rgb(0 0 0 / 50%)', 'rgba(10, 20, 30, 1)', 'rgb(224, 172, 0)', 'rgb(0, 0, 0)', 'rgb(0 0 0)', 'oklch(0.7 0.1 90)']) {
		assert.equal(isTransparent(css), false, css);
	}
});
