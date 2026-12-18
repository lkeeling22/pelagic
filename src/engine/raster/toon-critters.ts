import type { Crab } from "../creatures.ts";
import type { Octopus, Turtle } from "../visitors.ts";
import { octopusSwimming } from "../visitors.ts";
import { lin } from "./color.ts";
import type { RGB } from "./color.ts";
import type { Frame } from "./frame.ts";
import { hash3, smoothstep } from "./noise.ts";
import { bands, inkOf, mixInto } from "./toon.ts";
import { pieceDistance } from "./toon-scenery.ts";

/** The cartoon crab, sea turtle and octopus, all animated from their simulated state (and pixelated where drawn). */

const WHITE: RGB = [1, 1, 1];
const PUPIL: RGB = lin("#101322");
const CRAB = lin("#ff5638");
const CRAB_LIGHT = lin("#ff9a6a");
const SHELL = lin("#4f9a4c");
const PLATE = lin("#79c063");
const PLATE_RIM = lin("#bfe38a");
const BELLY = lin("#efd98f");
const SKIN = lin("#8fd17a");
const OCTO = lin("#ff7a62");
const OCTO_SPOT = lin("#ffb39a");
const BLUSH = lin("#ff6f9a");

const tmp: RGB = [0, 0, 0];
const col: RGB = [0, 0, 0];

function ellipseD(x: number, y: number, cx: number, cy: number, rx: number, ry: number): number {
	return (Math.hypot((x - cx) / rx, (y - cy) / ry) - 1) * Math.min(rx, ry);
}

function capsuleD(x: number, y: number, ax: number, ay: number, bx: number, by: number, r0: number, r1 = r0): number {
	const dx = bx - ax;
	const dy = by - ay;
	const len2 = dx * dx + dy * dy || 1e-9;
	const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len2));
	return Math.hypot(ax + dx * t - x, ay + dy * t - y) - (r0 + (r1 - r0) * t);
}

/** A tapered limb worked out once a frame: its ends, radii, colour and box. */
type Limb = { ax: number; ay: number; bx: number; by: number; r0: number; r1: number; fill: RGB; ink: number; light: number; x0: number; y0: number; x1: number; y1: number };
const limbs: Limb[] = [];
let limbCount = 0;

/**
 * The thinnest stroke to draw, world px: when the critters are to be pixelated, a whole
 * block, so outlines, legs and pupils survive being turned into pixel art.
 */
let minStroke = 0;
export function setMinStroke(worldPx: number): void {
	minStroke = worldPx;
}

function limb(ax: number, ay: number, bx: number, by: number, r0: number, r1: number, fill: RGB, ink: number, light: number): void {
	r0 = Math.max(r0, minStroke * 0.75);
	r1 = Math.max(r1, minStroke * 0.75);
	const L = (limbs[limbCount++] ??= { ax: 0, ay: 0, bx: 0, by: 0, r0: 0, r1: 0, fill, ink: 0, light: 0, x0: 0, y0: 0, x1: 0, y1: 0 });
	const r = Math.max(r0, r1) + 1;
	L.ax = ax;
	L.ay = ay;
	L.bx = bx;
	L.by = by;
	L.r0 = r0;
	L.r1 = r1;
	L.fill = fill;
	L.ink = ink;
	L.light = light;
	L.x0 = Math.min(ax, bx) - r;
	L.x1 = Math.max(ax, bx) + r;
	L.y0 = Math.min(ay, by) - r;
	L.y1 = Math.max(ay, by) + r;
}

/** Draws, at one pixel, every limb from index from up to (not including) to whose box holds it. */
function limbsAt(f: Frame, px: number, py: number, x: number, y: number, from: number, to: number): void {
	for (let i = from; i < to; i++) {
		const L = limbs[i];
		if (x < L.x0 || x > L.x1 || y < L.y0 || y > L.y1) continue;
		shape(f, px, py, L.fill, capsuleD(x, y, L.ax, L.ay, L.bx, L.by, L.r0, L.r1), L.ink, L.light);
	}
}

/** A shape with an ink outline, lit in cartoon bands. */
function shape(f: Frame, px: number, py: number, fill: RGB, d: number, ink: number, light = 0.75, alpha = 1, emit?: RGB): void {
	const pixel = 1 / f.s;
	ink = Math.max(ink, minStroke);
	if (d > pixel * 0.5) return;
	const k = bands(light);
	tmp[0] = fill[0] * k;
	tmp[1] = fill[1] * k;
	tmp[2] = fill[2] * k;
	const t = smoothstep(-ink - pixel * 0.5, -ink + pixel * 0.5, d);
	if (t > 0) mixInto(tmp, tmp, inkOf(fill), t);
	f.put(px, py, tmp, f.cover(d) * (t > 0.5 ? 1 : alpha), 0.05, emit);
}

/** A cartoon eye: white, a pupil looking toward (gx, gy) (a unit-ish direction), and a glint. */
function eye(f: Frame, px: number, py: number, x: number, y: number, cx: number, cy: number, r: number, gx: number, gy: number, ink: number, lid = 0, lidColor: RGB = WHITE): void {
	const d = Math.hypot(x - cx, y - cy) - r;
	if (d > 1 / f.s) return;
	shape(f, px, py, WHITE, d, ink * 0.8, 0.9);
	const pd = Math.hypot(x - cx - gx * r * 0.35, y - cy - gy * r * 0.35) - r * 0.55;
	if (pd < 1 / f.s) f.put(px, py, PUPIL, f.cover(pd), 0.05);
	const g = Math.hypot(x - cx - gx * r * 0.35 - r * 0.2, y - cy - gy * r * 0.35 + r * 0.22) - r * 0.17;
	if (g < 1 / f.s) f.put(px, py, WHITE, f.cover(g), 0.05);
	// A heavy eyelid for a sleepy or cheeky look.
	if (lid > 0 && y - cy < -r + 2 * r * lid && d < 0) shape(f, px, py, lidColor, Math.max(d, y - cy - (-r + 2 * r * lid)), ink * 0.8, 0.7);
}

// ---------------------------------------------------------------- Crab

export function drawToonCrab(f: Frame, c: Crab, time: number): void {
	const s = c.size;
	const bw = s * 0.5;
	const bh = s * 0.3;
	const reach = s * 1.3;
	if (!f.overlaps(c.x - reach, c.y - reach, c.x + reach, c.y + reach)) return;
	const ink = Math.max(0.8, s * 0.04);
	const moving = c.walking || c.scared > 0;
	// Claws snap now and then, and wildly when frightened.
	const snap = c.scared > 0 ? 0.5 + 0.5 * Math.sin(time * 22) : Math.max(0, Math.sin(time * 1.7 + c.x * 0.01)) ** 6;
	const bob = moving ? Math.abs(Math.sin(c.phase)) * s * 0.04 : 0;
	const cy = c.y - bob;
	const foot = c.y + bh + s * 0.28;
	const look = c.dir;
	// The limbs, worked out once: legs (three a side, stepping in turn), then arms with the
	// two halves of each pincer opening and closing, then the eye stalks.
	limbCount = 0;
	for (const side of [-1, 1]) {
		for (let k = 0; k < 3; k++) {
			const lift = moving ? Math.max(0, Math.sin(c.phase + k * 2.1 + (side > 0 ? Math.PI : 0))) * s * 0.12 : 0;
			const hx = c.x + side * bw * (0.55 + k * 0.17);
			const hy = cy + bh * 0.3;
			const kx = c.x + side * bw * (1.05 + k * 0.3);
			const ky = cy - bh * 0.15 + k * s * 0.03 - lift;
			const fx = c.x + side * bw * (1.15 + k * 0.38);
			const fy = foot - lift;
			limb(hx, hy, kx, ky, s * 0.055, s * 0.055, CRAB, ink * 0.8, 0.55);
			limb(kx, ky, fx, fy, s * 0.05, s * 0.025, CRAB, ink * 0.8, 0.55);
		}
	}
	const legs = limbCount;
	const open = 0.25 + snap * 0.45;
	for (const side of [-1, 1]) {
		const ex = c.x + side * bw * 1.25;
		const ey = cy - bh * 1.25;
		limb(c.x + side * bw * 0.8, cy - bh * 0.3, ex, ey, s * 0.07, s * 0.07, CRAB, ink * 0.8, 0.6);
		const clx = ex + side * s * 0.06;
		const cly = ey - s * 0.2;
		for (const half of [-1, 1]) {
			const a = -Math.PI / 2 + half * open * side * 0.9;
			limb(clx, cly + s * 0.05, clx + Math.cos(a) * s * 0.24, cly + Math.sin(a) * s * 0.24, s * 0.13, s * 0.04, half < 0 ? CRAB : CRAB_LIGHT, ink * 0.8, 0.8);
		}
	}
	for (const side of [-1, 1]) limb(c.x + side * bw * 0.3, cy - bh * 0.8, c.x + side * bw * 0.34, cy - bh * 1.55, s * 0.035, s * 0.035, CRAB, ink * 0.7, 0.6);
	const all = limbCount;
	f.each(c.x - reach, c.y - reach, c.x + reach, foot + 1, (px, py, x, y) => {
		limbsAt(f, px, py, x, y, 0, legs);
		limbsAt(f, px, py, x, y, legs, all);
		// The body: a wide rounded shell, lighter on top, with a smile.
		const bd = ellipseD(x, y, c.x, cy, bw, bh);
		if (bd < 1 / f.s) {
			const yn = (y - cy) / bh;
			mixInto(col, CRAB, CRAB_LIGHT, smoothstep(0.1, -0.8, yn) * 0.5);
			shape(f, px, py, col, bd, ink, 0.8 - yn * 0.3);
			const sm = Math.abs(Math.hypot(x - c.x, y - cy + bh * 0.25) - bw * 0.32) < ink * 0.45 && y > cy;
			if (sm && bd < -ink) f.put(px, py, inkOf(CRAB), 0.8, 0.05);
			for (const side of [-1, 1]) {
				const sd = Math.hypot(x - c.x - side * bw * 0.5, y - cy - bh * 0.05) - bw * 0.1;
				if (sd < 0 && bd < -ink) f.put(px, py, BLUSH, 0.45, 0.05);
			}
		}
		for (const side of [-1, 1]) eye(f, px, py, x, y, c.x + side * bw * 0.34, cy - bh * 1.7, s * 0.11, look * 0.8, -0.3, ink);
	});
}

// ---------------------------------------------------------------- Sea turtle

export function drawTurtle(f: Frame, t: Turtle): void {
	const s = t.size;
	const reach = s * 1.05;
	if (!f.overlaps(t.x - reach, t.y - reach * 0.7, t.x + reach, t.y + reach * 0.7)) return;
	const ink = Math.max(0.9, s * 0.022);
	const dir = t.dir;
	const stroke = Math.sin(t.phase);
	f.each(t.x - reach, t.y - reach * 0.7, t.x + reach, t.y + reach * 0.7, (px, py, wx, wy) => {
		// Work facing right; mirror for turtles swimming left.
		const x = (wx - t.x) * dir;
		const y = wy - t.y;
		// Far-side flippers, darker, behind the shell.
		const fa = -0.4 + 0.75 * Math.sin(t.phase + 0.6);
		shape(f, px, py, SKIN, flipper(x, y, s * 0.22, -s * 0.02, fa, s * 0.5, s * 0.12), ink, 0.35);
		shape(f, px, py, SKIN, flipper(x, y, -s * 0.36, s * 0.04, 2.6 + 0.3 * Math.sin(t.phase), s * 0.2, s * 0.07), ink, 0.35);
		// Head and neck.
		const hx = s * 0.6;
		const hy = -s * 0.02 + Math.sin(t.phase * 0.5) * s * 0.02;
		const hd = Math.min(ellipseD(x, y, hx, hy, s * 0.17, s * 0.13), capsuleD(x, y, s * 0.3, s * 0.02, hx - s * 0.08, hy, s * 0.09));
		if (hd < 1 / f.s) {
			const spot = hash3(Math.floor(x * 0.35 + 20), Math.floor(y * 0.35 + 20), 3) > 0.7;
			shape(f, px, py, spot ? PLATE : SKIN, hd, ink, 0.8 - (y - hy) / s);
			eye(f, px, py, x, y, hx + s * 0.06, hy - s * 0.035, s * 0.045, 1, 0.2, ink * 0.8);
			const sm = Math.abs(Math.hypot(x - hx - s * 0.07, y - hy - s * 0.0) - s * 0.06) < ink * 0.4 && y > hy + s * 0.03 && x > hx;
			if (sm) f.put(px, py, inkOf(SKIN), 0.8, 0.05);
		}
		// Shell: a high dome over a flat pale belly, covered in rounded plates.
		const shellD = Math.max(ellipseD(x, y, 0, s * 0.05, s * 0.5, s * 0.34), y - s * 0.12);
		const bellyD = Math.max(ellipseD(x, y, 0, s * 0.06, s * 0.48, s * 0.15), -(y - s * 0.06));
		if (bellyD < 1 / f.s) shape(f, px, py, BELLY, bellyD, ink, 0.7);
		if (shellD < 1 / f.s) {
			const gx = x / (s * 0.17);
			const gy = (y + s * 0.1) / (s * 0.13) + (Math.floor(gx) % 2 ? 0.5 : 0);
			const cx = gx - Math.floor(gx) - 0.5;
			const cyy = gy - Math.floor(gy) - 0.5;
			const edge = Math.max(Math.abs(cx), Math.abs(cyy) * 0.9 + Math.abs(cx) * 0.45);
			mixInto(col, PLATE, SHELL, smoothstep(0.32, 0.46, edge));
			if (edge > 0.46) mixInto(col, PLATE_RIM, PLATE_RIM, 0);
			shape(f, px, py, col, shellD, ink, 0.85 - (y / s) * 0.6);
		}
		// Near-side flippers in front: the big front one sweeps down and back in long strokes.
		const na = -0.55 + 0.95 * stroke;
		shape(f, px, py, SKIN, flipper(x, y, s * 0.26, s * 0.1, na, s * 0.56, s * 0.13), ink, 0.75);
		shape(f, px, py, SKIN, flipper(x, y, -s * 0.38, s * 0.1, 2.5 + 0.35 * Math.sin(t.phase + 1.4), s * 0.22, s * 0.08), ink, 0.75);
	});
}

/** A paddle-shaped flipper from a shoulder at (ax, ay), pointing at angle a (0 = forward, positive = down). */
function flipper(x: number, y: number, ax: number, ay: number, a: number, len: number, wid: number): number {
	const ca = Math.cos(a);
	const sa = Math.sin(a);
	const lx = (x - ax) * ca + (y - ay) * sa;
	const ly = -(x - ax) * sa + (y - ay) * ca;
	// Wide in the middle, swept back to a point.
	const t = lx / len;
	if (t < -0.15 || t > 1.1) return Infinity;
	const half = wid * Math.max(0.05, Math.sin(Math.PI * Math.min(1, Math.max(0, t * 0.9 + 0.08))));
	return Math.max(Math.abs(ly - wid * 0.4 * t * t) - half, (t - 1) * len, -t * len - wid * 0.6);
}

// ---------------------------------------------------------------- Octopus

export function drawOctopus(f: Frame, o: Octopus, time: number): void {
	const swimming = octopusSwimming(o);
	if (!swimming && o.out <= 0.01) return;
	const p = o.home;
	const s = o.size;
	const cx = o.x;
	const cy = o.y;
	const reach = s * 3.2;
	if (!f.overlaps(cx - reach, cy - reach, cx + reach, cy + reach)) return;
	const ink = Math.max(0.8, s * 0.06);
	let gx = o.lookX - cx;
	let gy = o.lookY - cy;
	const gl = Math.hypot(gx, gy) || 1;
	gx /= gl;
	gy /= gl;
	// The arms, worked out once: two waving up beside the head while it sits on its rock,
	// or all of them streaming out behind it as it jets along.
	limbCount = 0;
	if (swimming) {
		const speed = Math.hypot(o.vx, o.vy);
		const w = Math.min(1, speed / (s * 3));
		let tx = -o.vx / (speed || 1) * w;
		let ty = -o.vy / (speed || 1) * w + (1 - w);
		const tl = Math.hypot(tx, ty) || 1;
		tx /= tl;
		ty /= tl;
		const back = Math.atan2(ty, tx);
		// Squeezed together on the stroke, spread wide on the glide.
		const spread = o.pulse < 0.3 ? 0.12 + o.pulse * 0.4 : 0.24 + Math.sin(((o.pulse - 0.3) / 0.7) * Math.PI) * 0.35;
		for (let k = 0; k < 6; k++) {
			const side = k - 2.5;
			let ax = cx + side * s * 0.22;
			let ay = cy + s * 0.65;
			let angle = back + side * spread * 0.45;
			for (let seg = 0; seg < 6; seg++) {
				angle += Math.sin(time * 5 + k * 1.1 + seg * 0.7) * 0.12;
				const step = s * 0.42 * (1 - seg * 0.08);
				const bx = ax + Math.cos(angle) * step;
				const by = ay + Math.sin(angle) * step;
				limb(ax, ay, bx, by, s * 0.19 * (1 - seg / 6) + s * 0.04, s * 0.19 * (1 - (seg + 1) / 6) + s * 0.04, OCTO, ink, 0.65);
				ax = bx;
				ay = by;
			}
		}
	} else {
		const out = o.out;
		for (const side of [-1, 1]) {
			let ax = cx + side * s * 0.7;
			let ay = cy + s * 0.9;
			let angle = -Math.PI / 2 + side * 0.5;
			const segs = 7;
			for (let k = 0; k < segs; k++) {
				angle += side * (0.15 + 0.35 * (k / segs)) * (1 + 0.6 * Math.sin(time * 2.2 + side + k * 0.4));
				const step = s * 0.36 * (1 - k * 0.07) * out;
				const bx = ax + Math.cos(angle) * step;
				const by = ay + Math.sin(angle) * step;
				limb(ax, ay, bx, by, s * 0.2 * (1 - k / segs) + s * 0.04, s * 0.2 * (1 - (k + 1) / segs) + s * 0.04, OCTO, ink, 0.65);
				ax = bx;
				ay = by;
			}
		}
	}
	const arms = limbCount;
	// The mantle squeezes on each jet stroke.
	const squeeze = swimming && o.pulse < 0.3 ? Math.sin((o.pulse / 0.3) * Math.PI) * 0.15 : 0;
	const mw = s * 0.95 * (1 - squeeze);
	const mh = s * 1.05 * (1 + squeeze);
	const bottom = swimming ? cy + reach : Math.min(p.base, cy + reach);
	f.each(cx - reach, cy - reach, cx + reach, bottom, (px, py, x, y) => {
		// Hidden wherever its rock is in front.
		if (pieceDistance(p, x, y) < 0) return;
		limbsAt(f, px, py, x, y, 0, arms);
		// The mantle: a big round head with spots, and huge curious eyes.
		const md = ellipseD(x, y, cx, cy - s * 0.15, mw, mh);
		if (md < 1 / f.s) {
			const spot = Math.hypot(((x - cx + 50) % (s * 0.45)) - s * 0.2, ((y - cy + 50) % (s * 0.5)) - s * 0.22) < s * 0.07;
			shape(f, px, py, spot ? OCTO_SPOT : OCTO, md, ink, 0.85 - (y - cy) / (s * 2));
			for (const side of [-1, 1]) eye(f, px, py, x, y, cx + side * s * 0.38, cy + s * 0.18, s * 0.27, gx, gy, ink, 0.3, OCTO);
			const sm = Math.abs(Math.hypot(x - cx, y - cy - s * 0.42) - s * 0.16) < ink * 0.45 && y > cy + s * 0.48;
			if (sm) f.put(px, py, inkOf(OCTO), 0.8, 0.05);
		}
	});
}
