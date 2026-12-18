import { drawForegroundRocks, drawPixelBackdrop, drawPixelProps } from "./pixel-scenery.ts";
import type { OceanWorld } from "../ocean-world.ts";
import { ASPECT } from "../reef.ts";
import type { ReefPiece } from "../reef.ts";
import { mix, scale } from "./color.ts";
import type { RGB } from "./color.ts";
import { diffuse } from "./layer.ts";
import type { Layer } from "./layer.ts";
import { fbm, hash3, noise, smoothstep } from "./noise.ts";
import type { LinLook } from "./palette.ts";
import { bands, inked, inkOf, mixInto, TOON } from "./toon.ts";

/**
 * The still part of the cartoon reef, drawn once per key: soft blue-green hills fading
 * into the distance, a sunny rippled sand floor, and chunky outlined rocks, corals, shells
 * and starfish framing the sides. Colours are lit by the sun but not yet by the water; the
 * renderer adds depth, haze and the moving caustics every frame.
 */
export function drawToonScenery(layer: Layer, world: OceanWorld, look: LinLook): void {
	// The pixel-art backdrop when its art is there, otherwise the drawn hills.
	if (!drawPixelBackdrop(layer, world)) hills(layer, world);
	sand(layer, world, look);
	for (const p of world.reef) piece(layer, p, world.zoom);
	drawPixelProps(layer, world);
	drawForegroundRocks(layer, world);
}

// ---------------------------------------------------------------- Distant hills

/**
 * Two rows of rounded hills and flat-topped ledges far off in the haze, each with a
 * brighter rim where the light catches its top, and a few seaweed silhouettes growing on
 * the nearer row.
 */
function hills(layer: Layer, world: OceanWorld): void {
	const { x0, y0 } = layer;
	const size = layer.res / layer.s;
	const H = world.height;
	const z = world.zoom / 2.25;
	const c: RGB = [0, 0, 0];
	const rows = [
		{ color: TOON.hillFar, fogd: 0.62, lift: 0.36, freq: 0.009, seed: 3.1 },
		{ color: TOON.hillNear, fogd: 0.42, lift: 0.22, freq: 0.014, seed: 8.7 },
	];
	layer.each(x0, y0, x0 + size, y0 + size, (i, wx, wy) => {
		const floor = world.seabedY(wx);
		if (wy > floor + 2) return;
		for (const row of rows) {
			const n = fbm((wx / z) * row.freq + row.seed, row.seed, 3);
			// Mesas: the noise is squashed into flat tops with rounded shoulders.
			const mesa = smoothstep(0.32, 0.62, n);
			const top = floor - H * row.lift * (0.35 + 0.65 * mesa) - noise((wx / z) * 0.08, row.seed) * 3 * z;
			if (wy < top - 1) continue;
			const rim = smoothstep(4 * z, 0, wy - top);
			mixInto(c, row.color, TOON.hillTop, rim * 0.55);
			const shade = 0.9 + 0.12 * fbm((wx / z) * 0.05, (wy / z) * 0.05, 2);
			layer.put(i, scale(c, shade), layer.cover(top - wy), 0.25, row.fogd);
		}
		// Seaweed silhouettes swaying on the nearer hills (still: they are far away).
		const cell = 26 * z;
		const k = Math.floor(wx / cell);
		if (hash3(k, 4, 1) > 0.55) {
			const cx = (k + 0.5) * cell + (hash3(k, 5, 1) - 0.5) * cell * 0.6;
			const n = fbm((cx / z) * 0.014 + 8.7, 8.7, 3);
			const base = floor - H * 0.22 * (0.35 + 0.65 * smoothstep(0.32, 0.62, n)) + 2 * z;
			const tall = (14 + hash3(k, 6, 1) * 18) * z;
			const t = (base - wy) / tall;
			if (t > 0 && t < 1) {
				const sway = Math.sin(t * 3.2 + k) * 3 * z * t;
				const half = 1.5 * z * (1 - t * 0.7);
				const d = Math.abs(wx - cx - sway) - half;
				if (d < 1) layer.put(i, TOON.weedFar, layer.cover(d), 0.1, 0.5);
			}
		}
	});
}

// ---------------------------------------------------------------- Sand

/**
 * A sunny sand floor seen at a low angle: lighter toward the viewer, combed into soft
 * ripples with bright crests, with a few darker grains.
 */
function sand(layer: Layer, world: OceanWorld, look: LinLook): void {
	const { x0, y0 } = layer;
	const size = layer.res / layer.s;
	const z = world.zoom / 2.25;
	const c: RGB = [0, 0, 0];
	const crest = scale(look.sandA, 1.22);
	layer.each(x0, y0, x0 + size, y0 + size, (i, wx, wy) => {
		const top = world.seabedY(wx);
		const depth = wy - top;
		if (depth < -1) return;
		const band = Math.max(4, world.height - top);
		const near = Math.max(0, Math.min(1, depth / band));
		// Ripples crowd together toward the far edge, as a floor seen in perspective.
		const v = (depth / z) * (1.35 - 0.6 * near) * 0.32;
		const wobble = fbm((wx / z) * 0.015, v * 0.2, 2) * 5 + Math.sin((wx / z) * 0.02) * 1.5;
		const ripple = Math.sin(v + wobble);
		mixInto(c, look.sandB, look.sandA, 0.35 + 0.65 * near);
		const lit = smoothstep(0.55, 0.85, ripple);
		const dark = smoothstep(-0.4, -0.9, ripple) * 0.14;
		mixInto(c, c, crest, lit * 0.6);
		let k = 1 - dark;
		// A soft shadow along the far edge, where the sand meets the water behind.
		k *= 0.78 + 0.22 * smoothstep(0, 9 * z, depth);
		if (hash3(Math.floor(wx * 1.1), Math.floor(wy * 1.1), 7) > 0.985) k *= 0.82;
		layer.put(i, scale(c, k), layer.cover(-depth), 1, (1 - near) * 0.22);
	});
}

// ---------------------------------------------------------------- Reef pieces

const tmp: RGB = [0, 0, 0];
const out: RGB = [0, 0, 0];

function piece(layer: Layer, p: ReefPiece, zoom: number): void {
	const w = p.w;
	const h = w * ASPECT[p.kind];
	if (!overlaps(layer, p.x - w, p.base - h * 1.3, p.x + w, p.base + h * 0.3)) return;
	const fogd = 0.04 + (1 - p.depth) * 0.22;
	const ink = Math.max(0.8, 1.15 * Math.sqrt(zoom / 2.25)) * (p.kind === "pebble" ? 0.7 : 1);
	const pixel = 1 / layer.s;
	// A soft contact shadow on the sand.
	layer.each(p.x - w * 0.7, p.base - h * 0.15, p.x + w * 0.7, p.base + h * 0.18, (i, wx, wy) => {
		const d = Math.hypot((wx - p.x - w * 0.06) / (w * 0.6), (wy - p.base - h * 0.02) / Math.max(2, h * 0.14));
		if (d < 1) layer.shade(i, 0.32 * (1 - d * d));
	});
	const draw = DRAW[p.kind];
	layer.each(p.x - w * 0.62, p.base - h * 1.15, p.x + w * 0.62, p.base + 1, (i, wx, wy) => {
		const u = ((wx - p.x) / (w * 0.5)) * (p.flip ? -1 : 1);
		const v = (p.base - wy) / h;
		const hit = draw(u, v, w, h, p.seed);
		if (!hit) return;
		const [fill, d, light, caus] = hit;
		const k = bands(light);
		inked(out, scale(fill, k), d, ink, pixel);
		layer.put(i, out, layer.cover(d), caus, fogd);
	});
}

/** Signed distance from (wx, wy) to a reef piece outline, world px (negative inside); Infinity well outside. */
export function pieceDistance(p: ReefPiece, wx: number, wy: number): number {
	const h = p.w * ASPECT[p.kind];
	const u = ((wx - p.x) / (p.w * 0.5)) * (p.flip ? -1 : 1);
	const v = (p.base - wy) / h;
	if (Math.abs(u) > 1.3 || v < -0.2 || v > 1.3) return Infinity;
	const hit = DRAW[p.kind](u, v, p.w, h, p.seed);
	return hit ? hit[1] : Infinity;
}

function overlaps(layer: Layer, x0: number, y0: number, x1: number, y1: number): boolean {
	const size = layer.res / layer.s;
	return x1 >= layer.x0 && x0 <= layer.x0 + size && y1 >= layer.y0 && y0 <= layer.y0 + size;
}

/**
 * Each piece in its own frame: u across (-1..1, left to right), v up from the sand (0..1 of
 * its height). Returns fill colour, signed distance to the outline (world px, negative
 * inside), how lit the surface is (0..1) and how much caustic light it catches, or
 * undefined outside the piece.
 */
type Hit = [RGB, number, number, number] | undefined;
type Draw = (u: number, v: number, w: number, h: number, seed: number) => Hit;

/** A rounded mound shape (ellipse cut flat at the sand), returning distance and its surface normal. */
function mound(u: number, v: number, w: number, h: number, cy: number, ry: number, wobble: number, seed: number): { d: number; nx: number; ny: number; len: number } {
	const dx = u;
	const dy = (v - cy) / ry;
	const angle = Math.atan2(dy, dx);
	const bump = 1 + wobble * (noise(Math.cos(angle) * 1.6 + seed, Math.sin(angle) * 1.6) - 0.5);
	const len = Math.hypot(dx, dy) / bump;
	const scaleR = Math.min(w * 0.5, h * ry);
	const d = Math.max((len - 1) * scaleR, -v * h);
	return { d, nx: dx / Math.max(len, 1e-3) / bump, ny: -dy / Math.max(len, 1e-3) / bump, len };
}

function litFrom(nx: number, ny: number, len: number): number {
	const k = Math.min(1, len);
	// Screen-space light: x right, y down.
	return diffuse(nx * k * 0.95, -ny * k * 0.95);
}

const rock: Draw = (u, v, w, h, seed) => {
	const m = mound(u, v, w, h, 0.42, 0.58, 0.22, (seed % 97) * 0.37);
	if (m.d > 1.5) return undefined;
	const light = litFrom(m.nx, m.ny, m.len);
	mixInto(tmp, TOON.rock, TOON.rockTop, smoothstep(0.65, 0.95, v + m.nx * 0.1) * 0.6);
	// A few darker pits.
	const fill: RGB = dots(u * 3.2, v * 2.2 * (h / (w * 0.5)), seed, 0.45, 0.24) && m.len < 0.82 ? scale(tmp, 0.8) : [tmp[0], tmp[1], tmp[2]];
	return [fill, m.d, light, Math.max(0, m.ny) * 0.9 + 0.1];
};

const pore: Draw = (u, v, w, h, seed) => {
	const m = mound(u, v, w, h, 0.05, 0.95, 0.12, (seed % 89) * 0.41);
	if (m.d > 1.5) return undefined;
	const light = litFrom(m.nx, m.ny, m.len);
	let fill: RGB = TOON.pore;
	// Round pores across the dome, with a darker hollow and a bright lower lip.
	const cs = 0.19;
	const gx = u / cs;
	const gy = v / (cs * (w / h) * 0.5);
	const ix = Math.floor(gx);
	const iy = Math.floor(gy);
	const cx = ix + 0.5 + (hash3(ix, iy, seed % 31) - 0.5) * 0.35;
	const cy = iy + 0.5 + (hash3(ix, iy, (seed % 31) + 1) - 0.5) * 0.35;
	const r = 0.26 + 0.1 * hash3(ix, iy, (seed % 31) + 2);
	const dd = Math.hypot(gx - cx, gy - cy);
	if (dd < r && m.len < 0.9) fill = dd < r * 0.7 ? scale(inkOf(TOON.pore), 2.2) : scale(TOON.pore, 0.72);
	else if (dd < r * 1.25 && gy < cy && m.len < 0.9) fill = scale(TOON.pore, 1.18);
	return [fill, m.d, light, Math.max(0, m.ny)];
};

const bump: Draw = (u, v, w, h, seed) => {
	// A cluster of round lumps, each shaded on its own.
	let best: Hit;
	let bestD = Infinity;
	const lumps = 6;
	for (let k = 0; k < lumps; k++) {
		const a = (k / lumps) * Math.PI + 0.2;
		const lx = Math.cos(a) * 0.55 + (hash3(seed % 41, k, 1) - 0.5) * 0.25;
		const ly = 0.32 + Math.sin(a) * 0.38 + (k === 0 || k === lumps - 1 ? -0.1 : 0);
		const lr = 0.36 + 0.12 * hash3(seed % 41, k, 2);
		const dx = u - lx;
		const dy = ((v - ly) * h) / (w * 0.5);
		const len = Math.hypot(dx, dy) / lr;
		const d = (len - 1) * lr * w * 0.5;
		if (d < bestD) {
			bestD = d;
			const nx = dx / lr;
			const ny = -dy / lr;
			let fill: RGB = TOON.bump;
			if (len < 0.85 && dots(u * 7, v * 7 * (h / (w * 0.5)), seed + k, 0.6, 0.2)) fill = scale(TOON.bump, 0.72);
			best = [fill, Math.max(d, -v * h), litFrom(nx, ny, len), Math.max(0, ny)];
		}
	}
	return bestD > 1.5 ? undefined : best;
};

const pink: Draw = (u, v, w, h, seed) => {
	// Lettuce coral: ruffled rosettes with ridges curling round their middles.
	const m = mound(u, v, w, h, 0.2, 0.8, 0.45, (seed % 83) * 0.29);
	if (m.d > 1.5) return undefined;
	const light = litFrom(m.nx, m.ny, m.len);
	const ridge = Math.abs(Math.sin(m.len * 9 + noise(u * 3 + seed, v * 3) * 2));
	const fill: RGB = ridge < 0.22 && m.len < 0.92 ? scale(TOON.pink, 0.68) : m.len > 0.86 ? scale(TOON.pink, 1.15) : TOON.pink;
	return [fill, m.d, light, Math.max(0, m.ny)];
};

const tube: Draw = (u, v, w, h, seed) => {
	// Three leaning tubes of different heights, each with a dark opening on top.
	let best: Hit;
	let bestD = Infinity;
	const tubes = [
		{ x: -0.5, top: 0.7, r: 0.34 },
		{ x: 0.05, top: 1.0, r: 0.38 },
		{ x: 0.56, top: 0.56, r: 0.3 },
	];
	for (const t of tubes) {
		const lean = (t.x * 0.25 + (hash3(seed % 23, t.top * 10, 1) - 0.5) * 0.15) * v;
		const dx = (u - t.x - lean) / t.r;
		const rx = t.r * w * 0.5;
		// The rim: an ellipse seen from slightly above.
		const ry = 0.32 * rx;
		const topY = t.top * h;
		const y = v * h;
		const side = (Math.abs(dx) - 1) * rx;
		const capped = y > topY ? Math.hypot(dx * rx, ((y - topY) / ry) * ry) - rx : side;
		const rim = Math.hypot(dx * rx, (y - topY) / 0.32) - rx;
		const d = Math.max(Math.min(capped, rim), -y);
		if (d < bestD) {
			bestD = d;
			const inside = Math.hypot(dx * rx, (y - topY) / 0.32) < rx * 0.72;
			const fill: RGB = inside ? TOON.tubeInside : TOON.tube;
			best = [fill, d, inside ? 0.2 : diffuse(dx * 0.9, -0.15), inside ? 0 : 0.4];
		}
	}
	return bestD > 1.5 ? undefined : best;
};

const shell: Draw = (u, v, w, h) => {
	// A scallop standing on its hinge: a fan of ribs with a scalloped edge.
	const x = u * w * 0.5;
	const y = v * h;
	const a = Math.atan2(x, y);
	const R = h * (1 + 0.05 * Math.cos(a * 14));
	const rr = Math.hypot(x, y);
	if (Math.abs(a) > 1.05 && rr > h * 0.25) return undefined;
	const d = Math.max(rr - R, (Math.abs(a) - 1.05) * rr, -y);
	if (d > 1.5) return undefined;
	const rib = Math.abs(Math.sin(a * 7));
	const fill: RGB = rib < 0.18 ? TOON.shellRib : mix(TOON.shell, TOON.shellRib, (rr / h) * 0.25);
	return [fill, d, 0.5 + 0.5 * (rr / h), 0.6];
};

const conch: Draw = (u, v, w, h) => {
	// A conch lying on its side: a cone tapering to a point with a pink lip.
	const x = u;
	const y = v - 0.45;
	const taper = 0.55 * (1 - Math.max(0, x) * 0.9) + (x < 0 ? 0.42 * (1 + x) : 0);
	const halfH = Math.max(0.02, taper);
	const d = Math.max((Math.abs(y) - halfH) * h, (Math.abs(x) - 1) * w * 0.5, -v * h);
	if (d > 1.5) return undefined;
	const band = Math.sin((x + y * 0.4) * 14) > 0.75;
	const lip = x < -0.45 && y > -0.2;
	const fill: RGB = lip ? TOON.conchInside : band ? scale(TOON.conch, 0.82) : TOON.conch;
	return [fill, d, 0.45 + 0.4 * (0.5 - y), 0.6];
};

const star: Draw = (u, v, w, h, seed) => {
	// A starfish lying on the sand, seen at a low angle (flattened).
	const x = u * w * 0.5;
	const y = (v - 0.5) * h * 1.7;
	const a = Math.atan2(y, x) + (seed % 7) * 0.3;
	const rr = Math.hypot(x, y);
	const R = w * 0.5 * (0.42 + 0.58 * Math.pow(0.5 + 0.5 * Math.cos(5 * a), 1.6));
	const d = (rr - R) * 0.75;
	if (d > 1.5) return undefined;
	const dot = rr < R * 0.85 && dots(x * 0.5, y * 0.5, seed, 0.7, 0.18);
	return [dot ? TOON.starDots : TOON.star, d, 0.75 - (rr / (w * 0.5)) * 0.3, 0.8];
};

const pebble: Draw = (u, v, w, h, seed) => {
	const m = mound(u, v, w, h, 0.45, 0.55, 0.3, seed % 13);
	if (m.d > 1.5) return undefined;
	return [TOON.pebble, m.d, litFrom(m.nx, m.ny, m.len), 0.8];
};

/**
 * True if (x, y) falls on one of a scatter of round dots: one per unit cell (where
 * `chance` allows), each up to `size` of the cell across.
 */
function dots(x: number, y: number, seed: number, chance: number, size: number): boolean {
	const ix = Math.floor(x);
	const iy = Math.floor(y);
	const s = seed % 1013;
	if (hash3(ix, iy, s) > chance) return false;
	const cx = ix + 0.25 + 0.5 * hash3(ix, iy, s + 1);
	const cy = iy + 0.25 + 0.5 * hash3(ix, iy, s + 2);
	const r = size * (0.6 + 0.4 * hash3(ix, iy, s + 3));
	return Math.hypot(x - cx, y - cy) < r;
}

const DRAW: Record<ReefPiece["kind"], Draw> = { rock, pore, bump, pink, tube, shell, conch, star, pebble };
