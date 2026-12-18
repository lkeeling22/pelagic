import type { Crab, Fish } from "../creatures.ts";
import type { Frame } from "./frame.ts";
import { LIGHT } from "./layer.ts";
import { levelFor, loadSprite, sample } from "./sprites.ts";

/** Length of each species relative to the "fish size" setting, from the real animals' proportions. */
const LENGTH: Record<string, number> = {
	"fish-angel": 0.9,
	"fish-parrot": 1.25,
	"fish-sweetlips": 1.2,
	"fish-wrasse": 0.9,
	"fish-goatfish": 1,
	"fish-blackfish": 1.05,
	"fish-knifejaw": 1,
	"fish-seaperch": 0.9,
	"fish-surfperch": 0.95,
	"fish-pinecone": 0.7,
	"fish-cardinal": 0.7,
	"fish-threadfin": 0.95,
	"fish-skipjack": 1.35,
	"fish-mackerel": 1.1,
	"fish-jack": 1,
	"fish-scad": 1,
	"fish-mullet": 1.15,
	"fish-seabream": 1.1,
	"fish-grunt": 1,
};

/** Where the body starts to bend, as a position along it (head +0.5, tail -0.5). */
const HINGE = -0.04;
const S = new Float32Array(7);

/**
 * A scanned fish, seen from the side and swimming. A fish swims by sweeping its tail from
 * side to side, toward and away from us, so in profile the back half of the body foreshortens
 * twice each beat and the tail catches the light as it turns. Turning round, it narrows to a
 * sliver as it faces us, then widens again the other way. Returns false if the sprite is missing.
 */
export function drawScannedFish(f: Frame, fish: Fish, id: string): boolean {
	const sp = loadSprite(id);
	if (!sp) return false;
	const L = 2 * fish.size * fish.sizeMul * (LENGTH[id] ?? 1);
	const H = (L * sp.height) / sp.width;
	const reach = L * 0.56 + H * 0.5;
	if (!f.overlaps(fish.x - reach, fish.y - reach, fish.x + reach, fish.y + reach)) return true;

	const dir = fish.turn >= 0 ? 1 : -1;
	// Seen head-on mid-turn it is only as wide as it is thick.
	const across = Math.max(0.14, Math.abs(fish.turn));
	const pitch = fish.stranded ? Math.sin(fish.tail) * 0.35 : Math.max(-0.4, Math.min(0.4, Math.atan2(fish.vy, Math.abs(fish.vx) + 6)));
	const cp = Math.cos(pitch);
	const sn = Math.sin(pitch);
	// The tail's sideways angle this instant, and how much that shortens the back half.
	const sweep = (fish.stranded ? 0.9 : 0.6) * Math.sin(fish.tail);
	const shorten = Math.cos(sweep);
	const level = levelFor(sp, sp.width / (L * across * f.s));

	f.each(fish.x - reach, fish.y - reach, fish.x + reach, fish.y + reach, (px, py, wx, wy) => {
		const mdx = (wx - fish.x) * dir;
		const dy = wy - fish.y;
		const lx = (mdx * cp + dy * sn) / across;
		const ly = -mdx * sn + dy * cp;
		let b = lx / L;
		if (b < HINGE) b = HINGE - (HINGE - b) / shorten;
		const u = 0.5 - b;
		const v = 0.5 + ly / H;
		if (u < 0 || u > 1 || v < 0 || v > 1) return;
		sample(sp, level, u, v, S);
		const a = S[3];
		if (a < 0.004) return;
		const ia = 1 / a;
		// The sprite faces left; mirrored, its normals turn round too.
		const nx = dir > 0 ? -S[4] : S[4];
		const sun = Math.max(0, nx * LIGHT[0] + S[5] * LIGHT[1] + S[6] * LIGHT[2]);
		// Close to us, so lit a little brighter and hazed less than the scenery behind.
		let k = 0.62 + 0.75 * sun;
		if (b < HINGE) k *= 1 + 0.2 * Math.sin(sweep) * Math.min(1, (HINGE - b) / 0.3);
		f.put(px, py, [S[0] * ia * k, S[1] * ia * k, S[2] * ia * k], a, 0.03);
	});
	return true;
}

/** Width of a crab across its legs, as a multiple of its size. */
const CRAB_SPAN = 1.5;

/**
 * A scanned crab facing us, scuttling sideways along the sand. Its legs can't really move,
 * so each stride shifts the left and right rows of legs in turn while the body bobs twice
 * and rocks a little, which reads as walking at deck size. Returns false if the sprite is missing.
 */
export function drawScannedCrab(f: Frame, c: Crab, id: string): boolean {
	const sp = loadSprite(id);
	if (!sp) return false;
	const W = c.size * CRAB_SPAN;
	const H = (W * sp.height) / sp.width;
	const ground = c.y + c.size * 0.55;
	const moving = c.walking || c.scared > 0;
	const stride = moving ? Math.sin(c.phase) : 0;
	const bob = moving ? Math.abs(Math.cos(c.phase)) * H * 0.04 : 0;
	const roll = stride * 0.035;
	const cx = c.x;
	const top = ground - H - bob;
	if (!f.overlaps(cx - W * 0.6, top - 2, cx + W * 0.6, ground + 3)) return true;

	// A soft shadow on the sand underneath.
	const rx = W * 0.42;
	const ry = Math.max(1.2, H * 0.12);
	f.each(cx - rx, ground - ry, cx + rx, ground + ry, (px, py, wx, wy) => {
		const d = Math.hypot((wx - cx) / rx, (wy - ground) / ry);
		if (d < 1) f.put(px, py, [0, 0, 0], 0.35 * (1 - d * d), 0.06);
	});

	const level = levelFor(sp, sp.width / (W * f.s));
	const cr = Math.cos(roll);
	const sr = Math.sin(roll);
	const mid = top + H * 0.5;
	f.each(cx - W * 0.6, top - 2, cx + W * 0.6, ground + 1, (px, py, wx, wy) => {
		const dx = wx - cx;
		const dy = wy - mid;
		const lx = dx * cr + dy * sr;
		const ly = -dx * sr + dy * cr;
		let u = 0.5 + lx / W;
		const v = 0.5 + ly / H;
		// Legs (the lower part) step: left and right rows swing in opposite directions.
		const legs = Math.max(0, (v - 0.4) / 0.6);
		u -= (u < 0.5 ? 1 : -1) * stride * 0.035 * legs * c.dir;
		if (u < 0 || u > 1 || v < 0 || v > 1) return;
		sample(sp, level, u, v, S);
		const a = S[3];
		if (a < 0.004) return;
		const ia = 1 / a;
		const sun = Math.max(0, S[4] * LIGHT[0] + S[5] * LIGHT[1] + S[6] * LIGHT[2]);
		const k = 0.5 + 0.72 * sun;
		f.put(px, py, [S[0] * ia * k, S[1] * ia * k, S[2] * ia * k], a, 0.03);
	});
	return true;
}
