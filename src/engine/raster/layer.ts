import type { RGB } from "./color.ts";

/** Sunlight direction in screen space: x right, y down, z toward the viewer. */
export const LIGHT = (() => {
	const v = [0.35, -0.82, 0.45];
	const n = Math.hypot(v[0], v[1], v[2]);
	return [v[0] / n, v[1] / n, v[2] / n] as const;
})();

/** Lambert lighting for a surface normal (nx, ny); nz is filled in to make it unit length. */
export function diffuse(nx: number, ny: number): number {
	const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
	return Math.max(0, nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2]);
}

/**
 * One key's window into the world, as a stack of per-pixel buffers. `res` pixels across a
 * 72-world-px key, so drawing code works in world coordinates and stays seamless.
 */
export class Layer {
	readonly res: number;
	/** Pixels per world px. */
	readonly s: number;
	readonly x0: number;
	readonly y0: number;
	readonly r: Float32Array;
	readonly g: Float32Array;
	readonly b: Float32Array;
	/** Coverage, 0..1. */
	readonly a: Float32Array;
	/** How much caustic light the surface catches (upward-facing = 1). */
	readonly caus: Float32Array;
	/** Extra distance into the haze: 0 for things up close, 1 for far background. */
	readonly fogd: Float32Array;

	constructor(res: number, x0: number, y0: number, tile: number) {
		this.res = res;
		this.s = res / tile;
		this.x0 = x0;
		this.y0 = y0;
		const n = res * res;
		this.r = new Float32Array(n);
		this.g = new Float32Array(n);
		this.b = new Float32Array(n);
		this.a = new Float32Array(n);
		this.caus = new Float32Array(n);
		this.fogd = new Float32Array(n);
	}

	/** World coordinate of a pixel centre. */
	wx(px: number): number {
		return this.x0 + (px + 0.5) / this.s;
	}
	wy(py: number): number {
		return this.y0 + (py + 0.5) / this.s;
	}

	/** Calls fn for every pixel whose centre lies in the world rectangle. */
	each(wx0: number, wy0: number, wx1: number, wy1: number, fn: (i: number, wx: number, wy: number) => void): void {
		const px0 = Math.max(0, Math.floor((wx0 - this.x0) * this.s));
		const py0 = Math.max(0, Math.floor((wy0 - this.y0) * this.s));
		const px1 = Math.min(this.res - 1, Math.ceil((wx1 - this.x0) * this.s));
		const py1 = Math.min(this.res - 1, Math.ceil((wy1 - this.y0) * this.s));
		for (let py = py0; py <= py1; py++) {
			const wy = this.y0 + (py + 0.5) / this.s;
			for (let px = px0; px <= px1; px++) fn(py * this.res + px, this.x0 + (px + 0.5) / this.s, wy);
		}
	}

	/** Paints colour c over pixel i with coverage alpha. */
	put(i: number, c: RGB | readonly number[], alpha: number, caus: number, fogd: number): void {
		if (alpha <= 0) return;
		if (alpha > 1) alpha = 1;
		const k = 1 - alpha;
		this.r[i] = this.r[i] * k + c[0] * alpha;
		this.g[i] = this.g[i] * k + c[1] * alpha;
		this.b[i] = this.b[i] * k + c[2] * alpha;
		this.a[i] = this.a[i] * k + alpha;
		this.caus[i] = this.caus[i] * k + caus * alpha;
		this.fogd[i] = this.fogd[i] * k + fogd * alpha;
	}

	/** Darkens what is already there, for soft contact shadows. */
	shade(i: number, amount: number): void {
		const k = 1 - amount;
		this.r[i] *= k;
		this.g[i] *= k;
		this.b[i] *= k;
	}

	/** Pixel coverage from a signed distance in world px (negative inside). */
	cover(d: number): number {
		const v = 0.5 - d * this.s;
		return v <= 0 ? 0 : v >= 1 ? 1 : v;
	}
}

/** Distance from (px, py) to segment a→b, and how far along it (0..1) the closest point is. */
export function segment(px: number, py: number, ax: number, ay: number, bx: number, by: number): [number, number] {
	const dx = bx - ax;
	const dy = by - ay;
	const len2 = dx * dx + dy * dy || 1e-9;
	let t = ((px - ax) * dx + (py - ay) * dy) / len2;
	t = t < 0 ? 0 : t > 1 ? 1 : t;
	const cx = ax + dx * t - px;
	const cy = ay + dy * t - py;
	return [Math.sqrt(cx * cx + cy * cy), t];
}
