import type { Look } from "../looks.ts";
import type { OceanWorld } from "../ocean-world.ts";
import { mulberry32 } from "../random.ts";
import { overlayRaster } from "../overlay.ts";
import { caustic } from "./caustics.ts";
import { toBytes, toBytesPixelArt } from "./color.ts";
import { Frame } from "./frame.ts";
import { Layer } from "./layer.ts";
import { drawLife, drawSprites } from "./life.ts";
import { boatBounds } from "../boat.ts";
import { blockSize, pixelScene, sceneGrid } from "./pixel-sprites.ts";
import { drawLiquid } from "./liquid.ts";
import { fbm, hash3, noise, smoothstep } from "./noise.ts";
import { daylitLook } from "./palette.ts";
import type { LinLook } from "./palette.ts";
import { drawToonScenery } from "./toon-scenery.ts";

/** World px per key. */
export const TILE = 72;
/** The horizon sits this far above the mean waterline: the open sea surface fills the gap. */
const HORIZON = 9;
/** How far sunbeams lean sideways per px of depth, at most (a low sun far to one side). */
const MAX_SLANT = 0.42;

/** Sideways lean of the light per px of depth: away from the sun's side of the sky. */
function slantOf(L: LinLook): number {
	return Math.max(-MAX_SLANT, Math.min(MAX_SLANT, (L.sunAcross - 0.5) * 0.9));
}

export type RenderOptions = {
	lightRays?: boolean;
	caustics?: boolean;
	sky?: boolean;
	/** Hold-to-exit progress, 0..1. */
	overlay?: number;
};

/** Per-key buffers reused between frames. */
export type KeyCache = {
	scenery?: Layer;
	sceneryKey?: string;
	/** Which pixels sprites covered this frame. */
	spriteMask?: Float32Array;
	sky?: Float32Array;
	skyKey?: string;
	frame?: Frame;
	bytes?: Uint8Array;
	/** Lens darkening per pixel; depends only on where the key sits on the deck. */
	vignette?: Float32Array;
	/** Slow brightness swells through the water, on a coarse grid. */
	swell?: Float32Array;
	/** For keys that show only sky: what they last showed, to skip identical frames. */
	stamp?: string;
	/** True when the last renderKey call returned the previous image unchanged. */
	unchanged?: boolean;
};

/** Pixels between swell grid points. */
const SWELL_STEP = 8;

/** Where the sun (or moon) hangs in the sky: low and to the side at dawn and dusk, high overhead at noon. */
function sunPos(world: OceanWorld, horizonY: number, L: LinLook): [number, number] {
	return [world.width * (0.06 + 0.88 * L.sunAcross), horizonY - 4 - L.sunUp * 160];
}

/**
 * Renders the key at (column, row) as res × res packed RGB bytes. Everything is computed
 * in world coordinates, so neighbouring keys join seamlessly into one picture.
 */
export function renderKey(world: OceanWorld, column: number, row: number, res: number, look: Look, options: RenderOptions = {}, cache: KeyCache = {}): Uint8Array {
	const L = daylitLook(look, world.dayPhase);
	const SLANT = slantOf(L);
	const x0 = column * TILE;
	const y0 = row * TILE;
	const water = world.water;
	const t = world.time;

	// Key pixels per scene pixel, for the pixel-art look.
	const B = blockSize({ s: res / TILE } as Frame, world.settings.scenePixel);
	const sceneryKey = `${world.decorVersion}|${look.label}|${look.sandA}|${look.grass[0]}|${res}|${B}`;
	if (!cache.scenery || cache.sceneryKey !== sceneryKey) {
		cache.scenery = sceneryLayer(world, L, res, x0, y0, B);
		cache.sceneryKey = sceneryKey;
	}
	const sc = cache.scenery;
	const f = (cache.frame ??= new Frame(res, x0, y0, TILE));
	const meanY = water.meanY;
	f.prepare(L, meanY, t);
	for (let px = 0; px < res; px++) f.surf[px] = water.surfaceY(f.wx(px));

	const horizonY = meanY - HORIZON;
	const [sunX, sunY] = sunPos(world, horizonY, L);
	void sunY;
	const sky = options.sky !== false ? skyLayer(world, L, f, horizonY, cache, world.settings.above === "coast") : undefined;

	// A key showing only sky changes only when the clouds drift a pixel, or when a
	// droplet flies through it.
	cache.unchanged = false;
	let lowest = -Infinity;
	for (let px = 0; px < res; px++) lowest = Math.max(lowest, -f.surf[px]);
	if (y0 + TILE < horizonY && y0 + TILE < -lowest) {
		const boat = world.boat ? boatBounds(world.boat, world) : undefined;
		const flying = water.droplets.some((d) => f.overlaps(d.x - 3, d.y - 3, d.x + 3, d.y + 3)) || (boat !== undefined && f.overlaps(...boat));
		const stamp = flying ? undefined : `${cache.skyKey}|${options.sky !== false}|${options.overlay ?? 0}|${sceneryKey}`;
		if (stamp && stamp === cache.stamp && cache.bytes) {
			cache.unchanged = true;
			return cache.bytes;
		}
		cache.stamp = stamp;
	} else cache.stamp = undefined;
	const beams = options.lightRays ? beamProfile(world, L, SLANT) : undefined;
	// How much the waves focus the sunlight onto the sand below each spot.
	const focus = causOn0(options, L) ? focusProfile(world, L) : undefined;
	const causOn = causOn0(options, L);
	// Caustic cells are a few centimetres across: bigger on screen the closer the view.
	const cz = 2.25 / world.zoom;
	const pixel = 1 / f.s;
	const swell = swellGrid(f, t, cache);
	const sw = Math.ceil(res / SWELL_STEP) + 1;

	for (let py = 0; py < res; py++) {
		const wy = f.wy(py);
		const row3 = py * 3;
		const lr = f.light[row3];
		const lg = f.light[row3 + 1];
		const lb = f.light[row3 + 2];
		const fr = f.fog[row3];
		const fg = f.fog[row3 + 1];
		const fb = f.fog[row3 + 2];
		const depth = Math.max(0, f.depth[py]);
		// Sunlight that reaches this depth, for beams and caustics.
		const sr = L.sun[0] * L.sunlight * Math.exp(-L.absorb[0] * depth);
		const sg = L.sun[1] * L.sunlight * Math.exp(-L.absorb[1] * depth);
		const sb = L.sun[2] * L.sunlight * Math.exp(-L.absorb[2] * depth);
		// Depth falloffs that change slowly enough to take once per row.
		const beamFade = Math.exp(-depth / 110) * L.beams * 0.32;
		const floorCaus = Math.exp(-depth / 85) * L.caustics * 0.55;
		for (let px = 0; px < res; px++) {
			const i = py * res + px;
			const wx = f.wx(px);
			const surface = f.surf[px];
			const below = wy - surface;
			const cov = Math.max(0, Math.min(1, below * f.s + 0.5));
			let r = 0;
			let g = 0;
			let b = 0;
			const a = sc.a[i];

			if (cov > 0) {
				// ---- Underwater: haze, beams, caustics, scenery.
				// Light scattered unevenly through the water: slow, soft swells of brightness.
				const gx = px / SWELL_STEP;
				const gy = py / SWELL_STEP;
				const ix = gx | 0;
				const iy = gy | 0;
				const ux = gx - ix;
				const uy = gy - iy;
				const s0 = swell[iy * sw + ix] + (swell[iy * sw + ix + 1] - swell[iy * sw + ix]) * ux;
				const s1 = swell[(iy + 1) * sw + ix] + (swell[(iy + 1) * sw + ix + 1] - swell[(iy + 1) * sw + ix]) * ux;
				const k = s0 + (s1 - s0) * uy;
				let wr = fr * k;
				let wg = fg * k;
				let wb = fb * k;
				const dl = Math.max(0, below);
				if (beams) {
					const bx = Math.floor(wx + SLANT * dl);
					const k = beams[Math.max(0, Math.min(beams.length - 1, bx))] * beamFade * (dl < 12 ? 1 - Math.exp(-dl / 3) : 1);
					wr += sr * k;
					wg += sg * k;
					wb += sb * k;
				}
				if (causOn && dl < 30) {
					const k = caustic(wx * 1.4 * cz, wy * 0.5 * cz + t * 2, t) * 0.035 * Math.exp(-dl / 9) * L.caustics;
					wr += sr * k;
					wg += sg * k;
					wb += sb * k;
				}
				if (a > 0) {
					// The layer stores colour, caustic mask and fog distance premultiplied by
					// coverage; undo that so anti-aliased edges don't come out dark.
					const ia = 1 / a;
					let cr = sc.r[i] * ia * lr;
					let cg = sc.g[i] * ia * lg;
					let cb = sc.b[i] * ia * lb;
					if (causOn && sc.caus[i] > 0) {
						const fx = focus ? focus[Math.max(0, Math.min(focus.length - 1, Math.round((wx + SLANT * dl) / FOCUS_STEP)))] : 1;
						const k = caustic(wx * cz, wy * 1.6 * cz, t) * sc.caus[i] * ia * floorCaus * fx;
						cr += sr * k;
						cg += sg * k;
						cb += sb * k;
					}
					const fd = sc.fogd[i] * ia;
					const h = Math.min(0.97, L.turbidity * (0.55 + fd) + fd * 0.75);
					wr = wr * (1 - a) + (cr * (1 - h) + fr * h) * a;
					wg = wg * (1 - a) + (cg * (1 - h) + fg * h) * a;
					wb = wb * (1 - a) + (cb * (1 - h) + fb * h) * a;
				}
					// The underside of the surface, seen from just below: a band of bright, wobbling
				// light where the waves bend the sky down to us, squeezed toward the waterline.
				const band = 10 * Math.sqrt(world.zoom / 2.25);
				if (dl < band * 2.5 && L.sunlight > 0.05) {
					const near = Math.exp(-dl / band);
					const web = caustic(wx * 0.9 * cz, Math.sqrt(dl) * 6 * cz + t * 3, t);
					const k = near * (0.08 + web * 0.05) * L.beams * (L.night ? 0.3 : 1);
					wr += (L.skyHorizon[0] * 0.5 + sr * 0.5) * k;
					wg += (L.skyHorizon[1] * 0.5 + sg * 0.5) * k;
					wb += (L.skyHorizon[2] * 0.5 + sb * 0.5) * k;
				}
				// Just under the surface the water mirrors itself (total internal reflection).
				if (dl < 6) {
					const k = 0.4 * Math.exp(-dl / 1.4) * (0.75 + 0.5 * noise(wx * 0.4 + t * 1.5, t * 0.8));
					wr += (L.waterTop[0] * 1.6 + L.sun[0] * 0.25 * L.sunlight) * k;
					wg += (L.waterTop[1] * 1.6 + L.sun[1] * 0.25 * L.sunlight) * k;
					wb += (L.waterTop[2] * 1.6 + L.sun[2] * 0.25 * L.sunlight) * k;
				}
				r = wr * cov;
				g = wg * cov;
				b = wb * cov;
			}

			if (cov < 1) {
				// ---- Above the water: sky, the open sea to the horizon, and anything sticking out.
				let ar: number;
				let ag: number;
				let ab: number;
				if (wy < horizonY && sky) {
					ar = sky[i * 3];
					ag = sky[i * 3 + 1];
					ab = sky[i * 3 + 2];
				} else if (wy < horizonY) {
					ar = L.skyHorizon[0];
					ag = L.skyHorizon[1];
					ab = L.skyHorizon[2];
				} else {
					// The sea surface stretching away: bright sky reflection near the horizon,
					// deeper blue toward us, with sun glitter on the ripples.
					const k = Math.pow(Math.max(0, Math.min(1, (wy - horizonY) / Math.max(1, surface - horizonY))), 0.6);
					const ripple = 0.88 + 0.24 * noise(wx * 0.08, wy * 1.7 - t * 0.6);
					ar = (L.skyHorizon[0] * 0.8 * (1 - k) + L.farSea[0] * k) * ripple;
					ag = (L.skyHorizon[1] * 0.8 * (1 - k) + L.farSea[1] * k) * ripple;
					ab = (L.skyHorizon[2] * 0.8 * (1 - k) + L.farSea[2] * k) * ripple;
					// Glints are wide, flat flecks: sunlight off ripple crests seen at a low angle.
					const near = Math.exp(-(((wx - sunX) / (L.night ? 12 : 26)) ** 2));
					const fleck = hash3(Math.floor(wx * 0.9 + Math.floor(wy * 3) * 0.37), Math.floor(wy * 3), Math.floor(t * 6));
					if (near > 0.15 && fleck > 0.985 - near * 0.025) {
						const glint = (L.night ? 0.5 : 2.2) * near * (0.4 + 0.6 * k);
						ar += L.sun[0] * glint;
						ag += L.sun[1] * glint;
						ab += L.sun[2] * glint;
					}
				}
				// Distant reef is part of the underwater backdrop; above the water there's only
				// what's close, like rocks, coral and sand exposed at low tide.
				if (a > 0 && sc.fogd[i] < 0.7 * a) {
					const sun = L.night ? 0.12 : 1.15;
					ar = ar * (1 - a) + sc.r[i] * (L.sun[0] * sun + L.skyZenith[0] * 0.3);
					ag = ag * (1 - a) + sc.g[i] * (L.sun[1] * sun + L.skyZenith[1] * 0.3);
					ab = ab * (1 - a) + sc.b[i] * (L.sun[2] * sun + L.skyZenith[2] * 0.3);
				}
				r += ar * (1 - cov);
				g += ag * (1 - cov);
				b += ab * (1 - cov);
			}

			// The waterline itself catches the light as a thin bright edge.
			if (Math.abs(below) < pixel) {
				const k = (1 - Math.abs(below) / pixel) * 0.35;
				r += (L.skyHorizon[0] * 0.6 + L.sun[0] * 0.15) * k;
				g += (L.skyHorizon[1] * 0.6 + L.sun[1] * 0.15) * k;
				b += (L.skyHorizon[2] * 0.6 + L.sun[2] * 0.15) * k;
			}
			f.r[i] = r;
			f.g[i] = g;
			f.b[i] = b;
		}
	}

	drawLife(f, world, L);
	drawFoam(f, world, L);
	drawLiquid(f, world, L);
	vignette(f, world, cache);
	pixelScene(f, B);
	// Sprites go on crisp, and are marked so the colour steps leave them alone.
	const sprites = (cache.spriteMask ??= new Float32Array(res * res));
	sprites.fill(0);
	f.coverage = sprites;
	drawSprites(f, world, L);
	f.coverage = undefined;

	const bytes = (cache.bytes ??= new Uint8Array(res * res * 3));
	if (B > 1) {
		const [ox, oy] = sceneGrid(f, B);
		toBytesPixelArt(f.r, f.g, f.b, res, L.exposure, bytes, B, ox, oy, PIXEL_STEP, sprites);
	} else toBytes(f.r, f.g, f.b, res, L.exposure, bytes);
	if (options.overlay) overlayRaster(bytes, res, options.overlay);
	return bytes;
}

/** 8-bit levels between the colour steps of the pixel-art look. */
const PIXEL_STEP = 14;

/**
 * The static scenery for one key. For the pixel-art look it is drawn at the scene's own
 * resolution (one pixel per scene pixel, so pixel-art pieces land exactly on the grid)
 * and then blown up to the key's pixels.
 */
function sceneryLayer(world: OceanWorld, L: LinLook, res: number, x0: number, y0: number, B: number): Layer {
	const full = new Layer(res, x0, y0, TILE);
	if (B <= 1 || res % B !== 0) {
		drawToonScenery(full, world, L);
		return full;
	}
	const small = new Layer(res / B, x0, y0, TILE);
	drawToonScenery(small, world, L);
	const n = small.res;
	for (let py = 0; py < res; py++) {
		for (let px = 0; px < res; px++) {
			const i = py * res + px;
			const j = Math.floor(py / B) * n + Math.floor(px / B);
			full.r[i] = small.r[j];
			full.g[i] = small.g[j];
			full.b[i] = small.b[j];
			full.a[i] = small.a[j];
			full.caus[i] = small.caus[j];
			full.fogd[i] = small.fogd[j];
		}
	}
	return full;
}

// ---------------------------------------------------------------- Sky

/** The sky for one key, cached while the clouds haven't drifted a visible amount. */
function skyLayer(world: OceanWorld, L: LinLook, f: Frame, horizonY: number, cache: KeyCache, coast: boolean): Float32Array | undefined {
	if (f.y0 > horizonY) return undefined;
	const drift = Math.round(world.time * 1.4 * f.s) / f.s;
	const key = `${drift}|${Math.round(horizonY * f.s)}|${L.source.label}|${L.source.skyZenith}|${coast}|${L.sunAcross.toFixed(3)}|${L.nightness.toFixed(2)}|${L.golden.toFixed(2)}`;
	if (cache.sky && cache.skyKey === key) return cache.sky;
	const res = f.res;
	const out = (cache.sky ??= new Float32Array(res * res * 3));
	cache.skyKey = key;
	const [sunX, sunY] = sunPos(world, horizonY, L);
	const cover = 1 - L.clouds;
	for (let py = 0; py < res; py++) {
		const wy = f.wy(py);
		if (wy >= horizonY) continue;
		const up = Math.max(0, Math.min(1, (horizonY - wy) / 95));
		const k = Math.pow(up, 0.55);
		for (let px = 0; px < res; px++) {
			const wx = f.wx(px);
			const i = (py * res + px) * 3;
			let r = L.skyHorizon[0] + (L.skyZenith[0] - L.skyHorizon[0]) * k;
			let g = L.skyHorizon[1] + (L.skyZenith[1] - L.skyHorizon[1]) * k;
			let b = L.skyHorizon[2] + (L.skyZenith[2] - L.skyHorizon[2]) * k;
			const ds = Math.hypot(wx - sunX, wy - sunY);
			if (L.night) {
				if (hash3(Math.floor(wx * 1.3), Math.floor(wy * 1.3), 11) > 0.996) {
					const tw = (0.4 + 0.6 * hash3(Math.floor(wx * 1.3), Math.floor(wy * 1.3), 12)) * L.nightness;
					r += tw * 0.8;
					g += tw * 0.8;
					b += tw * 0.9;
				}
				const glow = Math.exp(-ds / 14) * 0.25;
				r += L.sun[0] * glow;
				g += L.sun[1] * glow;
				b += L.sun[2] * glow;
				if (ds < 6.5) {
					const edge = Math.min(1, (6.5 - ds) * f.s);
					const crater = 0.82 + 0.18 * fbm(wx * 0.6, wy * 0.6, 3);
					r = r * (1 - edge) + L.sun[0] * 1.4 * crater * edge;
					g = g * (1 - edge) + L.sun[1] * 1.4 * crater * edge;
					b = b * (1 - edge) + L.sun[2] * 1.4 * crater * edge;
				}
			} else {
				const glow = Math.exp(-ds / 6) * 1.1 + Math.exp(-ds / 38) * 0.28;
				r += L.sun[0] * glow;
				g += L.sun[1] * glow;
				b += L.sun[2] * glow;
				if (ds < 5.5) {
					const edge = Math.min(1, (5.5 - ds) * f.s);
					r += L.sun[0] * 9 * edge;
					g += L.sun[1] * 9 * edge;
					b += L.sun[2] * 9 * edge;
				}
			}
			if (L.clouds > 0) {
				// Cumulus: stretched fractal noise, flattening toward the horizon, lit from above.
				const cx = (wx + drift) * 0.018;
				const cy = wy * 0.034;
				const dens = fbm(cx, cy, 5);
				const alpha = smoothstep(cover, cover + 0.22, dens) * smoothstep(horizonY, horizonY - 14, wy);
				if (alpha > 0.003) {
					const above = fbm(cx, cy - 0.09, 5);
					const lit = Math.max(0, Math.min(1, 0.55 + (dens - above) * 6));
					const sunlit = 1 + Math.exp(-ds / 40) * 0.8;
					const cr = (L.cloudShade[0] + (L.cloudLight[0] - L.cloudShade[0]) * lit) * sunlit;
					const cg = (L.cloudShade[1] + (L.cloudLight[1] - L.cloudShade[1]) * lit) * sunlit;
					const cb = (L.cloudShade[2] + (L.cloudLight[2] - L.cloudShade[2]) * lit) * sunlit;
					r = r * (1 - alpha) + cr * alpha;
					g = g * (1 - alpha) + cg * alpha;
					b = b * (1 - alpha) + cb * alpha;
				}
			}
			if (coast) {
				// A low, far-off coast just above the horizon: blue-grey with distance.
				const land = horizonY - 1 - Math.max(0, fbm(wx * 0.006 + 2.1, 9.3, 4) - 0.32) * 34 - fbm(wx * 0.04, 4.4, 2) * 2;
				if (wy > land) {
					const a = Math.min(1, (wy - land) * f.s);
					const shade = 0.9 + 0.2 * fbm(wx * 0.05, wy * 0.2, 2);
					r += (L.skyHorizon[0] * 0.55 * shade + 0.02 - r) * a * 0.85;
					g += (L.skyHorizon[1] * 0.6 * shade + 0.03 - g) * a * 0.85;
					b += (L.skyHorizon[2] * 0.62 * shade + 0.03 - b) * a * 0.85;
				}
			}
			out[i] = r;
			out[i + 1] = g;
			out[i + 2] = b;
		}
	}
	return out;
}

// ---------------------------------------------------------------- Light shafts

const beamCache = new WeakMap<OceanWorld, { time: number; profile: Float32Array }>();

/**
 * Brightness of sunbeams across the surface for this moment: a few soft shafts that drift
 * and flicker as the surface above them focuses and scatters the light.
 */
function beamProfile(world: OceanWorld, L: LinLook, SLANT: number): Float32Array {
	const cached = beamCache.get(world);
	if (cached && cached.time === world.time) return cached.profile;
	// Beams lean either way, so the profile covers the surface plus the lean in both directions.
	const size = Math.ceil(world.width + Math.abs(SLANT) * world.height) + 2;
	const profile = cached?.profile.length === size ? cached.profile : new Float32Array(size);
	const r = mulberry32(5);
	const count = Math.max(3, Math.round(size / 42));
	const t = world.time;
	profile.fill(0);
	for (let k = 0; k < count; k++) {
		const center = r() * size + Math.sin(t * 0.11 + k * 1.7) * 14;
		const width = 3 + r() * 9;
		const flicker = 0.55 + 0.45 * Math.sin(t * (0.5 + r() * 0.6) + k * 2.3);
		const strength = (0.35 + r() * 0.65) * flicker;
		const lo = Math.max(0, Math.floor(center - width * 3));
		const hi = Math.min(size - 1, Math.ceil(center + width * 3));
		for (let x = lo; x <= hi; x++) profile[x] += Math.exp(-(((x - center) / width) ** 2)) * strength;
	}
	for (let x = 0; x < size; x++) profile[x] *= 0.6 + 0.4 * noise(x * 0.2, t * 0.4);
	// The real waves overhead focus the light into brighter shafts under their crests.
	const focus = focusProfile(world, L);
	for (let x = 0; x < size; x++) {
		const at = Math.max(0, Math.min(focus.length - 1, Math.round((SLANT < 0 ? x + SLANT * world.height : x) / FOCUS_STEP)));
		profile[x] *= 0.45 + 0.75 * focus[at];
	}
	beamCache.set(world, { time: world.time, profile });
	return profile;
}

/** Caustics and beams need the sun up and caustics switched on. */
function causOn0(options: RenderOptions, L: LinLook): boolean {
	return options.caustics !== false && L.caustics > 0;
}

/** World px between samples of the focus profile. */
const FOCUS_STEP = 2;
/** Depth below the surface at which the focusing is worked out, world px at the medium view. */
const FOCUS_DEPTH = 90;
const focusCache = new WeakMap<OceanWorld, { time: number; profile: Float32Array }>();

/**
 * How much the waves gather sunlight onto the depths, across the deck: 1 under flat water,
 * brighter under crests that act as lenses, dimmer where troughs spread the light. Rays are
 * bent at the surface by its slope (water bends light about a quarter as much as the slope),
 * traced down to a working depth and counted where they land.
 */
function focusProfile(world: OceanWorld, L: LinLook): Float32Array {
	const cached = focusCache.get(world);
	if (cached && cached.time === world.time) return cached.profile;
	const water = world.water;
	const n = Math.ceil(world.width / FOCUS_STEP) + 1;
	const profile = cached?.profile.length === n ? cached.profile : new Float32Array(n);
	profile.fill(0);
	const depth = FOCUS_DEPTH * (world.zoom / 2.25);
	const step = water.spacing;
	const tilt = slantOf(L);
	for (let i = 1; i < water.count - 1; i++) {
		const slope = (water.h[i + 1] - water.h[i - 1]) / (2 * step);
		const x = i * step + depth * (0.25 * slope + tilt * 0.1);
		const at = x / FOCUS_STEP;
		const k = Math.floor(at);
		const frac = at - k;
		const w = step / FOCUS_STEP;
		if (k >= 0 && k < n) profile[k] += w * (1 - frac);
		if (k + 1 >= 0 && k + 1 < n) profile[k + 1] += w * frac;
	}
	// A little blur, as the sun is not a point; then keep it within reason.
	let prev = profile[0];
	for (let k = 1; k < n - 1; k++) {
		const cur = profile[k];
		profile[k] = Math.min(2.6, (prev + 2 * cur + profile[k + 1]) / 4);
		prev = cur;
	}
	profile[0] = Math.min(2.6, profile[0] || 1);
	profile[n - 1] = Math.min(2.6, profile[n - 1] || 1);
	focusCache.set(world, { time: world.time, profile });
	return profile;
}

// ---------------------------------------------------------------- Surface foam

/** Whitewater left by splashes: a churned band of bubbles riding on and just under the surface. */
function drawFoam(f: Frame, world: OceanWorld, L: LinLook): void {
	const water = world.water;
	const t = world.time;
	const white: [number, number, number] = [0.9, 0.95, 1];
	for (let px = 0; px < f.res; px++) {
		const wx = f.wx(px);
		const foam = water.foamAt(wx);
		if (foam < 0.03) continue;
		const s = f.surf[px];
		const thick = 1 + foam * 4;
		f.each(wx, s - thick * 0.5, wx, s + thick, (qx, py, _wx, wy) => {
			if (qx !== px) return;
			const d = wy - s;
			const n = fbm(wx * 0.5 + t * 0.3, wy * 0.9, 3);
			const k = smoothstep(0.35, 0.65, n + foam * 0.35) * foam * Math.exp(-Math.max(0, d) / thick) * (d < -thick * 0.5 ? 0 : 1);
			if (k > 0.01) f.put(px, py, white, Math.min(0.9, k), 0.05);
		});
	}
	void L;
}

/** Brightness swells through the water on a coarse grid; the main loop interpolates it. */
function swellGrid(f: Frame, t: number, cache: KeyCache): Float32Array {
	const sw = Math.ceil(f.res / SWELL_STEP) + 1;
	const out = (cache.swell ??= new Float32Array(sw * sw));
	for (let gy = 0; gy < sw; gy++) {
		const wy = f.y0 + (gy * SWELL_STEP) / f.s;
		for (let gx = 0; gx < sw; gx++) {
			const wx = f.x0 + (gx * SWELL_STEP) / f.s;
			out[gy * sw + gx] = 0.88 + 0.24 * fbm(wx * 0.012 + t * 0.015, wy * 0.02 - t * 0.01, 3);
		}
	}
	return out;
}

/** A gentle darkening toward the deck's edges, like a lens, applied across the whole deck. */
function vignette(f: Frame, world: OceanWorld, cache: KeyCache): void {
	let v = cache.vignette;
	if (!v || v.length !== f.res * f.res) {
		v = cache.vignette = new Float32Array(f.res * f.res);
		for (let py = 0; py < f.res; py++) {
			const ny = (f.wy(py) / world.height - 0.5) * 2;
			for (let px = 0; px < f.res; px++) {
				const nx = (f.wx(px) / world.width - 0.5) * 2;
				v[py * f.res + px] = 1 - 0.18 * (nx * nx * 0.6 + ny * ny * 0.4);
			}
		}
	}
	for (let i = 0; i < v.length; i++) {
		f.r[i] *= v[i];
		f.g[i] *= v[i];
		f.b[i] *= v[i];
	}
}
