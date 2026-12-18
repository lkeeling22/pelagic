import { lin } from "./color.ts";
import type { RGB } from "./color.ts";
import { smoothstep } from "./noise.ts";

/**
 * Cartoon shading: colour in a few soft bands rather than a smooth gradient, a bright
 * highlight band on the most lit part, and a dark ink outline in a deeper shade of the
 * same colour. Shared by the reef, plants and animals so the whole scene has one style.
 */

/** A colour's outline: the same hue, much darker and a little bluer, like ink under water. */
export function inkOf(c: RGB): RGB {
	return [c[0] * 0.2 + 0.004, c[1] * 0.22 + 0.008, c[2] * 0.28 + 0.02];
}

/**
 * Banded light for a surface: `light` 0 (facing away) .. 1 (facing the sun). Shadow, mid
 * and lit bands with soft steps, plus a highlight on the very top.
 */
export function bands(light: number): number {
	return 0.58 + 0.3 * smoothstep(0.3, 0.42, light) + 0.22 * smoothstep(0.78, 0.86, light);
}

/** Writes c × k into out (no allocation), returning out. */
export function shadeInto(out: RGB, c: RGB, k: number): RGB {
	out[0] = c[0] * k;
	out[1] = c[1] * k;
	out[2] = c[2] * k;
	return out;
}

/** Blends a toward b by t into out, returning out. */
export function mixInto(out: RGB, a: RGB, b: RGB, t: number): RGB {
	out[0] = a[0] + (b[0] - a[0]) * t;
	out[1] = a[1] + (b[1] - a[1]) * t;
	out[2] = a[2] + (b[2] - a[2]) * t;
	return out;
}

/**
 * Colour of a filled shape with an ink outline at signed distance d (world px, negative
 * inside), `ink` px thick, given its fill colour. Anti-aliased between ink and fill.
 */
export function inked(out: RGB, fill: RGB, d: number, ink: number, pixel: number): RGB {
	const t = smoothstep(-ink - pixel * 0.5, -ink + pixel * 0.5, d);
	if (t <= 0) return mixInto(out, fill, fill, 0);
	return mixInto(out, fill, inkOf(fill), t);
}

/** The cartoon palette: bright, saturated reef colours (linear light). */
export const TOON = {
	rock: lin("#8d9bb2"),
	rockTop: lin("#b5c2d4"),
	pore: lin("#f2793a"),
	bump: lin("#6fc66a"),
	pink: lin("#f2609f"),
	tube: lin("#9a68d8"),
	tubeInside: lin("#3b1f63"),
	shell: lin("#f7dcc2"),
	shellRib: lin("#e7a687"),
	conch: lin("#f6d3b0"),
	conchInside: lin("#f3879e"),
	star: lin("#ff8840"),
	starDots: lin("#ffd9a8"),
	pebble: lin("#a8a9b4"),
	hillFar: lin("#2c8a9a"),
	hillNear: lin("#2f9d8c"),
	hillTop: lin("#57c9a8"),
	weedFar: lin("#1f6f7c"),
} as const;
