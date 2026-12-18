import { existsSync, readFileSync } from "node:fs";

import { decodePng } from "../png-decode.ts";
import { type Action, SPECIES, type SpeciesId } from "../shoal.ts";
import type { Frame } from "./frame.ts";
import { ASSET_DIR } from "./sprites.ts";

/**
 * Loads the sea life's pixel art (see shoal.ts for where each piece comes from) and draws
 * it crisp: never blurred when enlarged, and averaged pixel by pixel when shrunk.
 */

/** One frame of art, facing left, the same size as its sheet's cells. */
type Cel = { rgb: Float32Array; solid: Uint8Array };

type Loaded = {
	w: number;
	h: number;
	/** The middle of the body, in cell pixels: drawn at the creature's position. */
	ax: number;
	ay: number;
	/** Length of the body in art pixels (the width of its first frame). */
	length: number;
	/** Height of the body in art pixels. */
	height: number;
	frames: Record<Action, Cel[]>;
	fps: Record<Action, number>;
};

const loaded = new Map<SpeciesId, Loaded | null>();

function srgbToLinear(c: number): number {
	return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

/** The solid part of a cel: [left, top, right, bottom], inclusive. */
function bounds(c: Cel, w: number, h: number): [number, number, number, number] {
	let x0 = w;
	let y0 = h;
	let x1 = -1;
	let y1 = -1;
	for (let y = 0; y < h; y++) {
		for (let x = 0; x < w; x++) {
			if (!c.solid[y * w + x]) continue;
			if (x < x0) x0 = x;
			if (x > x1) x1 = x;
			if (y < y0) y0 = y;
			if (y > y1) y1 = y;
		}
	}
	return x1 < 0 ? [0, 0, w - 1, h - 1] : [x0, y0, x1, y1];
}

/**
 * Swimming made from a single still frame: the back of the body and the tail sway up and
 * down a pixel or so in a wave running toward the tail, over 12 frames.
 */
function swish(c: Cel, w: number, h: number, amount: number): Cel[] {
	const [x0, , x1] = bounds(c, w, h);
	const start = x0 + (x1 - x0) * 0.5;
	const out: Cel[] = [];
	for (let k = 0; k < 12; k++) {
		const phase = (k / 12) * Math.PI * 2;
		const rgb = new Float32Array(w * h * 3);
		const solid = new Uint8Array(w * h);
		for (let x = 0; x < w; x++) {
			const u = x <= start ? 0 : (x - start) / Math.max(1, x1 - start);
			const dy = Math.round(Math.sin(phase - u * 2.2) * u * amount);
			for (let y = 0; y < h; y++) {
				const sy = y - dy;
				if (sy < 0 || sy >= h) continue;
				const i = sy * w + x;
				if (!c.solid[i]) continue;
				const j = y * w + x;
				solid[j] = 1;
				rgb[j * 3] = c.rgb[i * 3];
				rgb[j * 3 + 1] = c.rgb[i * 3 + 1];
				rgb[j * 3 + 2] = c.rgb[i * 3 + 2];
			}
		}
		out.push({ rgb, solid });
	}
	return out;
}

function load(id: SpeciesId): Loaded | null {
	const art = SPECIES[id].art;
	const file = ASSET_DIR ? `${ASSET_DIR}/${art.file}` : undefined;
	if (!file || !existsSync(file)) return null;
	const png = decodePng(readFileSync(file));
	const [w, h] = art.cell;
	const cel = ([col, row]: readonly [number, number]): Cel => {
		const rgb = new Float32Array(w * h * 3);
		const solid = new Uint8Array(w * h);
		for (let y = 0; y < h; y++) {
			for (let x = 0; x < w; x++) {
				const sx = col * w + (art.facesRight ? w - 1 - x : x);
				const sy = row * h + y;
				if (sx >= png.width || sy >= png.height) continue;
				const i = (sy * png.width + sx) * 4;
				if (png.rgba[i + 3] < 128) continue;
				const j = y * w + x;
				solid[j] = 1;
				rgb[j * 3] = srgbToLinear(png.rgba[i] / 255);
				rgb[j * 3 + 1] = srgbToLinear(png.rgba[i + 1] / 255);
				rgb[j * 3 + 2] = srgbToLinear(png.rgba[i + 2] / 255);
			}
		}
		return { rgb, solid };
	};
	const swim = art.swim.map(cel);
	const cycle = "cycle" in art && art.cycle ? art.cycle : 1;
	let frames: Record<Action, Cel[]>;
	let fps: Record<Action, number>;
	if (swim.length === 1) {
		frames = { swim: swish(swim[0], w, h, 1.4), rest: swish(swim[0], w, h, 0.7), feed: swish(swim[0], w, h, 1) };
		fps = { swim: 12 * cycle, rest: 6 * cycle, feed: 14 * cycle };
	} else {
		const rest = "rest" in art && art.rest ? art.rest.map(cel) : swim;
		const feed = "feed" in art && art.feed ? art.feed.map(cel) : swim;
		frames = { swim, rest, feed };
		fps = { swim: swim.length * cycle, rest: rest.length * cycle * 0.6, feed: feed.length * cycle * 1.2 };
	}
	const [x0, y0, x1, y1] = bounds(swim[0], w, h);
	return { w, h, ax: (x0 + x1 + 1) / 2, ay: (y0 + y1 + 1) / 2, length: x1 - x0 + 1, height: y1 - y0 + 1, frames, fps };
}

function art(id: SpeciesId): Loaded | null {
	let a = loaded.get(id);
	if (a === undefined) {
		a = load(id);
		loaded.set(id, a);
	}
	return a;
}

/** True when the sprite art ships with the plugin. */
export function pixelSpritesAvailable(): boolean {
	return art("clownfish") !== null;
}

/** Loads every species' art now, so the first frames after a deck connects aren't slowed by it. */
export function preloadSprites(): void {
	for (const id of Object.keys(SPECIES) as SpeciesId[]) art(id);
}

/** Length of a species' art in art pixels, or undefined if its art is missing. */
export function artLength(id: SpeciesId): number | undefined {
	return art(id)?.length;
}

/** How tall the creature is for its length, as drawn (undefined if its art is missing). */
export function artAspect(id: SpeciesId): number | undefined {
	const a = art(id);
	return a ? a.height / a.length : undefined;
}

/** Key pixels per sprite pixel for a creature `scale` world px per sprite pixel: always a whole number. */
export function blockSize(f: Frame, scale: number): number {
	return Math.max(1, Math.round(scale * f.s));
}

export type SpriteDraw = {
	species: SpeciesId;
	action: Action;
	/** Seconds into the action, so the frame follows its playback rate. */
	clock: number;
	/** Where the middle of its body is, world px. */
	x: number;
	y: number;
	/** How long to draw its body, world px. */
	length: number;
	/** True to face right (the art faces left). */
	flip: boolean;
	/** 1 drawn as is; toward 0 squeezed along its length, as when turning round. */
	squash: number;
	fogd: number;
	/** Light it gives off itself, such as a glow at night. */
	emit?: readonly number[];
};

const tmp: [number, number, number] = [0, 0, 0];

/**
 * Draws one frame; false if its art is missing. Enlarged, each art pixel covers a whole
 * number of key pixels; shrunk, each key pixel takes the average of the art under it.
 */
export function drawPixelSprite(f: Frame, d: SpriteDraw): boolean {
	const a = art(d.species);
	if (!a) return false;
	const cels = a.frames[d.action];
	const cel = cels[Math.floor(Math.max(0, d.clock) * a.fps[d.action]) % cels.length];
	// Key pixels per art pixel.
	let k = (d.length / a.length) * f.s;
	const shrink = k < 0.8;
	if (!shrink) k = k >= 1.5 ? Math.round(k) : 1;
	const kx = k * Math.max(0.12, Math.min(1, d.squash));
	// The anchor on whole key pixels, so every art pixel lands on the same number of them.
	const cx = Math.round((d.x - f.x0) * f.s);
	const cy = Math.round((d.y - f.y0) * f.s);
	const left = cx - a.ax * kx;
	const top = cy - a.ay * k;
	const px0 = Math.max(0, Math.floor(left));
	const px1 = Math.min(f.res - 1, Math.ceil(left + a.w * kx));
	const py0 = Math.max(0, Math.floor(top));
	const py1 = Math.min(f.res - 1, Math.ceil(top + a.h * k));
	if (px0 > px1 || py0 > py1) return true;
	const w = a.w;
	const sample = (sx: number, sy: number): number => {
		if (sx < 0 || sy < 0 || sx >= w || sy >= a.h) return -1;
		if (d.flip) sx = w - 1 - sx;
		const j = sy * w + sx;
		return cel.solid[j] ? j : -1;
	};
	for (let py = py0; py <= py1; py++) {
		for (let px = px0; px <= px1; px++) {
			if (!shrink) {
				const j = sample(Math.floor((px + 0.5 - left) / kx), Math.floor((py + 0.5 - top) / k));
				if (j < 0) continue;
				tmp[0] = cel.rgb[j * 3];
				tmp[1] = cel.rgb[j * 3 + 1];
				tmp[2] = cel.rgb[j * 3 + 2];
				f.put(px, py, tmp, 1, d.fogd, d.emit);
				continue;
			}
			// Shrunk: four samples across the key pixel.
			let n = 0;
			let r = 0;
			let g = 0;
			let b = 0;
			for (let q = 0; q < 4; q++) {
				const j = sample(Math.floor((px + 0.25 + (q & 1) * 0.5 - left) / kx), Math.floor((py + 0.25 + (q >> 1) * 0.5 - top) / k));
				if (j < 0) continue;
				n++;
				r += cel.rgb[j * 3];
				g += cel.rgb[j * 3 + 1];
				b += cel.rgb[j * 3 + 2];
			}
			if (n < 2) continue;
			tmp[0] = r / n;
			tmp[1] = g / n;
			tmp[2] = b / n;
			f.put(px, py, tmp, 1, d.fogd, d.emit);
		}
	}
	return true;
}

// ---------------------------------------------------------------- Pixelating drawn shapes

type Saved = { r: Float32Array; g: Float32Array; b: Float32Array; cover: Float32Array };
const saved = new WeakMap<Frame, Saved>();

/** Remembers the key as it is, before drawing things that pixelate() should turn into pixel art. */
export function pixelBegin(f: Frame): void {
	let s = saved.get(f);
	if (!s) {
		const n = f.res * f.res;
		s = { r: new Float32Array(n), g: new Float32Array(n), b: new Float32Array(n), cover: new Float32Array(n) };
		saved.set(f, s);
	}
	s.cover.fill(0);
	f.coverage = s.cover;
	s.r.set(f.r);
	s.g.set(f.g);
	s.b.set(f.b);
}

/**
 * Turns what was drawn since pixelBegin into chunky pixel art, B × B key pixels a block,
 * on a grid fixed to the world so it lines up across keys. Each block takes the colour
 * of its centre pixel (a nearest-neighbour shrink), flat with a hard edge, if the drawing
 * covers at least half of that pixel; otherwise it goes back to how it was. Drawn for this, outlines
 * and thin parts are at least a block wide (see setMinStroke in toon-critters.ts), so they
 * all survive. Smooth shapes come out looking like the pixel-art fish beside them.
 */
export function pixelate(f: Frame, B: number): void {
	const s = saved.get(f);
	f.coverage = undefined;
	if (!s || B <= 1) return;
	const cover = s.cover;
	const res = f.res;
	const ox = Math.round(f.x0 * f.s) % B;
	const oy = Math.round(f.y0 * f.s) % B;
	for (let by = -oy; by < res; by += B) {
		for (let bx = -ox; bx < res; bx += B) {
			const y1 = Math.min(res, by + B);
			const x1 = Math.min(res, bx + B);
			let any = false;
			for (let y = Math.max(0, by); y < y1 && !any; y++) for (let x = Math.max(0, bx); x < x1; x++) if (cover[y * res + x] > 0) any = true;
			if (!any) continue;
			const pick = Math.min(res - 1, Math.max(0, by + (B >> 1))) * res + Math.min(res - 1, Math.max(0, bx + (B >> 1)));
			const keep = cover[pick] >= 0.5;
			const r = f.r[pick];
			const g = f.g[pick];
			const b = f.b[pick];
			for (let y = Math.max(0, by); y < y1; y++) {
				for (let x = Math.max(0, bx); x < x1; x++) {
					const i = y * res + x;
					if (keep) {
						f.r[i] = r;
						f.g[i] = g;
						f.b[i] = b;
					} else {
						f.r[i] = s.r[i];
						f.g[i] = s.g[i];
						f.b[i] = s.b[i];
					}
				}
			}
		}
	}
}

// ---------------------------------------------------------------- The whole scene as pixel art

/** Key pixels per scene pixel, and where the world-fixed block grid starts on this key. */
export function sceneGrid(f: { x0: number; y0: number; s: number }, B: number): [number, number] {
	return [Math.round(f.x0 * f.s) % B, Math.round(f.y0 * f.s) % B];
}

/**
 * Averages the key into blocks of B × B pixels on the world-fixed grid, in linear light,
 * so everything drawn so far (sky, water, light, scenery, critters) becomes chunky pixels.
 */
export function pixelScene(f: Frame, B: number): void {
	if (B <= 1) return;
	const res = f.res;
	const [ox, oy] = sceneGrid(f, B);
	for (let by = -oy; by < res; by += B) {
		const y0 = Math.max(0, by);
		const y1 = Math.min(res, by + B);
		for (let bx = -ox; bx < res; bx += B) {
			const x0 = Math.max(0, bx);
			const x1 = Math.min(res, bx + B);
			let r = 0;
			let g = 0;
			let b = 0;
			for (let y = y0; y < y1; y++) {
				for (let x = x0; x < x1; x++) {
					const i = y * res + x;
					r += f.r[i];
					g += f.g[i];
					b += f.b[i];
				}
			}
			const n = (y1 - y0) * (x1 - x0);
			r /= n;
			g /= n;
			b /= n;
			for (let y = y0; y < y1; y++) {
				for (let x = x0; x < x1; x++) {
					const i = y * res + x;
					f.r[i] = r;
					f.g[i] = g;
					f.b[i] = b;
				}
			}
		}
	}
}
