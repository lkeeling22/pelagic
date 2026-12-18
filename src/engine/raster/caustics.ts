import { mulberry32 } from "../random.ts";

/** Caustics tile size in texels; one texel is one world px. */
export const CAUSTIC_SIZE = 128;
const MASK = CAUSTIC_SIZE - 1;
const FRAMES = 32;
/** Seconds for the pattern to loop. */
const LOOP = 4;
const CELLS = 8;

/**
 * Animated caustics: the bright, wobbling web of light that a rippled surface focuses onto
 * the seabed. Each frame is a Voronoi edge pattern whose points circle slowly, so the web
 * flows and reforms. Frames tile seamlessly and loop, so they are computed once at start.
 */
const frames: Float32Array[] = [];
{
	const r = mulberry32(99);
	const cell = CAUSTIC_SIZE / CELLS;
	const base: { x: number; y: number; radius: number; phase: number; speed: number }[] = [];
	for (let i = 0; i < CELLS * CELLS; i++) {
		base.push({
			x: ((i % CELLS) + 0.2 + r() * 0.6) * cell,
			y: (Math.floor(i / CELLS) + 0.2 + r() * 0.6) * cell,
			radius: cell * (0.15 + r() * 0.2),
			phase: r(),
			speed: r() < 0.5 ? 1 : 2,
		});
	}
	for (let f = 0; f < FRAMES; f++) {
		const t = f / FRAMES;
		const pts = base.map((p) => ({
			x: p.x + Math.cos(2 * Math.PI * (t * p.speed + p.phase)) * p.radius,
			y: p.y + Math.sin(2 * Math.PI * (t * p.speed + p.phase)) * p.radius,
		}));
		const out = new Float32Array(CAUSTIC_SIZE * CAUSTIC_SIZE);
		for (let y = 0; y < CAUSTIC_SIZE; y++) {
			for (let x = 0; x < CAUSTIC_SIZE; x++) {
				let f1 = Infinity;
				let f2 = Infinity;
				for (const p of pts) {
					// Nearest copy of the point across the tile's wrap-around.
					let dx = Math.abs(x - p.x);
					let dy = Math.abs(y - p.y);
					if (dx > CAUSTIC_SIZE / 2) dx = CAUSTIC_SIZE - dx;
					if (dy > CAUSTIC_SIZE / 2) dy = CAUSTIC_SIZE - dy;
					const d = Math.sqrt(dx * dx + dy * dy);
					if (d < f1) {
						f2 = f1;
						f1 = d;
					} else if (d < f2) f2 = d;
				}
				const edge = f2 - f1;
				out[y * CAUSTIC_SIZE + x] = Math.exp(-edge * 0.55) * 1.4;
			}
		}
		frames.push(out);
	}
}

/** The two layers blended for the moment last asked about, so per-pixel lookups are one read. */
const layerA = new Float32Array(CAUSTIC_SIZE * CAUSTIC_SIZE);
const layerB = new Float32Array(CAUSTIC_SIZE * CAUSTIC_SIZE);
let blendedAt = NaN;

function blend(out: Float32Array, t: number): void {
	const ft = (((t / LOOP) % 1) + 1) % 1;
	const fi = ft * FRAMES;
	const f0 = Math.floor(fi);
	const k = fi - f0;
	const a = frames[f0 % FRAMES];
	const b = frames[(f0 + 1) % FRAMES];
	for (let i = 0; i < out.length; i++) out[i] = a[i] + (b[i] - a[i]) * k;
}

/**
 * Caustic brightness (about 0..1.4) at world (x, y) and time t. Two layers at different
 * scales and speeds are multiplied, which gives the sharp, uneven look of real caustics.
 */
export function caustic(x: number, y: number, t: number): number {
	if (t !== blendedAt) {
		blend(layerA, t);
		blend(layerB, t * 0.77 + 1.3);
		blendedAt = t;
	}
	const a = layerA[((y | 0) & MASK) * CAUSTIC_SIZE + ((x | 0) & MASK)];
	const b = layerB[(((y * 0.63 + 17) | 0) & MASK) * CAUSTIC_SIZE + (((x * 0.63 + 41) | 0) & MASK)];
	return a * b * 1.6;
}
