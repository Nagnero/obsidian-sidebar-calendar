/** Obsidian's named colors, drawn with `var(--color-<name>)` so they follow the light or dark theme. */
export const NAMED_COLORS = ['red', 'orange', 'yellow', 'green', 'cyan', 'blue', 'purple', 'pink'] as const;
export type NamedColor = (typeof NAMED_COLORS)[number];

/** A custom color picked with the native color input, always lowercase `#rrggbb`. */
export type HexColor = `#${string}`;

/** A kind's color: `''` is the theme accent, then a named color, or a custom hex. */
export type KindColor = '' | NamedColor | HexColor;

/** The choices offered as dots in the settings popover, theme accent first. */
export const PALETTE: readonly ('' | NamedColor)[] = ['', ...NAMED_COLORS];

const HEX = /^#[0-9a-f]{6}$/i;

/** Parses a stored color. Anything that is not a known choice becomes the theme accent. */
export function parseKindColor(value: unknown): KindColor {
	if (typeof value !== 'string') return '';
	if (HEX.test(value)) return value.toLowerCase() as HexColor;
	return NAMED_COLORS.find((c) => c === value) ?? '';
}

/** The CSS color to draw a kind with; null means the theme accent (the stylesheet's fallback). */
export function kindColorCss(color: KindColor): string | null {
	if (color === '') return null;
	if (color.startsWith('#')) return color;
	return `var(--color-${color})`;
}

/**
 * The order new categories take the named colors in: each next to the ones before it as far apart
 * in hue as the palette allows, and the light ones, hard to tell apart and to read on, last.
 */
export const NEW_KIND_COLORS: readonly NamedColor[] = ['blue', 'orange', 'green', 'purple', 'red', 'cyan', 'pink', 'yellow'];

/** An sRGB color as channels from 0 to 255. */
export type Rgb = readonly [number, number, number];

const BLACK: Rgb = [0, 0, 0];
const WHITE: Rgb = [255, 255, 255];
/** WCAG AA for text the size of a bar's title. */
const MIN_CONTRAST = 4.5;

/** WCAG 2 relative luminance, from 0 for black to 1 for white. */
export function luminance(rgb: Rgb): number {
	const [r, g, b] = rgb.map((channel) => {
		const c = channel / 255;
		return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
	}) as [number, number, number];
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG 2 contrast ratio of two colors, from 1 to 21. */
export function contrastRatio(a: Rgb, b: Rgb): number {
	const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
	return (light + 0.05) / (dark + 0.05);
}

/**
 * The text to write on a bar of color `bar`: the theme's text-on-accent color (`theme`) where it
 * reads well, else black or white, whichever stands out more. A theme picks its text-on-accent
 * for its accent, and on a light category color such as yellow or cyan, white cannot be read.
 */
export function barTextColor(bar: Rgb, theme: Rgb | null): 'theme' | 'black' | 'white' {
	if (theme && contrastRatio(bar, theme) >= MIN_CONTRAST) return 'theme';
	return contrastRatio(bar, BLACK) >= contrastRatio(bar, WHITE) ? 'black' : 'white';
}

/** Whether a computed CSS color shows nothing: `transparent`, or an alpha of 0. */
export function isTransparent(css: string): boolean {
	const color = css.trim().toLowerCase();
	if (color === 'transparent') return true;
	// The alpha is a fourth value after commas, or the value after a slash; a third is blue.
	const alpha = /^rgba?\((?:[^,]*,){3}\s*([\d.]+)%?\s*\)$/.exec(color)?.[1] ?? /\/\s*([\d.]+)%?\s*\)$/.exec(color)?.[1];
	return alpha !== undefined && Number(alpha) === 0;
}
