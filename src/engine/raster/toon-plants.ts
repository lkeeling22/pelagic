import type { Plant } from "../plants.ts";
import { lin } from "./color.ts";
import type { RGB } from "./color.ts";
import type { Frame } from "./frame.ts";
import { hash3, smoothstep } from "./noise.ts";
import { bands, inkOf, mixInto } from "./toon.ts";

/**
 * Cartoon seaweed following each plant's simulated stem, so currents, waves and blasts
 * visibly push it around: ruffled kelp ribbons with a pale midrib, leafy stalks with pairs
 * of leaves, and clumps of seagrass blades.
 */

const KELP: RGB[] = [lin("#3cbf5c"), lin("#2fae6e"), lin("#58c94a")];
const KELP_RIB = lin("#a8f08a");
const STALK = lin("#7c9a2a");
const LEAF: RGB[] = [lin("#b9d43a"), lin("#9fd04a"), lin("#d1cf3a")];
const GRASS: RGB[] = [lin("#2aa88a"), lin("#3aa86a"), lin("#2a9aa0")];

const c: RGB = [0, 0, 0];
const xs = new Float64Array(64);
const ys = new Float64Array(64);

export function drawToonPlant(f: Frame, p: Plant, z: number): void {
	const n = p.x.length;
	let minX = Infinity;
	let maxX = -Infinity;
	let minY = Infinity;
	let maxY = -Infinity;
	for (let i = 0; i < n; i++) {
		minX = Math.min(minX, p.x[i]);
		maxX = Math.max(maxX, p.x[i]);
		minY = Math.min(minY, p.y[i]);
		maxY = Math.max(maxY, p.y[i]);
	}
	const pad = 16 * z + p.span;
	if (!f.overlaps(minX - pad, minY - pad, maxX + pad, maxY + pad)) return;
	const ink = Math.max(0.8, 1.05 * Math.sqrt(z));
	if (p.kind === "kelp") kelp(f, p, z, ink);
	else if (p.kind === "weed" || p.kind === "fan") leafy(f, p, z, ink);
	else grass(f, p, z, ink);
}

/** A ruffled ribbon: wider in the middle, wavy-edged, with a pale rib down the centre. */
function kelp(f: Frame, p: Plant, z: number, ink: number): void {
	const n = p.x.length;
	const base = KELP[p.color % KELP.length];
	const W = 7.5 * z;
	const pixel = 1 / f.s;
	for (let i = 0; i < n; i++) {
		xs[i] = p.x[i];
		ys[i] = p.y[i];
	}
	f.stroke(xs, ys, n, W * 1.25, W * 1.25, (px, py, d, along) => {
		const dist = d + W * 1.25;
		const ruffle = 1 + 0.16 * Math.sin(along * 38 + p.phase * 3);
		const half = W * Math.sin(Math.PI * Math.min(1, 0.12 + along * 0.95)) * ruffle * (along > 0.92 ? (1 - along) / 0.08 : 1);
		const dd = dist - Math.max(0.6, half);
		if (dd > pixel * 0.5) return;
		const across = dist / Math.max(half, 0.5);
		mixInto(c, base, KELP_RIB, smoothstep(0.22, 0.05, across) * 0.75);
		const k = bands(0.75 - across * 0.4);
		put(f, px, py, c, k, dd, ink, pixel);
	});
}

/** A thin stalk with pairs of rounded leaves angled upward along it. */
function leafy(f: Frame, p: Plant, z: number, ink: number): void {
	const n = p.x.length;
	const leafC = LEAF[p.color % LEAF.length];
	const pixel = 1 / f.s;
	for (let i = 0; i < n; i++) {
		xs[i] = p.x[i];
		ys[i] = p.y[i];
	}
	f.stroke(xs, ys, n, 1.4 * z, 0.8 * z, (px, py, d) => put(f, px, py, STALK, 1, d, ink * 0.7, pixel));
	// Leaves come in pairs every segment, shrinking toward the tip.
	for (let i = 1; i < n; i++) {
		const along = i / (n - 1);
		const tx = p.x[i] - p.x[i - 1];
		const ty = p.y[i] - p.y[i - 1];
		const tl = Math.hypot(tx, ty) || 1;
		const len = (7.5 - 3.5 * along) * z;
		const wid = len * 0.42;
		for (const side of [-1, 1]) {
			if (i === n - 1 && side === 1) continue;
			// Each leaf points out to its side and up along the stalk.
			const ax = (tx / tl) * 0.75 + (-ty / tl) * side * 0.85;
			const ay = (ty / tl) * 0.75 + (tx / tl) * side * 0.85;
			const al = Math.hypot(ax, ay);
			const ux = ax / al;
			const uy = ay / al;
			const cx = p.x[i] + ux * len * 0.55;
			const cy = p.y[i] + uy * len * 0.55;
			const flutter = Math.sin(p.phase + i * 1.3) * 0.1;
			const vx = -uy + ux * flutter;
			const vy = ux + uy * flutter;
			f.each(cx - len, cy - len, cx + len, cy + len, (px, py, wx, wy) => {
				const lx = (wx - cx) * ux + (wy - cy) * uy;
				const ly = (wx - cx) * vx + (wy - cy) * vy;
				// A leaf: rounded, pointed at the tip.
				const tip = lx > 0 ? 1 - 0.45 * (lx / (len * 0.55)) : 1;
				const r = Math.hypot(lx / (len * 0.55), ly / (wid * Math.max(0.2, tip)));
				const dd = (r - 1) * wid * 0.8;
				if (dd > pixel * 0.5) return;
				const vein = Math.abs(ly) < 0.35 * z && lx > -len * 0.4 ? 0.82 : 1;
				put(f, px, py, leafC, bands(0.75 - (ly / wid) * 0.25 * side) * vein, dd, ink * 0.75, pixel);
			});
		}
	}
}

/** A clump of grass blades fanning out from one root, each following the stem with its own lean and wave. */
function grass(f: Frame, p: Plant, z: number, ink: number): void {
	const n = p.x.length;
	const base = GRASS[p.color % GRASS.length];
	const blades = 4 + (p.color % 3);
	const pixel = 1 / f.s;
	for (let b = 0; b < blades; b++) {
		const h = hash3(p.color, b, 21);
		const lean = (b / (blades - 1) - 0.5) * 2;
		const scale = 0.6 + 0.45 * hash3(p.color, b, 22);
		const root = (b - (blades - 1) / 2) * 1.6 * z;
		for (let i = 0; i < n; i++) {
			const t = i / (n - 1);
			const wave = Math.sin(t * 4 + p.phase + b * 1.7) * 2.2 * z * t;
			xs[i] = p.x[0] + root + (p.x[i] - p.x[0]) * scale + lean * t * t * 9 * z + wave;
			ys[i] = p.y[0] + (p.y[i] - p.y[0]) * scale * (0.75 + 0.3 * h);
		}
		mixInto(c, base, base, 0);
		const tint = 0.85 + 0.3 * h;
		f.stroke(xs, ys, n, 2.1 * z, 0.35 * z, (px, py, d, along) => {
			const k = bands(0.55 + along * 0.35) * tint;
			put(f, px, py, c, k, d, ink * 0.75, pixel);
		});
	}
}

const tmp: RGB = [0, 0, 0];

function put(f: Frame, px: number, py: number, fill: RGB, k: number, d: number, ink: number, pixel: number): void {
	const t = smoothstep(-ink - pixel * 0.5, -ink + pixel * 0.5, d);
	tmp[0] = fill[0] * k;
	tmp[1] = fill[1] * k;
	tmp[2] = fill[2] * k;
	if (t > 0) mixInto(tmp, tmp, inkOf(fill), t);
	f.put(px, py, tmp, f.cover(d), 0.06);
}
