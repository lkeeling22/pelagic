import type { Fish } from "./creatures.ts";
import type { OceanWorld } from "./ocean-world.ts";

/**
 * A little fishing boat floating on the waves. It bobs and tilts with the water under
 * it, drifts slowly to and fro, and the fisherman's line hangs from a bobber with a hook
 * below. Now and then a fish comes to look at the hook and nibbles, the bobber dips, and
 * he reels in and casts again.
 */
export type Boat = {
	x: number;
	y: number;
	vy: number;
	/** Tilt, radians: positive turns the bow (the right-hand end) down. */
	tilt: number;
	vtilt: number;
	drift: number;
	/** The side the line is cast to. */
	dir: 1 | -1;
	bobber: { x: number; y: number; vy: number; dip: number };
	/** How far out the line is cast, world px. */
	reach: number;
	/** Seconds into a reel-in-and-cast, or -1 while fishing. */
	cast: number;
	/** A fish coming to look at the hook, and when it gives up. */
	nibbler?: Fish;
	nibbleUntil: number;
	/** Seconds the bobber has left to bob from a nibble. */
	nibble: number;
	nextNibble: number;
	/** The rod tip bends down this much (0..1) while something tugs. */
	bend: number;
};

/** World px per pixel of the boat's art. */
export const BOAT_PX = 2;
/** The hull's half-length, world px. */
export const BOAT_HALF = 13 * BOAT_PX;
/** How far the hook hangs below the bobber, world px. */
export const HOOK_DEPTH = 46;
const CAST_TIME = 2.6;

export function makeBoat(world: OceanWorld): Boat {
	const r = world.rand;
	const x = world.width * (0.25 + r() * 0.15);
	const y = world.water.surfaceY(x);
	const dir: 1 | -1 = 1;
	const reach = 44 + r() * 16;
	return {
		x,
		y,
		vy: 0,
		tilt: 0,
		vtilt: 0,
		drift: (r() < 0.5 ? -1 : 1) * (1.2 + r()),
		dir,
		bobber: { x: x + dir * reach, y: world.water.surfaceY(x + dir * reach), vy: 0, dip: 0 },
		reach,
		cast: -1,
		nibbleUntil: 0,
		nibble: 0,
		nextNibble: world.time + 12 + r() * 14,
		bend: 0,
	};
}

/** Where the rod tip is, in world px, given the boat's pose. */
export function rodTip(b: Boat): [number, number] {
	// The rod leaves the fisherman's hands at about (3, -8) art px from the hull's middle.
	const swing = b.cast < 0 ? 0 : castSwing(b.cast);
	const angle = -0.75 - swing + b.bend * 0.45;
	const hx = 3 * BOAT_PX;
	const hy = -8 * BOAT_PX;
	const len = 20 * BOAT_PX;
	const lx = hx + Math.cos(angle) * len * b.dir;
	const ly = hy + Math.sin(angle) * len;
	return local(b, lx, ly);
}

/** Where the fisherman's hands are, world px. */
export function rodHand(b: Boat): [number, number] {
	return local(b, 3 * BOAT_PX, -8 * BOAT_PX);
}

/** A point given relative to the boat (x along the hull, y down from the waterline), in world px. */
export function local(b: Boat, lx: number, ly: number): [number, number] {
	const c = Math.cos(b.tilt);
	const s = Math.sin(b.tilt);
	return [b.x + lx * c - ly * s, b.y + lx * s + ly * c];
}

/** How far back the rod is swung during a cast (0 resting .. 1 over the shoulder), radians. */
function castSwing(t: number): number {
	if (t < 1.2) return 0.25 * Math.min(1, t / 0.3);
	if (t < 1.7) return 0.25 + 0.9 * ((t - 1.2) / 0.5);
	if (t < 1.95) return 1.15 - 1.4 * ((t - 1.7) / 0.25);
	return Math.max(0, -0.25 + 0.25 * ((t - 1.95) / 0.4));
}

/** The hook's position, world px. */
export function hookAt(b: Boat, world: OceanWorld): [number, number] {
	const z = world.zoom / 2.25;
	const sway = Math.sin(world.time * 0.7) * 3;
	return [b.bobber.x + sway - b.dir * 4, b.bobber.y + HOOK_DEPTH * z];
}

export function stepBoat(b: Boat, world: OceanWorld, dt: number): void {
	const water = world.water;
	const r = world.rand;
	// Drift slowly, turning back before the line would reach a wall.
	const lo = BOAT_HALF + 10;
	const hi = world.width - BOAT_HALF - b.reach - 20;
	b.x += b.drift * dt;
	if ((b.x < lo && b.drift < 0) || (b.x > hi && b.drift > 0)) b.drift = -b.drift;
	b.x = Math.max(lo - 2, Math.min(hi + 2, b.x));

	// Float: a damped spring toward the water under the hull, and tilt to its slope.
	const half = BOAT_HALF * 0.8;
	const a = water.surfaceY(b.x - half);
	const m = water.surfaceY(b.x);
	const c = water.surfaceY(b.x + half);
	const target = (a + 2 * m + c) / 4 + 1;
	b.vy += ((target - b.y) * 60 - b.vy * 9) * dt;
	b.y += b.vy * dt;
	const slope = Math.atan2(c - a, 2 * half);
	b.vtilt += ((slope * 0.8 - b.tilt) * 45 - b.vtilt * 8) * dt;
	b.tilt = Math.max(-0.5, Math.min(0.5, b.tilt + b.vtilt * dt));

	// The bobber: out on the water while fishing, flying while being cast.
	const bob = b.bobber;
	const out = b.x + b.dir * b.reach;
	if (b.cast >= 0) {
		b.cast += dt;
		const [tx, ty] = rodTip(b);
		if (b.cast < 1.2) {
			// Reel in: the bobber skims back toward the boat.
			const k = Math.min(1, dt * 2.2);
			bob.x += (tx + b.dir * 8 - bob.x) * k;
			bob.y = water.surfaceY(bob.x);
		} else if (b.cast < 1.95) {
			// Hanging from the rod tip while he swings back.
			bob.x = tx;
			bob.y = ty + 6;
		} else {
			// Flying out in an arc to where it lands.
			const t = Math.min(1, (b.cast - 1.95) / 0.65);
			const [sx, sy] = rodTip(b);
			const land = water.surfaceY(out);
			bob.x = sx + (out - sx) * t;
			bob.y = sy + (land - sy) * t - Math.sin(t * Math.PI) * 26;
			if (t >= 1) {
				b.cast = -1;
				bob.y = land;
				bob.vy = 40;
				water.ripple(out, -60, 2.5);
			}
		}
		bob.dip = 0;
	} else {
		// Floats on the surface where it was cast, drifting along with the boat.
		bob.x += (out - bob.x) * Math.min(1, dt * 0.8);
		const surface = water.surfaceY(bob.x);
		let pull = 0;
		if (b.nibble > 0) {
			b.nibble -= dt;
			// Two or three sharp tugs, then it settles again.
			const t = 2.4 - b.nibble;
			pull = Math.max(0, Math.sin(t * 7.5)) * (t < 2 ? 9 : 0);
			if (b.nibble <= 0) b.cast = 0;
		}
		bob.dip = pull;
		bob.vy += ((surface + 1 + pull - bob.y) * 90 - bob.vy * 10) * dt;
		bob.y += bob.vy * dt;
	}
	b.bend += ((b.nibble > 0 ? Math.min(1, bob.dip / 6) : 0) - b.bend) * Math.min(1, dt * 12);

	// Every so often a fish notices the hook and comes for a nibble.
	if (b.cast < 0 && b.nibble <= 0) {
		const [hx, hy] = hookAt(b, world);
		if (b.nibbler) {
			const f = b.nibbler;
			const gone = !world.fish.includes(f) || f.leaving || f.scared > 0 || world.time > b.nibbleUntil;
			if (gone) b.nibbler = undefined;
			else if (Math.hypot(f.x - hx, f.y - hy) < f.size * 2.4) {
				b.nibbler = undefined;
				b.nibble = 2.4;
				water.ripple(bob.x, -40, 2);
				b.nextNibble = world.time + 18 + r() * 22;
			} else f.interest = { x: hx, y: hy, from: world.time, until: b.nibbleUntil };
		} else if (world.time > b.nextNibble) {
			const fish = world.fish.filter((f) => !f.leaving && !f.entering && f.scared === 0);
			if (fish.length > 0) {
				// The nearest few are likeliest.
				fish.sort((p, q) => Math.hypot(p.x - hx, p.y - hy) - Math.hypot(q.x - hx, q.y - hy));
				b.nibbler = fish[Math.floor(r() * Math.min(3, fish.length))];
				b.nibbleUntil = world.time + 14;
			}
			b.nextNibble = world.time + 10 + r() * 10;
		}
	}
}

/** The box the boat, its line and hook may cover, world px. */
export function boatBounds(b: Boat, world: OceanWorld): [number, number, number, number] {
	const [, hy] = hookAt(b, world);
	const x0 = Math.min(b.x, b.bobber.x) - BOAT_HALF - 50;
	const x1 = Math.max(b.x, b.bobber.x) + BOAT_HALF + 50;
	return [x0, b.y - 60, x1, Math.max(hy, b.y) + 10];
}
