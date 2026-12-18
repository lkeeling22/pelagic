/** A colour in linear light, each channel 0..1 (may exceed 1 before tone mapping). */
export type RGB = [number, number, number];

function srgbToLinear(c: number): number {
	return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

/** Parses #rrggbb into linear light. */
export function lin(hex: string): RGB {
	const n = parseInt(hex.slice(1), 16);
	return [srgbToLinear(((n >> 16) & 255) / 255), srgbToLinear(((n >> 8) & 255) / 255), srgbToLinear((n & 255) / 255)];
}

export function mix(a: RGB, b: RGB, t: number): RGB {
	return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

export function scale(a: RGB, k: number): RGB {
	return [a[0] * k, a[1] * k, a[2] * k];
}

const LUT_SIZE = 4096;
/** Linear 0..1 → sRGB byte, sampled finely enough that banding comes only from 8-bit output. */
const TO_SRGB = new Float32Array(LUT_SIZE + 1);
for (let i = 0; i <= LUT_SIZE; i++) {
	const c = i / LUT_SIZE;
	TO_SRGB[i] = 255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
}

/** 4 × 4 ordered-dither offsets in -0.5..0.5, to break up banding in smooth water gradients. */
const DITHER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16 - 0.5);

/**
 * Tone maps linear light into 8-bit sRGB: a soft filmic shoulder so bright highlights
 * (sun, foam, caustics) roll off instead of clipping, then gamma, then dither.
 */
export function toBytes(r: Float32Array, g: Float32Array, b: Float32Array, res: number, exposure: number, out: Uint8Array): void {
	const n = res * res;
	const k = exposure / TONE_RANGE;
	for (let i = 0; i < n; i++) {
		const d = DITHER[(((i / res) | 0) & 3) * 4 + ((i % res) & 3)];
		out[i * 3] = byte(r[i] * k, d);
		out[i * 3 + 1] = byte(g[i] * k, d);
		out[i * 3 + 2] = byte(b[i] * k, d);
	}
}

/** Exposed values past this are white. */
const TONE_RANGE = 10;
/**
 * The whole curve (filmic shoulder then sRGB) as one table, indexed by the square root of
 * the exposed value so dark tones, where the eye is most sensitive, get the finest steps.
 */
const TONE = new Float32Array(LUT_SIZE + 1);
for (let i = 0; i <= LUT_SIZE; i++) {
	const v = (i / LUT_SIZE) ** 2 * TONE_RANGE;
	const c = 1 - Math.exp(-v);
	TONE[i] = 255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
}

function byte(v: number, dither: number): number {
	const i = v <= 0 ? 0 : v >= 1 ? LUT_SIZE : (Math.sqrt(v) * LUT_SIZE) | 0;
	const s = TONE[i] + dither;
	return s < 0 ? 0 : s > 255 ? 255 : s;
}

/** 4 × 4 Bayer matrix as thresholds in -0.5..0.5, for pixel-art dithering between colour steps. */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16 - 0.5);

/**
 * toBytes for the pixel-art look: the same tone curve, then each channel snapped to a few
 * steps (`step` 8-bit levels apart), with ordered dithering laid out on the scene's pixel
 * grid (blocks of B key pixels, the first block starting `ox`, `oy` pixels before the key's
 * edge), so gradients become bands with a checkered blend between them, as in hand-made
 * pixel art. Pixels marked in `keep` (sprites, already pixel art) are left as they are.
 */
export function toBytesPixelArt(r: Float32Array, g: Float32Array, b: Float32Array, res: number, exposure: number, out: Uint8Array, B: number, ox: number, oy: number, step: number, keep?: Float32Array): void {
	const k = exposure / TONE_RANGE;
	const snap = snapTable(step);
	// The scene is one colour per block (sprites aside), so each block is worked out once.
	const cols = Math.ceil((res + ox) / B);
	const cache = blockCache.length >= cols * 3 ? blockCache : (blockCache = new Uint8Array(cols * 3));
	const done = doneCache.length >= cols ? doneCache : (doneCache = new Uint8Array(cols));
	for (let py = 0; py < res; py++) {
		const by = Math.floor((py + oy) / B);
		if (py === 0 || (py + oy) % B === 0) done.fill(0);
		for (let px = 0; px < res; px++) {
			const i = py * res + px;
			const o = i * 3;
			if (keep && keep[i] >= 0.5) {
				out[o] = byte(r[i] * k, 0);
				out[o + 1] = byte(g[i] * k, 0);
				out[o + 2] = byte(b[i] * k, 0);
				continue;
			}
			const bx = Math.floor((px + ox) / B);
			const c = bx * 3;
			if (!done[bx]) {
				done[bx] = 1;
				// Dithered only near the middle between two steps: flat bands with a checkered seam.
				const d = BAYER[(by & 3) * 4 + (bx & 3)] * step * 0.4;
				cache[c] = snap[byte(r[i] * k, d) | 0];
				cache[c + 1] = snap[byte(g[i] * k, d) | 0];
				cache[c + 2] = snap[byte(b[i] * k, d) | 0];
			}
			out[o] = cache[c];
			out[o + 1] = cache[c + 1];
			out[o + 2] = cache[c + 2];
		}
	}
}

let blockCache = new Uint8Array(0);
let doneCache = new Uint8Array(0);
const snapTables = new Map<number, Uint8Array>();

/** Each 0..255 value rounded to the nearest colour step. */
function snapTable(step: number): Uint8Array {
	let t = snapTables.get(step);
	if (!t) {
		t = new Uint8Array(256);
		for (let v = 0; v < 256; v++) t[v] = Math.min(255, Math.round(v / step) * step);
		snapTables.set(step, t);
	}
	return t;
}
