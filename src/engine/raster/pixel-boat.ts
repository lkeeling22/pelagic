import { BOAT_PX, type Boat, hookAt, rodHand, rodTip } from "../boat.ts";
import type { OceanWorld } from "../ocean-world.ts";
import { lin, type RGB } from "./color.ts";
import type { Frame } from "./frame.ts";
import type { LinLook } from "./palette.ts";
import { blockSize, sceneGrid } from "./pixel-sprites.ts";

/**
 * The fishing boat and its fisherman, as pixel art drawn here (original art, made for
 * Pelagic). The hull's middle is column 14; the waterline is the top of row 14.
 */
const ART = [
	"..........kkkk..............",
	".........kyyyyk.............",
	"........kkyyyykk............",
	".........kssssk.............",
	".........ksssek.............",
	"..........ksskk.............",
	".k.......kyyyysssh..........",
	"kLk.....kyyyyyyk............",
	".k......kyyYyyyk............",
	".k......kbbbbbbbk...........",
	"kkk.....kbbbbbbbbbk......kkk",
	"kWlkkkkkkkkkkkkkkkkkkkkkklWk",
	".kWllllllllllllllllllllllWk.",
	".kWllllllllllllllllllllllWk.",
	"..krrrrrrrrrrrrrrrrrrrrrrk..",
	"...kwwwwwwwwwwwwwwwwwwwwk...",
	"....kkkkkkkkkkkkkkkkkkkk....",
];
const COLS = 28;
const MID = 14;
const WATERLINE = 14;
const PALETTE: Record<string, RGB> = {
	k: lin("#241a22"),
	y: lin("#f2c230"),
	Y: lin("#c8952a"),
	s: lin("#f1b98c"),
	h: lin("#f1b98c"),
	e: lin("#1b1420"),
	b: lin("#34507a"),
	W: lin("#8a5a3b"),
	l: lin("#ebe6da"),
	r: lin("#c8423a"),
	w: lin("#7c2c2e"),
	L: lin("#ffd76a"),
};
const LANTERN_GLOW = lin("#ffb347");
const ROD = lin("#6b4a2e");
const LINE = lin("#dfe4ea");
const HOOK = lin("#9aa3ad");
const WORM = lin("#e07a8a");
const BOBBER = [".r.", "rrr", "lll", ".l."];

const glow: RGB = [0, 0, 0];

/** Paints one block (B × B key pixels, top-left at key pixel bx, by). */
function block(f: Frame, bx: number, by: number, B: number, c: RGB, alpha = 1, emit?: RGB): void {
	for (let y = Math.max(0, by); y < Math.min(f.res, by + B); y++) {
		for (let x = Math.max(0, bx); x < Math.min(f.res, bx + B); x++) f.put(x, y, c, alpha, 0.03, emit);
	}
}

/** Paints the block of the pixel grid that world point (wx, wy) falls in. */
function blockAt(f: Frame, wx: number, wy: number, B: number, ox: number, oy: number, c: RGB, alpha = 1): void {
	const px = Math.floor((wx - f.x0) * f.s);
	const py = Math.floor((wy - f.y0) * f.s);
	block(f, Math.floor((px + ox) / B) * B - ox, Math.floor((py + oy) / B) * B - oy, B, c, alpha);
}

/** A one-key-pixel line along a quadratic curve from a to c bending toward b. */
function curve(f: Frame, ax: number, ay: number, bx: number, by: number, cx: number, cy: number, c: RGB, alpha: number): void {
	const n = Math.ceil((Math.hypot(bx - ax, by - ay) + Math.hypot(cx - bx, cy - by)) * f.s) + 1;
	let lx = -1;
	let ly = -1;
	for (let i = 0; i <= n; i++) {
		const t = i / n;
		const u = 1 - t;
		const x = u * u * ax + 2 * u * t * bx + t * t * cx;
		const y = u * u * ay + 2 * u * t * by + t * t * cy;
		const px = Math.floor((x - f.x0) * f.s);
		const py = Math.floor((y - f.y0) * f.s);
		if ((px === lx && py === ly) || px < 0 || py < 0 || px >= f.res || py >= f.res) continue;
		lx = px;
		ly = py;
		f.put(px, py, c, alpha, 0.03);
	}
}

export function drawBoat(f: Frame, world: OceanWorld, look: LinLook): void {
	const b: Boat | undefined = world.boat;
	if (!b) return;
	const B = blockSize(f, BOAT_PX);
	const P = B / f.s;
	const [ox, oy] = sceneGrid(f, B);
	const z = world.zoom / 2.25;

	// The line: from the rod tip, sagging, to the bobber, then down through the water to the hook.
	const [tx, ty] = rodTip(b);
	const bob = b.bobber;
	const [hx, hy] = hookAt(b, world);
	const sag = b.nibble > 0 ? 2 : 10;
	if (f.overlaps(Math.min(tx, bob.x) - 4, Math.min(ty, bob.y) - 4, Math.max(tx, bob.x) + 4, Math.max(ty, bob.y) + sag + 4)) {
		curve(f, tx, ty, (tx + bob.x) / 2, Math.max(ty, bob.y) + sag, bob.x, bob.y, LINE, 0.7);
	}
	if (b.cast < 0 && f.overlaps(Math.min(hx, bob.x) - 6, bob.y - 4, Math.max(hx, bob.x) + 6, hy + 8)) {
		curve(f, bob.x, bob.y, (bob.x + hx) / 2, (bob.y + hy) / 2, hx, hy, LINE, 0.4);
		// A little hook with a worm on it.
		blockAt(f, hx, hy, B, ox, oy, HOOK);
		blockAt(f, hx, hy + P, B, ox, oy, HOOK);
		blockAt(f, hx - P, hy + 2 * P, B, ox, oy, HOOK);
		blockAt(f, hx - 2 * P, hy + P, B, ox, oy, HOOK);
		blockAt(f, hx + P * 0.9, hy + 2 * P, B, ox, oy, WORM);
		blockAt(f, hx + P * 0.9, hy + 3 * P, B, ox, oy, WORM);
	}

	// The boat, turned with the waves: each block of the grid looks up the art pixel under its middle.
	const reach = Math.hypot(COLS / 2 + 1, ART.length + 1) * BOAT_PX;
	if (f.overlaps(b.x - reach, b.y - reach, b.x + reach, b.y + reach)) {
		const c = Math.cos(b.tilt);
		const s = Math.sin(b.tilt);
		const night = look.nightness;
		const px0 = Math.floor((b.x - reach - f.x0) * f.s);
		const py0 = Math.floor((b.y - reach - f.y0) * f.s);
		const px1 = Math.ceil((b.x + reach - f.x0) * f.s);
		const py1 = Math.ceil((b.y + reach - f.y0) * f.s);
		for (let by = Math.floor((Math.max(0, py0) + oy) / B) * B - oy; by < Math.min(f.res, py1); by += B) {
			for (let bx = Math.floor((Math.max(0, px0) + ox) / B) * B - ox; bx < Math.min(f.res, px1); bx += B) {
				const dx = f.x0 + (bx + B / 2) / f.s - b.x;
				const dy = f.y0 + (by + B / 2) / f.s - b.y;
				const lx = dx * c + dy * s;
				const ly = -dx * s + dy * c;
				let col = Math.floor(lx / BOAT_PX + MID);
				const row = Math.floor(ly / BOAT_PX + WATERLINE);
				if (row < 0 || row >= ART.length || col < 0 || col >= COLS) continue;
				if (b.dir < 0) col = COLS - 1 - col;
				const ch = ART[row][col];
				if (ch === "." || ch === undefined) continue;
				let emit: RGB | undefined;
				if (ch === "L" && night > 0.2) {
					glow[0] = LANTERN_GLOW[0] * night * 3;
					glow[1] = LANTERN_GLOW[1] * night * 3;
					glow[2] = LANTERN_GLOW[2] * night * 3;
					emit = glow;
				}
				block(f, bx, by, B, PALETTE[ch], 1, emit);
			}
		}
	}

	// The rod, a block thick, from his hands to the tip.
	const [ax, ay] = rodHand(b);
	if (f.overlaps(Math.min(ax, tx) - P, Math.min(ay, ty) - P, Math.max(ax, tx) + P, Math.max(ay, ty) + P)) {
		const n = Math.ceil(Math.hypot(tx - ax, ty - ay) / (P * 0.5));
		for (let i = 0; i <= n; i++) {
			const t = i / n;
			// The tip bends down while a fish tugs.
			const droop = b.bend * 5 * z * t * t;
			blockAt(f, ax + (tx - ax) * t, ay + (ty - ay) * t + droop, B, ox, oy, ROD);
		}
	}

	// The bobber, upright, red on top.
	const top = bob.y - 2.5 * P;
	if (f.overlaps(bob.x - 2 * P, top - P, bob.x + 2 * P, top + 5 * P)) {
		for (let r = 0; r < BOBBER.length; r++) {
			for (let k = 0; k < 3; k++) {
				const ch = BOBBER[r][k];
				if (ch !== ".") blockAt(f, bob.x + (k - 1.5) * P, top + r * P, B, ox, oy, PALETTE[ch]);
			}
		}
	}
}
