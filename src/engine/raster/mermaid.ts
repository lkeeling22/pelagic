import type { Mermaid } from "../creatures.ts";
import { lin, mix, scale } from "./color.ts";
import type { RGB } from "./color.ts";
import type { Frame } from "./frame.ts";
import { diffuse } from "./layer.ts";
import { fbm, hash3, noise, smoothstep } from "./noise.ts";

const SKIN = lin("#d39a7a");
const SKIN_SHADE = lin("#9a5e48");
const HAIR = lin("#6e2a14");
const HAIR_LIGHT = lin("#b5552a");
const TAIL_A = lin("#167a74");
const TAIL_B = lin("#2f4fa8");
const FIN = lin("#5fc4b4");
const WRAP = lin("#d7c1a0");
const EYE = lin("#22160f");

/** Points along her centreline, from the top of her head (u = 0) to the tail fin (u = 1). */
const N = 41;
const xs = new Float64Array(N);
const ys = new Float64Array(N);

/**
 * Lays out her spine for this moment: a dolphin kick that starts at the hips and grows
 * toward the tail, tilted with the way she is rising or sinking.
 */
function spine(m: Mermaid): void {
	const L = m.length;
	const pitch = Math.max(-0.35, Math.min(0.35, Math.atan2(m.vy, Math.abs(m.vx) + 8)));
	const cp = Math.cos(pitch);
	const sp = Math.sin(pitch);
	const kick = (m.darting > 0 ? 0.09 : 0.065) * L;
	for (let k = 0; k < N; k++) {
		const u = k / (N - 1);
		const lx = (0.5 - u) * L;
		const amp = Math.pow(smoothstep(0.3, 1, u), 1.3);
		const ly = kick * amp * Math.sin(m.phase - u * 5.2) + L * 0.01 * Math.sin(m.phase * 0.5) * (1 - u);
		xs[k] = m.x + m.dir * (lx * cp - ly * sp);
		ys[k] = m.y + lx * sp + ly * cp;
	}
}

const at = (u: number) => Math.round(u * (N - 1));

/** The spine point and its y at fraction `along` of the stretch k0..k1. */
function spineY(k0: number, k1: number, along: number): number {
	const f = k0 + along * (k1 - k0);
	const i = Math.min(k1 - 1, Math.floor(f));
	return ys[i] + (ys[i + 1] - ys[i]) * (f - i);
}

/**
 * Draws one stretch of her body as a rounded, tapering tube, shaded like a cylinder lit
 * from above. fn returns the surface colour for a point (along 0..1, across -1 top to +1 bottom).
 */
function tube(f: Frame, k0: number, k1: number, r0: number, r1: number, fn: (along: number, v: number, wx: number, wy: number) => RGB, alpha = 1): void {
	f.stroke(xs.subarray(k0, k1 + 1), ys.subarray(k0, k1 + 1), k1 - k0 + 1, r0, r1, (px, py, d, along) => {
		const wx = f.wx(px);
		const wy = f.wy(py);
		const r = r0 + (r1 - r0) * along;
		const v = Math.max(-1, Math.min(1, (wy - spineY(k0, k1, along)) / Math.max(0.5, r)));
		const light = 0.35 + 0.9 * diffuse(0, v * 0.85);
		f.put(px, py, scale(fn(along, v, wx, wy), light), f.cover(d) * alpha, 0.04);
	});
}

export function drawMermaid(f: Frame, m: Mermaid, time: number): void {
	const L = m.length;
	if (!f.overlaps(m.x - L * 0.75, m.y - L * 0.45, m.x + L * 0.75, m.y + L * 0.45)) return;
	spine(m);
	const head = at(0.06);
	const neck = at(0.13);
	const waist = at(0.36);
	const hips = at(0.47);
	const end = at(0.89);

	fluke(f, m, end);

	// The tail: shimmering scales from blue-green to violet-blue, a metallic sheen along the top.
	const tailColour = (start: number, span: number) => (along: number, v: number, wx: number, wy: number): RGB => {
		const u = start + along * span;
		let c = mix(TAIL_A, TAIL_B, smoothstep(0.45, 0.95, u) * 0.8 + 0.15 * noise(wx * 0.15, wy * 0.15));
		const row = Math.floor(u * L * 0.55);
		const cell = (u * L * 0.55 - row) * 2 - 1;
		const off = row % 2 ? 0.5 : 0;
		const across = v * 3 + off;
		const edge = Math.abs(cell) + Math.abs(across - Math.round(across)) * 1.2;
		c = scale(c, 0.8 + 0.35 * smoothstep(1.1, 0.4, edge));
		const sheen = Math.exp(-(((v + 0.35) / 0.25) ** 2)) * (0.6 + 0.4 * Math.sin(u * 30 + time * 2));
		return mix(c, [0.75, 0.95, 0.9], sheen * 0.35);
	};
	tube(f, hips, end, L * 0.07, L * 0.018, tailColour(0.47, 0.42));

	// Torso: skin, with a wrap of sea-silk across the chest.
	tube(f, neck, waist, L * 0.068, L * 0.054, (along, v, wx, wy) => {
		const c = mix(SKIN, SKIN_SHADE, smoothstep(-0.2, 1, v) * 0.45);
		const chest = along > 0.18 && along < 0.5;
		return chest ? scale(WRAP, 0.8 + 0.25 * fbm(wx * 0.4, wy * 0.4, 2)) : c;
	});
	// Where the scales begin: a soft, irregular line just below the waist.
	tube(f, waist, hips, L * 0.056, L * 0.07, (along, v, wx, wy) => {
		const scaleLine = 0.25 + 0.12 * Math.sin(v * 7 + 1.3);
		return along < scaleLine ? mix(SKIN, SKIN_SHADE, 0.25) : tailColour(0.36, 0.11)(along, v, wx, wy);
	});

	// Her near arm, held along her side as she glides.
	const sx = xs[at(0.16)];
	const sy = ys[at(0.16)] + L * 0.016;
	const hx = xs[at(0.39)];
	const hy = ys[at(0.39)] + L * 0.042;
	const ax = [sx, (sx + hx) / 2, hx];
	const ay = [sy, (sy + hy) / 2 + L * 0.012, hy];
	f.stroke(ax, ay, 3, L * 0.023, L * 0.015, (px, py, d, along) => {
		const v = (f.wy(py) - (sy + (hy - sy) * along)) / (L * 0.02);
		const light = 0.4 + 0.85 * diffuse(0, Math.max(-1, Math.min(1, v)) * 0.8);
		f.put(px, py, scale(mix(SKIN, SKIN_SHADE, 0.15), light), f.cover(d), 0.04);
	});

	// Head in profile.
	const hdx = xs[head];
	const hdy = ys[head];
	const rx = L * 0.075;
	const ry = L * 0.068;
	f.each(hdx - rx * 1.3, hdy - ry - 1, hdx + rx * 1.3, hdy + ry * 1.3, (px, py, wx, wy) => {
		const lx = ((wx - hdx) * m.dir) / rx;
		const ly = (wy - hdy) / ry;
		// The skull, a little narrower toward the jaw, then the face in profile: brow, nose,
		// lips and chin along the front edge.
		let d = Math.hypot(lx, ly * (ly > 0 ? 1 + 0.3 * Math.max(0, -lx) : 1)) - 1;
		if (lx > 0.4 && ly > -0.35 && ly < 0.95) {
			const nose = 0.2 * Math.exp(-(((ly - 0.18) / 0.13) ** 2));
			const lips = 0.07 * Math.exp(-(((ly - 0.5) / 0.08) ** 2));
			const chin = 0.1 * Math.exp(-(((ly - 0.75) / 0.12) ** 2));
			const front = 0.98 - 0.25 * Math.max(0, ly - 0.55) + nose + lips + chin;
			d = Math.min(d, lx - front);
			if (ly > 0.85) d = Math.max(d, (ly - 0.95) * 2);
		}
		if (d > 0.1) return;
		const light = 0.4 + 0.85 * diffuse(lx * 0.5, ly * 0.8);
		let c = scale(mix(SKIN, SKIN_SHADE, smoothstep(0.4, 1.1, ly) * 0.5), light);
		// Eye and brow, looking ahead.
		const ex = lx - 0.58;
		const ey = ly + 0.05;
		if (Math.hypot(ex * 1.4, ey * 2) < 0.16) c = EYE;
		else if (Math.abs(ey + 0.17) < 0.04 && Math.abs(ex) < 0.16) c = scale(HAIR, 0.8);
		f.put(px, py, c, f.cover(d * rx), 0.04);
	});

	hair(f, m, hdx, hdy, rx, ry, time);
}

/** Long hair: a cap over the back of her head, and strands streaming behind her. */
function hair(f: Frame, m: Mermaid, hx: number, hy: number, rx: number, ry: number, time: number): void {
	const L = m.length;
	// Cap.
	f.each(hx - rx - 1.5, hy - ry - 1.5, hx + rx + 1.5, hy + ry, (px, py, wx, wy) => {
		const lx = ((wx - hx) * m.dir) / rx;
		const ly = (wy - hy) / ry;
		const d = Math.hypot(lx * 0.95, ly) - 1.08;
		if (d > 0.05 || lx > 0.35 - ly * 0.4 || ly > 0.35) return;
		const strand = 0.75 + 0.3 * Math.sin(lx * 14 + ly * 9);
		f.put(px, py, scale(mix(HAIR, HAIR_LIGHT, smoothstep(0.2, -1, ly) * 0.6), strand * (0.45 + 0.7 * diffuse(lx * 0.4, ly * 0.8))), f.cover(d * rx), 0.04);
	});
	// Strands, trailing in the water and rippling with each kick.
	const n = 9;
	const sxs = new Float64Array(10);
	const sys = new Float64Array(10);
	for (let s = 0; s < n; s++) {
		const len = L * (0.3 + 0.12 * hash3(s, 3, 7)) * (m.darting > 0 ? 1.1 : 1);
		const root = (s / (n - 1) - 0.5) * ry * 1.4;
		for (let k = 0; k < 10; k++) {
			const t = k / 9;
			const back = -0.3 * rx + -t * len;
			const wave = Math.sin(time * 2.2 + m.phase * 0.4 - t * 4 + s * 0.7) * L * 0.025 * t;
			sxs[k] = hx + m.dir * back;
			sys[k] = hy + root * (1 - t * 0.4) + t * L * 0.03 + wave;
		}
		const c = mix(HAIR, HAIR_LIGHT, hash3(s, 9, 2) * 0.5);
		f.stroke(sxs, sys, 10, L * 0.017, L * 0.004, (px, py, d, along) => {
			const sheen = 0.7 + 0.45 * Math.max(0, Math.sin(along * 12 + s));
			f.put(px, py, scale(c, sheen), f.cover(d) * (0.95 - along * 0.35), 0.04);
		});
	}
}

/** The tail fin: two broad, translucent lobes with fine rays, swept back from the tail's end. */
function fluke(f: Frame, m: Mermaid, end: number): void {
	const L = m.length;
	const tx = xs[end];
	const ty = ys[end];
	const dx = xs[end] - xs[end - 2];
	const dy = ys[end] - ys[end - 2];
	const len = Math.hypot(dx, dy) || 1;
	const ux = dx / len;
	const uy = dy / len;
	const reach = L * 0.16;
	f.each(tx - reach, ty - reach, tx + reach, ty + reach, (px, py, wx, wy) => {
		const a = (wx - tx) * ux + (wy - ty) * uy;
		const b = -(wx - tx) * uy + (wy - ty) * ux;
		if (a < -L * 0.01) return;
		const span = L * 0.13;
		const sb = Math.abs(b) / span;
		if (sb > 1) return;
		// Leading edge sweeps back; trailing edge is a shallow crescent.
		const lead = sb * sb * L * 0.05;
		const trail = L * 0.03 + L * 0.075 * Math.pow(sb, 0.8) - L * 0.035 * (1 - sb);
		if (a < lead - L * 0.01 || a > trail + lead) return;
		const d = Math.min(a - lead, trail + lead - a, (1 - sb) * span);
		const rays = 0.75 + 0.25 * Math.cos(Math.atan2(b, a + L * 0.02) * 26);
		const c = scale(mix(FIN, TAIL_B, 0.3 * (1 - sb)), rays);
		f.put(px, py, c, Math.min(1, d * f.s + 0.3) * (0.82 - 0.3 * sb), 0.05);
	});
}
