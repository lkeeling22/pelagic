import type { OceanWorld } from "../ocean-world.ts";
import type { Chest } from "../ocean-world.ts";
import type { Prop } from "../floor.ts";
import { lin, mix, scale } from "./color.ts";
import type { RGB } from "./color.ts";
import { Layer, LIGHT } from "./layer.ts";
import { fbm, hash3, smoothstep } from "./noise.ts";
import type { LinLook } from "./palette.ts";
import { levelFor, loadSprite, sample } from "./sprites.ts";
import type { Sprite } from "./sprites.ts";

/**
 * Draws everything that never moves into a key's static layer: a faint reef far off in the
 * haze, a few real scanned corals and rocks on the far edge of the sand, the sand floor,
 * and the scans standing on it. Colours are lit by the sun but not yet by the water; the
 * renderer applies depth absorption, haze and caustics every frame. With blur on, the
 * distance is softly out of focus, like an underwater camera focused on the near reef.
 */
export function drawScenery(layer: Layer, world: OceanWorld, look: LinLook, blur: boolean): void {
	const radius = Math.max(1, Math.round(1.1 * layer.s * Math.sqrt(world.zoom / 2.25)));
	if (blur) {
		// Drawn with a margin, so neighbouring keys blur the same pixels and meet seamlessly.
		const pad = radius * 3;
		const far = new Layer(layer.res + 2 * pad, layer.x0 - pad / layer.s, layer.y0 - pad / layer.s, (layer.res + 2 * pad) / layer.s);
		distance(far, world, look);
		blurLayer(far, radius);
		for (let y = 0; y < layer.res; y++)
			for (let x = 0; x < layer.res; x++) {
				const i = y * layer.res + x;
				const j = (y + pad) * far.res + x + pad;
				layer.r[i] = far.r[j];
				layer.g[i] = far.g[j];
				layer.b[i] = far.b[j];
				layer.a[i] = far.a[j];
				layer.caus[i] = far.caus[j];
				layer.fogd[i] = far.fogd[j];
			}
	} else distance(layer, world, look);
	sand(layer, world, look);
	if (world.chest) chest(layer, world.chest, look);
	for (const p of world.props) if (p.stage === "front") drawProp(layer, p, look);
}

/** The faint far reef and the small, hazy things on the far edge of the sand. */
function distance(layer: Layer, world: OceanWorld, look: LinLook): void {
	farReef(layer, world, look);
	for (const p of world.props) if (p.stage === "back") drawProp(layer, p, look);
}

/**
 * Softens everything drawn so far with two passes of a box blur, roughly a Gaussian of the
 * given radius in pixels. Edges repeat the border pixel, so keys don't darken at their sides.
 */
function blurLayer(layer: Layer, k: number): void {
	const n = layer.res;
	const tmp = new Float32Array(n);
	for (const buf of [layer.r, layer.g, layer.b, layer.a, layer.caus, layer.fogd]) {
		for (let pass = 0; pass < 2; pass++) {
			for (const vertical of [false, true]) {
				for (let line = 0; line < n; line++) {
					const at = (j: number) => (vertical ? Math.min(n - 1, Math.max(0, j)) * n + line : line * n + Math.min(n - 1, Math.max(0, j)));
					let sum = 0;
					for (let j = -k; j <= k; j++) sum += buf[at(j)];
					for (let j = 0; j < n; j++) {
						tmp[j] = sum / (2 * k + 1);
						sum += buf[at(j + k + 1)] - buf[at(j - k)];
					}
					for (let j = 0; j < n; j++) buf[at(j)] = tmp[j];
				}
			}
		}
	}
}

// ---------------------------------------------------------------- Sprites

const S = new Float32Array(7);

/** A colour in linear light from an sRGB hex string, cached. */
const tints = new Map<string, RGB>();
function tintColor(tint: number | string, look: LinLook, role: string): RGB {
	if (typeof tint === "number") {
		const palette = role === "sponge" ? look.sponge : look.coral;
		return palette[tint % palette.length];
	}
	let c = tints.get(tint);
	if (!c) tints.set(tint, (c = lin(tint)));
	return c;
}

/**
 * Paints a baked scan: colour from its albedo image, lit by the sun through its normal
 * image, so the shading matches the rest of the scene.
 */
function drawProp(layer: Layer, p: Prop, look: LinLook): void {
	const left = p.x - p.w / 2;
	const top = p.base - p.h;
	const size = layer.res / layer.s;
	if (left > layer.x0 + size || left + p.w < layer.x0 || top > layer.y0 + size + 8 || p.base + 8 < layer.y0) return;
	const sp = loadSprite(p.id);
	if (!sp) return;
	if (p.shadow) contactShadow(layer, p);
	const level = levelFor(sp, sp.width / (p.w * layer.s));
	const tint = p.tint !== undefined ? tintColor(p.tint, look, p.role) : undefined;
	const dark = p.dark ?? 1;

	layer.each(left, top, left + p.w, p.base, (i, wx, wy) => {
		let u = (wx - left) / p.w;
		const v = (wy - top) / p.h;
		if (u < 0 || u > 1 || v < 0 || v > 1) return;
		if (p.flip) u = 1 - u;
		sample(sp, level, u, v, S);
		const a = S[3];
		if (a < 0.004) return;
		const ia = 1 / S[3];
		let r = S[0] * ia;
		let g = S[1] * ia;
		let b = S[2] * ia;
		const nx = p.flip ? -S[4] : S[4];
		const ny = S[5];
		const nz = S[6];
		const sun = Math.max(0, nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2]);
		const k = (0.5 + 0.7 * sun) * dark;
		if (tint) {
			// Museum specimens are bleached white: keep their detail, give them living colour.
			const l = r * 0.3 + g * 0.59 + b * 0.11;
			r = r * 0.15 + l * tint[0] * 1.9;
			g = g * 0.15 + l * tint[1] * 1.9;
			b = b * 0.15 + l * tint[2] * 1.9;
		}
		// Upward-facing surfaces catch the caustic light.
		const caus = 0.15 + 0.85 * Math.max(0, -ny);
		layer.put(i, [r * k, g * k, b * k], a, caus, p.fogd);
	});
}

/** A soft shadow on the sand under something resting on it, offset away from the sun. */
function contactShadow(layer: Layer, p: Prop): void {
	const rx = p.w * 0.55;
	const ry = Math.max(1.5, Math.min(6, p.h * 0.18));
	const cx = p.x - p.w * 0.06;
	layer.each(cx - rx, p.base - ry, cx + rx, p.base + ry, (i, wx, wy) => {
		const d = Math.hypot((wx - cx) / rx, (wy - p.base + ry * 0.2) / ry);
		if (d < 1) layer.shade(i, 0.45 * (1 - d * d));
	});
}

// ---------------------------------------------------------------- Photo textures

/** Samples a tileable photo texture at (u, v) in tiles, colour-matched by `match`. */
function texel(tex: Sprite, level: number, u: number, v: number, match: RGB, out: RGB): void {
	sample(tex, level, u, v, S);
	const ia = S[3] > 0 ? 1 / S[3] : 0;
	out[0] = S[0] * ia * match[0];
	out[1] = S[1] * ia * match[1];
	out[2] = S[2] * ia * match[2];
}

/** Per-channel factors that move a texture's average colour toward the look's colour. */
const matchCache = new Map<string, RGB>();
function colourMatch(tex: Sprite, target: RGB): RGB {
	const k = `${tex.id}|${target.join()}`;
	let m = matchCache.get(k);
	if (m) return m;
	const L = tex.levels.at(-1)!;
	const sum = [0, 0, 0];
	let a = 0;
	for (let i = 0; i < L.w * L.h; i++) {
		for (let c = 0; c < 3; c++) sum[c] += L.px[i * 4 + c];
		a += L.px[i * 4 + 3];
	}
	// Keep most of the photo's own colour; nudge it toward the look.
	m = [0, 1, 2].map((c) => 0.45 + (0.55 * target[c]) / Math.max(1e-4, sum[c] / a)) as RGB;
	matchCache.set(k, m);
	return m;
}

// ---------------------------------------------------------------- Backdrop

/** A faint reef far behind everything, seen only through the water's haze. */
function farReef(layer: Layer, world: OceanWorld, look: LinLook): void {
	const { x0, y0 } = layer;
	const size = layer.res / layer.s;
	layer.each(x0, y0, x0 + size, y0 + size, (i, wx, wy) => {
		const top = world.seabedY(wx) - 6 - Math.max(0, fbm(wx * 0.006 + 5.3, 3.1, 3) - 0.38) * world.height * 0.45 - fbm(wx * 0.05, 7.7, 3) * 4;
		if (wy < top - 1) return;
		const n = fbm(wx * 0.05, wy * 0.05, 4);
		layer.put(i, scale(mix(look.rockDark, look.rock, n * 0.8), 0.6), layer.cover(top - wy), 0.15, 0.94);
	});
}

// ---------------------------------------------------------------- Sand floor

function sand(layer: Layer, world: OceanWorld, look: LinLook): void {
	const tex = loadSprite("tex-sand");
	const { x0, y0 } = layer;
	const size = layer.res / layer.s;
	// The photo covers about half a metre of sand.
	const tile = 0.5 * world.pxPerMetre;
	const z = world.zoom;
	const match = tex ? colourMatch(tex, mix(look.sandA, look.sandB, 0.5)) : undefined;
	const c: RGB = [0, 0, 0];
	layer.each(x0, y0, x0 + size, y0 + size, (i, wx, wy) => {
		const top = world.seabedY(wx);
		const depth = wy - top;
		if (depth < -1) return;
		const band = Math.max(4, world.height - top);
		// 0 at the far edge, 1 nearest the viewer: a floor seen at a low angle.
		const near = Math.max(0, Math.min(1, depth / band));
		const squeeze = 2.2 - 1.3 * near;
		const v = (2.4 * depth - (0.75 * (depth * depth)) / band) / tile;
		if (tex && match) {
			const level = levelFor(tex, (tex.width * squeeze) / (tile * layer.s));
			texel(tex, level, (wx * squeeze) / tile, v, match, c);
		} else {
			const m = mix(look.sandA, look.sandB, fbm(wx * 0.02, v, 3));
			c[0] = m[0];
			c[1] = m[1];
			c[2] = m[2];
		}
		// Gentle sand ripples, and the far edge falling into shade.
		const ripple = Math.sin(v * 9 + (wx / z) * 0.03 + fbm((wx / z) * 0.03, v * 2, 2) * 6);
		const light = (0.88 + 0.12 * ripple * (0.3 + 0.7 * near)) * (0.8 + 0.2 * smoothstep(0, 10 * z, depth));
		layer.put(i, scale(c, light), layer.cover(-depth), 1, (1 - near) * 0.3);
	});
}

// ---------------------------------------------------------------- Chest

/** A sunken wooden chest: weathered planks, rusted iron bands, lid ajar with a glint inside. */
function chest(layer: Layer, ch: Chest, look: LinLook): void {
	const left = ch.x - ch.w / 2;
	const right = ch.x + ch.w / 2;
	const bodyTop = ch.y - ch.h * 0.62;
	const lidTop = ch.y - ch.h;
	const gold: RGB = [1.0, 0.72, 0.22];
	layer.each(left - 3, ch.y - 3, right + 3, ch.y + 3, (i, wx, wy) => {
		const d = Math.hypot((wx - ch.x - 2) / (ch.w * 0.65), (wy - ch.y) / 3);
		if (d < 1) layer.shade(i, 0.45 * (1 - d * d));
	});
	layer.each(left, lidTop - 4, right + 4, ch.y, (i, wx, wy) => {
		const u = (wx - left) / ch.w;
		// Lid hinged at the back, tilted up a little so a dark gap shows.
		const lidLift = (1 - u) * 3.5;
		const inBody = wx >= left && wx <= right && wy >= bodyTop && wy <= ch.y;
		const lidBottom = bodyTop - lidLift;
		const arch = Math.sin(Math.PI * Math.max(0, Math.min(1, u))) * (ch.h * 0.12);
		const inLid = wx >= left && wx <= right && wy >= lidTop - arch - lidLift + ch.h * 0.12 && wy <= lidBottom;
		const inGap = wx >= left + 1 && wx <= right - 1 && wy > lidBottom && wy < bodyTop;
		if (!inBody && !inLid && !inGap) return;
		if (inGap) {
			const glint = hash3(Math.floor(wx * 1.2), 3, 1) > 0.6 ? 0.8 : 0.15;
			layer.put(i, mix([0.01, 0.008, 0.005], gold, glint * 0.5), 1, 0.1, 0.05);
			return;
		}
		const band = Math.abs(u - 0.18) < 0.05 || Math.abs(u - 0.82) < 0.05;
		let c: RGB;
		if (band) {
			const rust = fbm(wx * 0.35, wy * 0.35, 3);
			c = mix(look.chestIron, [0.25, 0.09, 0.03], rust * 0.8);
		} else {
			const plank = Math.abs(Math.sin(wy * 0.7)) < 0.1 ? 0.55 : 1;
			const grain = 0.75 + 0.4 * fbm(wx * 0.09, wy * 0.9, 3);
			c = scale(look.chestWood, plank * grain);
			c = mix(c, look.algae, smoothstep(0.55, 0.8, fbm(wx * 0.18 + 9, wy * 0.18, 3)) * 0.6);
		}
		const shade = inLid ? 1.15 : 0.85 - 0.25 * ((wy - bodyTop) / (ch.y - bodyTop));
		layer.put(i, scale(c, shade), 1, inLid ? 0.8 : 0.3, 0.05);
	});
}
