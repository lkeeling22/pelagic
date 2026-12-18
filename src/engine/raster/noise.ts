import { mulberry32 } from "../random.ts";

const SIZE = 256;
const MASK = SIZE - 1;
const GRID = new Float32Array(SIZE * SIZE);
{
	const r = mulberry32(1234);
	for (let i = 0; i < GRID.length; i++) GRID[i] = r();
}

/** A repeatable pseudo-random value in [0, 1) for integer cell (x, y, z). */
export function hash3(x: number, y: number, z = 0): number {
	let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(z | 0, 2147483647);
	h = Math.imul(h ^ (h >>> 13), 1274126177);
	return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smooth value noise in [0, 1], tiling every 256 units. */
export function noise(x: number, y: number): number {
	const xf = Math.floor(x);
	const yf = Math.floor(y);
	let tx = x - xf;
	let ty = y - yf;
	tx = tx * tx * (3 - 2 * tx);
	ty = ty * ty * (3 - 2 * ty);
	const x0 = xf & MASK;
	const y0 = yf & MASK;
	const x1 = (x0 + 1) & MASK;
	const y1 = (y0 + 1) & MASK;
	const a = GRID[y0 * SIZE + x0];
	const b = GRID[y0 * SIZE + x1];
	const c = GRID[y1 * SIZE + x0];
	const d = GRID[y1 * SIZE + x1];
	return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
}

/** Fractal noise: `octaves` layers of noise, each twice as fine and half as strong. In [0, 1]. */
export function fbm(x: number, y: number, octaves = 4): number {
	let sum = 0;
	let amp = 0.5;
	let norm = 0;
	for (let o = 0; o < octaves; o++) {
		sum += noise(x, y) * amp;
		norm += amp;
		amp *= 0.5;
		// Rotate a little between octaves so the grid doesn't show.
		const nx = x * 1.6 + y * 1.2 + 17.3;
		y = y * 1.6 - x * 1.2 + 31.7;
		x = nx;
	}
	return sum / norm;
}

export function smoothstep(a: number, b: number, x: number): number {
	const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
	return t * t * (3 - 2 * t);
}
