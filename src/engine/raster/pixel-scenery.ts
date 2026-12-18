import { existsSync, readFileSync } from "node:fs";

import type { OceanWorld } from "../ocean-world.ts";
import { decodePng } from "../png-decode.ts";
import { mulberry32 } from "../random.ts";
import { lin } from "./color.ts";
import type { Frame } from "./frame.ts";
import type { Layer } from "./layer.ts";
import { ASSET_DIR } from "./sprites.ts";

/**
 * Pixel-art scenery from free packs, mixed with the generated reef:
 * - far off, the rock arches, seaweed and towers of "Underwater Fantasy" by ansimuz
 *   (CC-BY 4.0), shrunk to half size and faded into the haze;
 * - on the sand, corals, sponges, sea fans, shells and weedy rocks from "2D 16px
 *   Underwater Tileset" by Segart, one sprite pixel to one scene pixel;
 * - tall leafy plants and kelp from the same tileset, swaying a pixel or two at a time;
 * - and, far back, schools of fish in silhouette drifting by.
 */

/** World px per pixel of the art: one scene pixel at the default pixel size. */
const ART_PX = 2;

type Image = { w: number; h: number; r: Float32Array; g: Float32Array; b: Float32Array; a: Float32Array };

const images = new Map<string, Image | null>();

function srgbToLinear(c: number): number {
	return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

/**
 * Loads an image from the assets folder as linear light, optionally halved (each 2 × 2
 * block averaged, weighted by coverage) and with its most common colour made clear
 * (for art painted on a flat backdrop).
 */
function image(path: string, half = false, keyOutBackdrop = false): Image | null {
	const id = `${path}|${half}|${keyOutBackdrop}`;
	let img = images.get(id);
	if (img !== undefined) return img;
	img = null;
	const file = ASSET_DIR ? `${ASSET_DIR}/${path}` : undefined;
	if (file && existsSync(file)) {
		const png = decodePng(readFileSync(file));
		let backdrop = -1;
		if (keyOutBackdrop) {
			const count = new Map<number, number>();
			for (let i = 0; i < png.width * png.height; i++) {
				const k = (png.rgba[i * 4] << 16) | (png.rgba[i * 4 + 1] << 8) | png.rgba[i * 4 + 2];
				count.set(k, (count.get(k) ?? 0) + 1);
			}
			backdrop = [...count].sort((a, b) => b[1] - a[1])[0][0];
		}
		const k = half ? 2 : 1;
		const w = Math.floor(png.width / k);
		const h = Math.floor(png.height / k);
		img = { w, h, r: new Float32Array(w * h), g: new Float32Array(w * h), b: new Float32Array(w * h), a: new Float32Array(w * h) };
		for (let y = 0; y < h; y++) {
			for (let x = 0; x < w; x++) {
				let r = 0;
				let g = 0;
				let b = 0;
				let a = 0;
				for (let dy = 0; dy < k; dy++) {
					for (let dx = 0; dx < k; dx++) {
						const i = ((y * k + dy) * png.width + x * k + dx) * 4;
						const key = (png.rgba[i] << 16) | (png.rgba[i + 1] << 8) | png.rgba[i + 2];
						const alpha = key === backdrop ? 0 : png.rgba[i + 3] / 255;
						r += srgbToLinear(png.rgba[i] / 255) * alpha;
						g += srgbToLinear(png.rgba[i + 1] / 255) * alpha;
						b += srgbToLinear(png.rgba[i + 2] / 255) * alpha;
						a += alpha;
					}
				}
				const j = y * w + x;
				if (a > 0) {
					img.r[j] = r / a;
					img.g[j] = g / a;
					img.b[j] = b / a;
				}
				img.a[j] = a / (k * k);
			}
		}
	}
	images.set(id, img);
	return img;
}

/** A piece of a sheet, in its pixels. */
type Rect = readonly [x: number, y: number, w: number, h: number];

/** The pieces of Segart's tileset used here (it is laid out on a 16-pixel grid). */
const TILES = {
	spongeOrange: [48, 0, 16, 16],
	spongePurple: [64, 0, 16, 16],
	coralOrange: [96, 0, 16, 16],
	coralGreen: [112, 0, 16, 16],
	fanPurple: [128, 0, 16, 16],
	fanOrange: [144, 0, 16, 16],
	bone: [160, 0, 16, 16],
	coralBlue: [176, 0, 16, 16],
	coralPeach: [192, 0, 16, 16],
	leafyPurple: [48, 16, 16, 32],
	leafyGreen: [64, 16, 16, 32],
	kelpThin: [80, 16, 16, 32],
	leafyGreen2: [96, 16, 16, 32],
	leafyBlue: [112, 16, 16, 32],
	skeleton: [128, 16, 32, 16],
	rockOrange: [160, 16, 32, 16],
	shell: [192, 16, 16, 16],
	rockGreen: [128, 32, 32, 16],
	rockBlue: [160, 32, 32, 16],
} as const satisfies Record<string, Rect>;
type Tile = keyof typeof TILES;

/** Small things for the sand, by how often they turn up. */
const SAND_PROPS: [Tile, number][] = [
	["coralOrange", 3],
	["coralGreen", 3],
	["coralBlue", 2],
	["coralPeach", 2],
	["spongeOrange", 2],
	["spongePurple", 2],
	["fanPurple", 2],
	["fanOrange", 2],
	["rockOrange", 2],
	["rockGreen", 2],
	["rockBlue", 1.5],
	["shell", 1],
	["bone", 0.4],
	["skeleton", 0.4],
];
const TALL_PLANTS: Tile[] = ["leafyGreen", "leafyPurple", "kelpThin", "leafyGreen2", "leafyBlue", "kelpThin"];

type Placed = { tile: Tile; x: number; y: number; flip: boolean; depth: number; phase: number };
type Layout = { version: number; props: Placed[]; plants: Placed[] };
const layouts = new WeakMap<OceanWorld, Layout>();

/** Where the art goes on the sand: seeded, so it is the same every time for a deck. */
function layout(world: OceanWorld): Layout {
	const cached = layouts.get(world);
	if (cached && cached.version === world.decorVersion) return cached;
	const r = mulberry32(world.seed * 31 + 5);
	const total = SAND_PROPS.reduce((s, [, w]) => s + w, 0);
	const pick = (): Tile => {
		let k = r() * total;
		for (const [tile, w] of SAND_PROPS) if ((k -= w) < 0) return tile;
		return SAND_PROPS[0][0];
	};
	const props: Placed[] = [];
	const plants: Placed[] = [];
	const s = world.settings;
	const groups = Math.max(1, Math.round(world.width / 360));
	const per = s.coral ? (s.coralAmount === "few" ? 4 : s.coralAmount === "some" ? 7 : 10) : 0;
	for (let g = 0; g < groups; g++) {
		const gx = (g * world.width) / groups;
		const gw = world.width / groups;
		for (let i = 0; i < per; i++) {
			// Mostly toward the sides, leaving open sand in the middle as in the reference.
			const side = r() < 0.5 ? r() * 0.38 : 0.62 + r() * 0.38;
			const x = gx + side * gw;
			const depth = r();
			props.push({ tile: pick(), x, y: 0, flip: r() < 0.5, depth, phase: r() * 6 });
		}
		const tall = s.plants ? Math.max(0, Math.round(s.plantCount * 0.75)) : 0;
		for (let i = 0; i < tall; i++) {
			const side = i % 2 === 0 ? r() * 0.3 : 0.7 + r() * 0.3;
			plants.push({ tile: TALL_PLANTS[Math.floor(r() * TALL_PLANTS.length)], x: gx + side * gw, y: 0, flip: r() < 0.5, depth: r() * 0.6, phase: r() * 6 });
		}
	}
	props.sort((a, b) => a.depth - b.depth);
	const out = { version: world.decorVersion, props, plants };
	layouts.set(world, out);
	return out;
}

/** How far down the sand a thing at `depth` (0 back .. 1 front) stands, world px below the sand's edge. */
function standY(world: OceanWorld, x: number, depth: number): number {
	const edge = world.seabedY(Math.max(0, Math.min(world.width, x)));
	return edge + 3 + depth * Math.max(4, (world.height - edge) * 0.55);
}

// ---------------------------------------------------------------- Static: into the scenery layer

/**
 * Paints `img` (or a piece of it) into the layer with its top-left at world (wx, wy), one
 * art pixel per `px` world px, repeating every `period` world px across if given.
 */
function blit(layer: Layer, img: Image, rect: Rect, wx: number, wy: number, px: number, flip: boolean, fogd: number, caus: number, shade = 1, period = 0): void {
	const [rx, ry, rw, rh] = rect;
	const size = layer.res / layer.s;
	const reps = period > 0 ? [Math.floor((layer.x0 - wx) / period) * period, Math.floor((layer.x0 - wx) / period + 1) * period] : [0];
	const c: [number, number, number] = [0, 0, 0];
	for (const off of reps) {
		const left = wx + off;
		layer.each(Math.max(left, layer.x0), Math.max(wy, layer.y0), Math.min(left + rw * px, layer.x0 + size), Math.min(wy + rh * px, layer.y0 + size), (i, x, y) => {
			let ix = Math.floor((x - left) / px);
			const iy = Math.floor((y - wy) / px);
			if (ix < 0 || iy < 0 || ix >= rw || iy >= rh) return;
			if (flip) ix = rw - 1 - ix;
			const j = (ry + iy) * img.w + rx + ix;
			const a = img.a[j];
			if (a < 0.5) return;
			c[0] = img.r[j] * shade;
			c[1] = img.g[j] * shade;
			c[2] = img.b[j] * shade;
			layer.put(i, c, 1, caus, fogd);
		});
	}
}

/** The far backdrop: towers, arches and seaweed fading into the haze behind the reef. */
export function drawPixelBackdrop(layer: Layer, world: OceanWorld): boolean {
	const far = image("ansimuz/far.png", true, true);
	const arches = image("ansimuz/arches.png", true);
	const tower = image("ansimuz/tower.png", true);
	if (!far || !arches || !tower) return false;
	const sandTop = Math.min(...[0.1, 0.5, 0.9].map((k) => world.seabedY(world.width * k)));
	// Each layer's ground sits a little below the back of the sand, which covers it.
	blit(layer, far, [0, 0, far.w, far.h], 0, sandTop + 24 - far.h * ART_PX * 0.62, ART_PX, false, 0.85, 0, 0.9, far.w * ART_PX);
	blit(layer, arches, [0, 0, arches.w, arches.h], -60, sandTop + 30 - arches.h * ART_PX * 0.72, ART_PX, false, 0.6, 0.1, 0.75, arches.w * ART_PX);
	// A tall rock tower now and then, nearer, on alternate sides.
	const groups = Math.max(1, Math.round(world.width / 360));
	for (let g = 0; g < groups; g++) {
		const flip = g % 2 === 1;
		const x = (g * world.width) / groups + (flip ? 0.62 : -0.1) * (world.width / groups);
		blit(layer, tower, [0, 0, tower.w, tower.h], x, sandTop + 40 - tower.h * ART_PX, ART_PX, flip, 0.4, 0.15, 0.7);
	}
	return true;
}

/** Corals, sponges, sea fans, shells and weedy rocks dotted over the sand. */
export function drawPixelProps(layer: Layer, world: OceanWorld): void {
	const sheet = image("segart/tileset.png");
	if (!sheet) return;
	for (const p of layout(world).props) {
		const [, , w, h] = TILES[p.tile];
		const foot = standY(world, p.x, p.depth);
		blit(layer, sheet, TILES[p.tile], p.x - (w * ART_PX) / 2, foot - h * ART_PX, ART_PX, p.flip, 0.06 * (1 - p.depth), 0.6);
	}
}

// ---------------------------------------------------------------- Moving: drawn every frame

const col: [number, number, number] = [0, 0, 0];

/**
 * The tall plants: each row of art pixels shifted sideways by whole scene pixels, more
 * toward the top, as the water rocks them. Drawn on the scene's pixel grid so they stay crisp.
 */
export function drawPixelPlants(f: Frame, world: OceanWorld, B: number): void {
	const sheet = image("segart/tileset.png");
	if (!sheet) return;
	const px = B / f.s;
	const t = world.time;
	for (const p of layout(world).plants) {
		const [rx, ry, rw, rh] = TILES[p.tile];
		const foot = standY(world, p.x, p.depth);
		const left = Math.round((p.x - (rw * px) / 2) / px) * px;
		const top = Math.round((foot - rh * px) / px) * px;
		if (!f.overlaps(left - 4 * px, top, left + (rw + 4) * px, top + rh * px)) continue;
		const push = world.water.flowAt(p.x, top + (rh * px) / 2) * 0.04;
		for (let iy = 0; iy < rh; iy++) {
			const up = 1 - iy / rh;
			const shift = Math.round((Math.sin(t * 1.1 + p.phase + up * 1.5) * 1.6 + push) * up * up);
			const wy = top + iy * px;
			for (let ix = 0; ix < rw; ix++) {
				const sx = p.flip ? rw - 1 - ix : ix;
				const j = (ry + iy) * sheet.w + rx + sx;
				if (sheet.a[j] < 0.5) continue;
				col[0] = sheet.r[j];
				col[1] = sheet.g[j];
				col[2] = sheet.b[j];
				const wx = left + (ix + shift) * px;
				f.each(wx + 0.01, wy + 0.01, wx + px - 0.01, wy + px - 0.01, (qx, qy) => f.put(qx, qy, col, 1, 0.05));
			}
		}
	}
}

/** Schools of fish in silhouette, far back in the haze, drifting slowly across. */
export function drawFarSchools(f: Frame, world: OceanWorld, B: number): void {
	const sheet = image("segart/fish-silhouettes.png");
	if (!sheet) return;
	const px = B / f.s;
	const sandTop = world.seabedY(world.width / 2);
	const surface = world.water.meanY;
	const span = sheet.w * px;
	// The sheet is a scatter of little fish facing right: it scrolls right, slowly, and repeats.
	const drift = (world.time * 4) % span;
	const top = surface + (sandTop - surface) * 0.2;
	const height = Math.min(sheet.h * px * 0.5, (sandTop - surface) * 0.55);
	const rows = Math.floor(height / px);
	const fog = 0.88;
	for (let iy = 0; iy < rows; iy++) {
		const wy = top + iy * px;
		if (!f.overlaps(f.x0, wy, f.x0 + 72, wy + px)) continue;
		for (let wxs = Math.floor((f.x0 - drift) / px) * px; wxs < f.x0 + 72; wxs += px) {
			const ix = Math.floor((((wxs - drift) % span) + span) % span / px);
			const j = iy * sheet.w + ix;
			if (sheet.a[j] < 0.5) continue;
			col[0] = sheet.r[j];
			col[1] = sheet.g[j];
			col[2] = sheet.b[j];
			const wx = wxs;
			f.each(wx + 0.01, wy + 0.01, wx + px - 0.01, wy + px - 0.01, (qx, qy) => f.put(qx, qy, col, 0.55, fog));
		}
	}
}

// ---------------------------------------------------------------- Foreground rocks

type Boulder = { x: number; r: number; h: number; moss: number };
const boulders = new WeakMap<OceanWorld, { version: number; list: Boulder[] }>();

/** Rounded rocks along the bottom edge, piled higher toward the sides to frame the scene. */
function boulderList(world: OceanWorld): Boulder[] {
	const cached = boulders.get(world);
	if (cached && cached.version === world.decorVersion) return cached.list;
	const r = mulberry32(world.seed * 17 + 3);
	const list: Boulder[] = [];
	for (let x = -10; x < world.width + 20; ) {
		const u = x / world.width;
		// Bigger toward the sides, small pebbles in the middle.
		const edge = Math.max(0, 1 - Math.min(u, 1 - u) * 4);
		const rad = 7 + r() * 6 + edge * (8 + r() * 10);
		list.push({ x, r: rad, h: 0.55 + r() * 0.3 + edge * 0.25, moss: r() });
		x += rad * (1.1 + r() * 0.6);
	}
	boulders.set(world, { version: world.decorVersion, list });
	return list;
}

const ROCK = { H: lin("#4f9f95"), L: lin("#2f6f72"), B: lin("#22535c"), D: lin("#173c48"), E: lin("#0f2733"), o: lin("#0a1a24"), m: lin("#5a9a3c") };

/** Draws the rocks into the scenery layer (one layer pixel per scene pixel). */
export function drawForegroundRocks(layer: Layer, world: OceanWorld): void {
	if (!world.settings.coral) return;
	const list = boulderList(world);
	const size = layer.res / layer.s;
	const bottom = world.height;
	if (layer.y0 + size < bottom - 50) return;
	layer.each(layer.x0, Math.max(layer.y0, bottom - 50), layer.x0 + size, layer.y0 + size, (i, wx, wy) => {
		// The nearest rock in front at this point: later ones overlap earlier ones.
		let hit: Boulder | undefined;
		let nx = 0;
		let ny = 0;
		let rim = false;
		for (const b of list) {
			if (Math.abs(wx - b.x) > b.r + 1) continue;
			const cy = bottom + b.r * (1 - b.h * 2) + b.r * 0.6;
			const dx = (wx - b.x) / b.r;
			const dy = (wy - cy) / (b.r * 0.85);
			const d = dx * dx + dy * dy;
			if (d > 1.08) continue;
			hit = b;
			nx = dx;
			ny = dy;
			rim = d > 0.86;
		}
		if (!hit) return;
		let c = ROCK.B;
		if (rim) c = ROCK.o;
		else if (ny < -0.55 && hit.moss > 0.55 && Math.abs(nx) < 0.5) c = ROCK.m;
		else if (ny < -0.6 && nx < 0.2) c = ROCK.H;
		else if (ny < -0.2) c = ROCK.L;
		else if (ny < 0.35 && nx > 0.4) c = ROCK.D;
		else if (ny > 0.3) c = ROCK.E;
		layer.put(i, c, 1, ny < -0.3 ? 0.5 : 0.1, 0);
	});
}
