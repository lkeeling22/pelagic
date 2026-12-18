import type { RGB } from "./color.ts";
import type { LinLook } from "./palette.ts";

/**
 * The image of one key being drawn this frame, in linear light, plus per-row water optics
 * and the surface height above each pixel column. `put` shades a lit colour as it would
 * look at that spot: dimmed and tinted by the water above it and veiled by haze, or in air
 * if it pokes above the surface.
 */
export class Frame {
	readonly res: number;
	readonly s: number;
	readonly x0: number;
	readonly y0: number;
	/** When set, put() records here how much of each pixel it has covered (for pixelate()). */
	coverage: Float32Array | undefined;
	readonly r: Float32Array;
	readonly g: Float32Array;
	readonly b: Float32Array;
	/** World y of the water surface above each pixel column. */
	readonly surf: Float32Array;
	/** Per row: light reaching that depth (rgb), and the colour of the water's haze there. */
	readonly light: Float32Array;
	readonly fog: Float32Array;
	/** Per row: depth below the mean surface, world px (negative above). */
	readonly depth: Float32Array;
	look!: LinLook;
	time = 0;
	/** Scratch for stroke(): nearest signed distance and position along the line, per pixel. */
	private readonly strokeDist: Float32Array;
	private readonly strokeAlong: Float32Array;

	constructor(res: number, x0: number, y0: number, tile: number) {
		this.res = res;
		this.s = res / tile;
		this.x0 = x0;
		this.y0 = y0;
		const n = res * res;
		this.r = new Float32Array(n);
		this.g = new Float32Array(n);
		this.b = new Float32Array(n);
		this.surf = new Float32Array(res);
		this.light = new Float32Array(res * 3);
		this.fog = new Float32Array(res * 3);
		this.depth = new Float32Array(res);
		this.strokeDist = new Float32Array(n).fill(Infinity);
		this.strokeAlong = new Float32Array(n);
	}

	/**
	 * Draws a tapered polyline (radius r0 at the start to r1 at the end). Each segment is
	 * stamped over its own small box, keeping the nearest distance per pixel, then fn shades
	 * every covered pixel with its signed distance and position along the line (0..1).
	 */
	stroke(xs: ArrayLike<number>, ys: ArrayLike<number>, count: number, r0: number, r1: number, fn: (px: number, py: number, d: number, along: number) => void): void {
		const dist = this.strokeDist;
		const al = this.strokeAlong;
		const s = this.s;
		const res = this.res;
		const pad = Math.max(r0, r1) + 1 / s;
		let bx0 = res;
		let by0 = res;
		let bx1 = -1;
		let by1 = -1;
		for (let k = 1; k < count; k++) {
			const ax = xs[k - 1];
			const ay = ys[k - 1];
			const dx = xs[k] - ax;
			const dy = ys[k] - ay;
			const len2 = dx * dx + dy * dy || 1e-9;
			const px0 = Math.max(0, Math.floor((Math.min(ax, xs[k]) - pad - this.x0) * s));
			const py0 = Math.max(0, Math.floor((Math.min(ay, ys[k]) - pad - this.y0) * s));
			const px1 = Math.min(res - 1, Math.ceil((Math.max(ax, xs[k]) + pad - this.x0) * s));
			const py1 = Math.min(res - 1, Math.ceil((Math.max(ay, ys[k]) + pad - this.y0) * s));
			if (px0 > px1 || py0 > py1) continue;
			if (px0 < bx0) bx0 = px0;
			if (py0 < by0) by0 = py0;
			if (px1 > bx1) bx1 = px1;
			if (py1 > by1) by1 = py1;
			for (let py = py0; py <= py1; py++) {
				const wy = this.y0 + (py + 0.5) / s;
				for (let px = px0; px <= px1; px++) {
					const wx = this.x0 + (px + 0.5) / s;
					let t = ((wx - ax) * dx + (wy - ay) * dy) / len2;
					t = t < 0 ? 0 : t > 1 ? 1 : t;
					const cx = ax + dx * t - wx;
					const cy = ay + dy * t - wy;
					const pos = (k - 1 + t) / (count - 1);
					const d = Math.sqrt(cx * cx + cy * cy) - (r0 + (r1 - r0) * pos);
					const i = py * res + px;
					if (d < dist[i]) {
						dist[i] = d;
						al[i] = pos;
					}
				}
			}
		}
		for (let py = by0; py <= by1; py++) {
			for (let px = bx0; px <= bx1; px++) {
				const i = py * res + px;
				const d = dist[i];
				if (d === Infinity) continue;
				dist[i] = Infinity;
				if (d < 0.5 / s) fn(px, py, d, al[i]);
			}
		}
	}

	wx(px: number): number {
		return this.x0 + (px + 0.5) / this.s;
	}
	wy(py: number): number {
		return this.y0 + (py + 0.5) / this.s;
	}

	/** Fills the per-row optics for a mean surface at meanY. */
	prepare(look: LinLook, meanY: number, time: number): void {
		this.look = look;
		this.time = time;
		for (let py = 0; py < this.res; py++) {
			const d = Math.max(0, this.wy(py) - meanY);
			this.depth[py] = this.wy(py) - meanY;
			const fogK = Math.exp(-d / look.fogDepth);
			for (let c = 0; c < 3; c++) {
				this.light[py * 3 + c] = look.sun[c] * look.sunlight * Math.exp(-look.absorb[c] * d) + look.ambient[c];
				this.fog[py * 3 + c] = look.waterDeep[c] + (look.waterTop[c] - look.waterDeep[c]) * fogK;
			}
		}
	}

	underwater(px: number, py: number): boolean {
		return this.wy(py) > this.surf[px];
	}

	/**
	 * Paints albedo colour c (already lit by the sun's angle) over pixel (px, py) with
	 * coverage alpha. fogd: 0 close to the glass, 1 far away. emit: light the object gives
	 * off itself, which the water doesn't darken.
	 */
	put(px: number, py: number, c: RGB | readonly number[], alpha: number, fogd = 0.1, emit?: RGB | readonly number[]): void {
		if (alpha <= 0) return;
		if (alpha > 1) alpha = 1;
		const i = py * this.res + px;
		const look = this.look;
		let r: number;
		let g: number;
		let b: number;
		if (this.underwater(px, py)) {
			const L = py * 3;
			const f = Math.min(0.97, look.turbidity * (0.55 + fogd) + fogd * 0.75);
			r = c[0] * this.light[L] * (1 - f) + this.fog[L] * f;
			g = c[1] * this.light[L + 1] * (1 - f) + this.fog[L + 1] * f;
			b = c[2] * this.light[L + 2] * (1 - f) + this.fog[L + 2] * f;
		} else {
			const sun = look.night ? 0.12 : 1.15;
			const f = fogd * 0.35;
			r = c[0] * (look.sun[0] * sun + look.skyZenith[0] * 0.3) * (1 - f) + look.skyHorizon[0] * f;
			g = c[1] * (look.sun[1] * sun + look.skyZenith[1] * 0.3) * (1 - f) + look.skyHorizon[1] * f;
			b = c[2] * (look.sun[2] * sun + look.skyZenith[2] * 0.3) * (1 - f) + look.skyHorizon[2] * f;
		}
		if (emit) {
			r += emit[0];
			g += emit[1];
			b += emit[2];
		}
		const k = 1 - alpha;
		if (this.coverage) this.coverage[i] = 1 - (1 - this.coverage[i]) * k;
		this.r[i] = this.r[i] * k + r * alpha;
		this.g[i] = this.g[i] * k + g * alpha;
		this.b[i] = this.b[i] * k + b * alpha;
	}

	/** Adds light (glints, glows) without covering what's there. */
	add(px: number, py: number, c: RGB | readonly number[], amount: number): void {
		const i = py * this.res + px;
		this.r[i] += c[0] * amount;
		this.g[i] += c[1] * amount;
		this.b[i] += c[2] * amount;
	}

	/** Visits pixels whose centres fall inside a world rectangle. */
	each(wx0: number, wy0: number, wx1: number, wy1: number, fn: (px: number, py: number, wx: number, wy: number) => void): void {
		const px0 = Math.max(0, Math.floor((wx0 - this.x0) * this.s));
		const py0 = Math.max(0, Math.floor((wy0 - this.y0) * this.s));
		const px1 = Math.min(this.res - 1, Math.ceil((wx1 - this.x0) * this.s));
		const py1 = Math.min(this.res - 1, Math.ceil((wy1 - this.y0) * this.s));
		for (let py = py0; py <= py1; py++) {
			const wy = this.y0 + (py + 0.5) / this.s;
			for (let px = px0; px <= px1; px++) fn(px, py, this.x0 + (px + 0.5) / this.s, wy);
		}
	}

	/** True if the world rectangle overlaps this key at all. */
	overlaps(wx0: number, wy0: number, wx1: number, wy1: number): boolean {
		const size = this.res / this.s;
		return wx1 >= this.x0 && wx0 <= this.x0 + size && wy1 >= this.y0 && wy0 <= this.y0 + size;
	}

	cover(d: number): number {
		const v = 0.5 - d * this.s;
		return v <= 0 ? 0 : v >= 1 ? 1 : v;
	}
}
