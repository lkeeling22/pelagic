import type { Env } from "./env.ts";
import { SPECIES, type Species, type SpeciesId } from "./shoal.ts";
import { clamp } from "./water.ts";

// ---------------------------------------------------------------- Fish

export type Fish = {
	x: number;
	y: number;
	vx: number;
	vy: number;
	/** Half the body length, px. */
	size: number;
	/** Personal size multiplier, so a school isn't identical. */
	sizeMul: number;
	speedMul: number;
	/** A number unique to this fish, for its own rhythm of glances and blinks. */
	color: number;
	/** Which kind of fish it is (see shoal.ts). */
	species: SpeciesId;
	/** A big visitor passing through (not one of the tank's residents), or a crawler on the sand. */
	guest?: "passer" | "crawler";
	/** Seconds of animation played, for the sprite's frames. */
	anim: number;
	/** Seconds until it wanders off the deck to make room for someone new. */
	stay: number;
	/** Seconds left of hanging still in the water for a rest. */
	resting: number;
	/** Set while it swims off the deck (the side it leaves by), or in from it (the side it comes from). */
	leaving?: 1 | -1;
	entering?: 1 | -1;
	/** Direction it is swimming, radians (0 is right; it pitches up or down only so far). */
	heading: number;
	/** Where it has decided to go next, and for how many more seconds it keeps trying. */
	goalX: number;
	goalY: number;
	goalLeft: number;
	/** How hard it is swimming toward the goal: a lazy drift, a cruise or a dash. */
	pace: number;
	/** 1 = facing right, -1 = facing left. */
	facing: 1 | -1;
	/** Follows facing smoothly from -1 to 1: near 0 the fish is turning, seen almost head-on. */
	turn: number;
	/** Tail wag phase, radians. */
	tail: number;
	/** Seconds of panic left after a splash. */
	scared: number;
	/** True while there isn't enough water to swim in. */
	stranded: boolean;
	/** Where the fish is looking, world px; undefined looks straight ahead. */
	lookX?: number;
	lookY?: number;
	/** Something it wants to come and look at, such as where a key was pressed. */
	interest?: { x: number; y: number; from: number; until: number };
};

const FISH_CRUISE = 22;

/** How long a fish stays before swimming off, seconds. */
export function fishStay(rand: () => number): number {
	return 35 + rand() * 70;
}

/**
 * A new fish: somewhere in the water, or, given `from`, just off that side of the deck
 * (-1 left, 1 right) and swimming in.
 */
export function makeFish(env: Env, size: number, species: SpeciesId = "clownfish", from?: 1 | -1): Fish {
	const { rand } = env;
	const x = from === undefined ? size * 3 + rand() * Math.max(0, env.width - size * 6) : from < 0 ? -size * 2 : env.width + size * 2;
	const top = env.water.surfaceY(x) + size * 2;
	const bottom = env.seabedY(x) - size * 2;
	const fish: Fish = {
		x,
		// With no room to swim, start halfway down the water instead.
		y: top < bottom ? top + rand() * (bottom - top) : (env.water.surfaceY(x) + env.seabedY(x)) / 2,
		vx: 0,
		vy: 0,
		size,
		// Pixel art is drawn at a whole number of pixels, so every fish is the same size.
		sizeMul: 1,
		speedMul: 0.75 + rand() * 0.5,
		color: Math.floor(rand() * 1000),
		species,
		anim: rand() * 10,
		stay: fishStay(rand),
		resting: 0,
		entering: from,
		heading: from !== undefined ? (from < 0 ? 0 : Math.PI) : rand() < 0.5 ? 0 : Math.PI,
		goalX: x,
		goalY: 0,
		goalLeft: 0,
		pace: 1,
		facing: from !== undefined ? (from < 0 ? 1 : -1) : rand() < 0.5 ? 1 : -1,
		turn: 0,
		tail: rand() * 6,
		scared: 0,
		stranded: false,
	};
	fish.turn = fish.facing;
	return fish;
}

/** Moves the fish; false once it has swum off the deck for good. */
/** Picks somewhere new to swim: a short hop, or across the tank, at the depth its kind likes. */
function chooseGoal(f: Fish, env: Env, s: number, top: number, bottom: number): void {
	const { rand } = env;
	const [z0, z1] = (SPECIES[f.species] as Species).zone ?? [0.1, 0.95];
	const left = s * 1.8;
	const right = env.width - s * 1.8;
	const depth = (z: number) => top + (bottom - top) * z;
	if (rand() < 0.4) {
		// Pottering about: a few body lengths away, a little up or down.
		const dir = rand() < 0.7 ? f.facing : -f.facing;
		f.goalX = f.x + dir * s * (2 + rand() * 5);
		f.goalY = f.y + (rand() - 0.5) * s * 3;
	} else {
		// Trips between random spots pass through the middle most, so far spots favour the ends.
		f.goalX = left + (0.5 - 0.5 * Math.cos(Math.PI * rand())) * Math.max(0, right - left);
		f.goalY = depth(z0 + rand() * (z1 - z0));
	}
	// Bounce a goal past the side back into the tank, so it turns well before the edge.
	if (f.goalX < left) f.goalX = Math.min(right, left + (left - f.goalX));
	if (f.goalX > right) f.goalX = Math.max(left, right - (f.goalX - right));
	f.goalY = clamp(f.goalY, depth(Math.max(0, z0 - 0.1)), Math.max(top, depth(Math.min(1, z1 + 0.05))));
	// Mostly an easy cruise; now and then a lazy drift or a quick dash.
	const r = rand();
	f.pace = r < 0.2 ? 0.4 + rand() * 0.2 : r < 0.85 ? 0.75 + rand() * 0.35 : 1.3 + rand() * 0.4;
	// Time enough to get there at that pace, then it may change its mind.
	const trip = Math.hypot(f.goalX - f.x, f.goalY - f.y) / (FISH_CRUISE * Math.sqrt(s / 7) * f.pace * 0.6);
	f.goalLeft = 3 + trip * (1 + rand() * 0.5);
}

/** Smallest signed difference between two angles. */
function angleTo(from: number, to: number): number {
	let d = (to - from) % (2 * Math.PI);
	if (d > Math.PI) d -= 2 * Math.PI;
	if (d < -Math.PI) d += 2 * Math.PI;
	return d;
}

/** Fish don't swim straight up or down: the steepest they climb or dive, radians. */
const MAX_PITCH = 0.6;

export function stepFish(f: Fish, env: Env, speed: number, dt: number, others: readonly Fish[] = []): boolean {
	const { water, rand } = env;
	const s = f.size * f.sizeMul;
	const at = clamp(f.x, 0, env.width);
	const surface = water.surfaceY(at);
	const floor = env.seabedY(at);
	f.anim += dt;
	// Room above and below: half the body height, from how tall its kind is drawn.
	const hs = s * SPECIES[f.species].aspect;
	const top = surface + hs + 3;
	const bottom = floor - hs - 2;

	f.scared = Math.max(0, f.scared - dt);
	// Stranded only when the tank itself is too shallow, not while a passing trough bares the sand.
	if (water.meanY + hs + 3 > bottom) {
		// Not enough water: lie on the sand and flop.
		f.stranded = true;
		f.vx = f.vy = 0;
		f.y += (floor - s * 0.55 - f.y) * Math.min(1, 6 * dt);
		f.tail += dt * 18;
		return true;
	}
	f.stranded = false;

	const margin = s * 2 + 6;
	// Time to go: once it isn't busy looking at something, it heads off the way it faces.
	f.stay -= dt;
	if (f.stay < 0 && !f.leaving && !f.entering && f.scared === 0 && !f.interest) f.leaving = f.facing;
	if (f.entering && f.x > margin && f.x < env.width - margin) f.entering = undefined;
	// Where it wants to head: across and away, in from the side, or to its own next spot.
	const idle = !f.leaving && !f.entering && f.scared === 0 && !f.interest;
	let aim: number;
	let near = 1;
	if (f.leaving) aim = (f.leaving > 0 ? 0 : Math.PI) + Math.sin(f.anim * 0.7 + f.color) * 0.25;
	else if (f.entering) aim = (f.entering < 0 ? 0 : Math.PI) + Math.sin(f.anim * 0.7 + f.color) * 0.25;
	else if (f.scared > 0) aim = f.heading;
	else {
		f.goalLeft -= dt;
		const gd = Math.hypot(f.goalX - f.x, f.goalY - f.y);
		if (f.goalLeft <= 0 || gd < s * 1.2) {
			chooseGoal(f, env, s, top, bottom);
			// Sometimes it hangs about where it got to for a while first.
			if (idle && f.goalLeft > 0 && rand() < 0.22) f.resting = 1.5 + rand() * 4;
		}
		aim = Math.atan2(f.goalY - f.y, f.goalX - f.x);
		// Easing off as it arrives.
		near = clamp(gd / (s * 2), 0.45, 1);
	}
	// It meanders a little instead of swimming on rails.
	aim += Math.sin(f.anim * 0.9 + f.color) * 0.35 + Math.sin(f.anim * 2.3 + f.color * 1.7) * 0.12;
	// Turns are curves, not about-faces: quicker when it's frightened.
	const turnRate = f.scared > 0 ? 7 : 1.8 + 0.6 * f.pace;
	f.heading += clamp(angleTo(f.heading, aim), -turnRate * dt, turnRate * dt);
	f.heading = angleTo(0, f.heading);
	// Bigger fish cruise faster, and each one changes pace as it goes.
	const surge = 1 + 0.18 * Math.sin(f.anim * 1.1 + f.color * 0.3);
	const cruise = FISH_CRUISE * Math.sqrt(s / 7) * speed * f.speedMul * (f.scared > 0 ? 3 : f.pace * surge * near);
	f.resting = idle ? Math.max(0, f.resting - dt) : 0;
	const still = f.resting > 0 ? 0.06 : 1;
	const pitch = clamp(Math.asin(clamp(Math.sin(f.heading), -1, 1)), -MAX_PITCH, MAX_PITCH);
	let wantX = Math.cos(f.heading) * cruise * still;
	let wantY = Math.sin(pitch) * cruise * still;
	// Personal space: it eases away from any fish it is about to bump into.
	for (const o of others) {
		if (o === f) continue;
		// Bodies are about two thirds as tall as long, so vertical gaps count for more.
		const dx = f.x - o.x;
		const dy = (f.y - o.y) * 1.5;
		const room = (s + o.size * o.sizeMul) * 1.4;
		const d = Math.hypot(dx, dy);
		if (d >= room || d < 0.01) continue;
		const push = (1 - d / room) * FISH_CRUISE * 3;
		wantX += (dx / d) * push;
		wantY += (dy / d) * push;
		// And it changes its plans rather than pressing on into the other fish.
		if (d < room * 0.6 && idle) f.goalLeft = Math.min(f.goalLeft, 0.5);
	}
	// Curious: once the fright wears off, come back and hover beside the spot, looking at it.
	const it = f.interest;
	if (it && env.time > it.until) f.interest = undefined;
	const nosy = it !== undefined && f.scared === 0 && env.time >= it.from && !f.leaving;
	if (nosy) {
		const side = f.x < it.x ? -1 : 1;
		const tx = clamp(it.x + side * s * 1.7, s * 1.6, env.width - s * 1.6);
		const ty = clamp(it.y + Math.sin(env.time * 1.4 + f.color) * s * 0.15, top, Math.max(top, bottom));
		const pace = FISH_CRUISE * Math.sqrt(s / 7) * speed * 1.6;
		wantX = clamp((tx - f.x) * 1.5, -pace, pace);
		wantY = clamp((ty - f.y) * 1.5, -pace, pace);
		f.lookX = it.x;
		f.lookY = it.y;
		f.heading = side < 0 ? 0 : Math.PI;
	} else {
		// Otherwise gaze ahead, glancing up and down now and then.
		f.lookX = f.x + f.facing * s * 5;
		f.lookY = f.y + Math.sin(env.time * 0.5 + f.color) * s * 2.5;
	}
	if (f.y < top) wantY += (top - f.y) * 4;
	// A deep trough passing over: duck down out of its way.
	if (top > bottom) wantY += 40;
	if (f.y > bottom) wantY -= (f.y - bottom) * 4;

	const k = Math.min(1, (f.scared > 0 ? 5 : 2) * dt);
	f.vx += (wantX - f.vx) * k;
	f.vy += (wantY - f.vy) * k;
	const free = f.leaving !== undefined || f.entering !== undefined;
	const nx = f.x + (f.vx + water.flowAt(at, f.y) * 0.6) * dt;
	f.x = free ? nx : clamp(nx, s * 1.5, env.width - s * 1.5);
	f.y = clamp(f.y + (f.vy + water.liftAt(at, f.y) * 0.6) * dt, Math.min(surface + hs * 0.8, floor - hs * 0.8), floor - hs * 0.8);

	if (nosy && Math.abs(f.vx) < 10) f.facing = it!.x >= f.x ? 1 : -1;
	else if (f.vx > 4) f.facing = 1;
	else if (f.vx < -4) f.facing = -1;
	// A turn takes about a third of a second, quicker when fleeing.
	f.turn = clamp(f.turn + Math.sign(f.facing - f.turn) * dt * (f.scared > 0 ? 9 : 5.5), -1, 1);
	f.tail += dt * (5 + Math.hypot(f.vx, f.vy) * 0.22);
	return !(f.leaving && (f.x < -s * 2.5 || f.x > env.width + s * 2.5));
}

/** Startles the fish if it is within `radius` of (x, y), sending it darting away. */
export function scareFish(f: Fish, x: number, y: number, radius: number): void {
	const dx = f.x - x;
	const dy = f.y - y;
	const d = Math.hypot(dx, dy);
	if (d > radius || f.stranded) return;
	const push = 1 - d / radius;
	const ux = d > 0.1 ? dx / d : 1;
	const uy = d > 0.1 ? dy / d : 0;
	f.vx += ux * 110 * push;
	f.vy += uy * 70 * push;
	f.heading = Math.atan2(uy * 0.5, ux);
	f.scared = 1.2;
}

// ---------------------------------------------------------------- Bubbles

export type Bubble = { x: number; y: number; r: number; phase: number };

export type Emitter = {
	kind: "vent" | "chest";
	x: number;
	y: number;
	/** Seconds until it next releases bubbles. */
	timer: number;
};

const MAX_BUBBLES = 90;

/** Rises at terminal speed, wobbles, and pops at the surface with a tiny ripple. Returns false once popped. */
/**
 * A creature creeping along the sand (the blobfish): it heads across the deck at its own
 * slow pace, stopping now and then, and is gone once off the far side. False once gone.
 */
export function stepCrawler(f: Fish, env: Env, dt: number): boolean {
	f.anim += dt;
	// It came in from one side and crawls toward the other: from the left means heading right.
	const heading: 1 | -1 = f.entering !== undefined ? (f.entering < 0 ? 1 : -1) : f.facing < 0 ? -1 : 1;
	f.facing = heading;
	f.turn = heading;
	if (f.resting > 0) f.resting -= dt;
	else if (env.rand() < dt / 9) f.resting = 1.5 + env.rand() * 3;
	const pace = f.resting > 0 ? 0 : f.size * 0.35;
	f.vx = heading * pace;
	f.vy = 0;
	f.x += f.vx * dt;
	f.y = env.seabedY(Math.max(0, Math.min(env.width, f.x))) - f.size * 0.45;
	return heading > 0 ? f.x < env.width + f.size * 2.5 : f.x > -f.size * 2.5;
}

export function stepBubble(b: Bubble, env: Env, dt: number): boolean {
	const { water } = env;
	b.phase += dt * 5;
	b.r = Math.min(b.r * (1 + 0.06 * dt), 3.2);
	// Bubbles rise at their terminal speed through water that is itself moving.
	b.y += (water.liftAt(b.x, b.y) - (16 + b.r * 9)) * dt;
	b.x = clamp(b.x + (Math.cos(b.phase) * 9 + water.flowAt(b.x, b.y)) * dt, b.r, env.width - b.r);
	if (b.y - b.r <= water.surfaceY(b.x)) {
		water.ripple(b.x, -28 * b.r, 2.5);
		return false;
	}
	return true;
}

/** Counts down and adds new bubbles to `bubbles` when the emitter fires. `rate` 1 is the default pace. */
export function stepEmitter(e: Emitter, env: Env, rate: number, bubbles: Bubble[], dt: number): void {
	if (rate <= 0) return;
	e.timer -= dt;
	if (e.timer > 0) return;
	const { rand } = env;
	if (e.kind === "vent") {
		e.timer = (1.5 + rand() * 3.5) / rate;
		emit(e.x + (rand() - 0.5) * 3, e.y, 0.7 + rand() * 1.1);
	} else {
		e.timer = (3 + rand() * 4) / rate;
		const count = 4 + Math.floor(rand() * 4);
		for (let i = 0; i < count; i++) emit(e.x + (rand() - 0.5) * 6, e.y + i * 4, 0.9 + rand() * 1.4);
	}

	function emit(x: number, y: number, r: number): void {
		if (bubbles.length >= MAX_BUBBLES || !env.water.isUnderwater(x, y - r - 1)) return;
		bubbles.push({ x, y, r, phase: rand() * 6 });
	}
}

// ---------------------------------------------------------------- Crab

export type Crab = {
	x: number;
	y: number;
	size: number;
	dir: 1 | -1;
	walking: boolean;
	/** Seconds until it switches between walking and resting. */
	timer: number;
	/** Leg animation phase. */
	phase: number;
	scared: number;
};

export function makeCrab(env: Env, size: number): Crab {
	const x = size * 2 + env.rand() * (env.width - size * 4);
	return { x, y: crabY(env, x, size), size, dir: 1, walking: false, timer: 1, phase: 0, scared: 0 };
}

export function stepCrab(c: Crab, env: Env, dt: number): void {
	const { rand } = env;
	c.scared = Math.max(0, c.scared - dt);
	c.timer -= dt;
	if (c.timer <= 0 && c.scared === 0) {
		c.walking = !c.walking;
		c.timer = c.walking ? 2 + rand() * 3 : 1 + rand() * 2.5;
		if (c.walking) c.dir = rand() < 0.5 ? 1 : -1;
	}
	const moving = c.walking || c.scared > 0;
	const speed = (c.scared > 0 ? 45 : 11) * Math.sqrt(c.size / 7);
	if (moving) {
		c.x += c.dir * speed * dt;
		c.phase += dt * (c.scared > 0 ? 26 : 13);
		const edge = c.size * 1.8;
		if (c.x < edge) {
			c.x = edge;
			c.dir = 1;
		} else if (c.x > env.width - edge) {
			c.x = env.width - edge;
			c.dir = -1;
		}
	}
	c.y = crabY(env, c.x, c.size);
}

/**
 * Where the crab's body sits: it walks a third of the way into the sand, between the far
 * edge of the seabed and the front of the deck, not along the far edge (which would make it
 * look as if it hovered against the water behind).
 */
function crabY(env: Env, x: number, size: number): number {
	const far = env.seabedY(x);
	return far + (env.height - far) * 0.35 - size * 0.55;
}

export function scareCrab(c: Crab, x: number, radius: number): void {
	if (Math.abs(c.x - x) > radius) return;
	c.dir = c.x >= x ? 1 : -1;
	c.scared = 1.5;
	c.walking = true;
}

// ---------------------------------------------------------------- Jellyfish

export type Jelly = {
	x: number;
	y: number;
	vx: number;
	vy: number;
	/** Bell radius, px. */
	size: number;
	/** Progress through the current swim pulse, 0..1. */
	phase: number;
	period: number;
	stranded: boolean;
	/** Seconds of animation played, for the sprite's frames. */
	anim: number;
	/** A visitor drifting across the deck in this direction, rather than living here. */
	visiting?: 1 | -1;
};

/** A jellyfish somewhere in the water, or, given `visiting`, just off the deck and drifting across that way. */
export function makeJelly(env: Env, size: number, visiting?: 1 | -1): Jelly {
	const { rand } = env;
	const x = visiting === undefined ? size * 3 + rand() * Math.max(0, env.width - size * 6) : visiting > 0 ? -size * 1.5 : env.width + size * 1.5;
	const top = env.water.surfaceY(x) + size * 2;
	const bottom = env.seabedY(x) - size * 3;
	return {
		x,
		// With no room to swim, start halfway down the water instead.
		y: top < bottom ? top + rand() * (bottom - top) : (env.water.surfaceY(x) + env.seabedY(x)) / 2,
		vx: 0,
		vy: 0,
		size,
		phase: rand(),
		period: 2.2 + rand() * 1.2,
		stranded: false,
		anim: rand() * 10,
		visiting,
	};
}

/** How squeezed the bell is during a pulse: 0 relaxed, 1 fully contracted. */
export function jellySquash(j: Jelly): number {
	return j.phase < 0.25 ? Math.sin((j.phase / 0.25) * Math.PI) : 0;
}

/** Moves the jellyfish; false once a visiting one has drifted off the deck. */
export function stepJelly(j: Jelly, env: Env, dt: number): boolean {
	const { water, rand } = env;
	const at = clamp(j.x, 0, env.width);
	const surface = water.surfaceY(at);
	const floor = env.seabedY(at);
	j.anim += dt;
	const top = surface + j.size * 1.3;
	const bottom = floor - j.size * 2.6;

	if (top > bottom) {
		j.stranded = true;
		j.vx = j.vy = 0;
		j.y += (floor - j.size * 0.45 - j.y) * Math.min(1, 4 * dt);
		return !j.visiting || (j.x > -j.size * 3 && j.x < env.width + j.size * 3);
	}
	j.stranded = false;

	j.phase += dt / j.period;
	if (j.phase >= 1) {
		j.phase -= 1;
		// Contract and glide: a kick upward, a little to one side.
		j.vy -= 26 * Math.sqrt(j.size / 7);
		j.vx += (rand() - 0.5) * 16;
	}
	j.vy += 7 * dt; // sinks slowly between pulses
	if (j.y < top) j.vy += (top - j.y) * 6 * dt;
	if (j.y > bottom) j.vy -= (j.y - bottom) * 6 * dt;
	const keep = Math.exp(-1.3 * dt);
	j.vx *= keep;
	j.vy *= keep;
	// A visitor drifts steadily across, about a key every six seconds.
	const drift = j.visiting ? j.visiting * 12 * Math.sqrt(j.size / 32) : 0;
	const nx = j.x + (j.vx + drift + water.flowAt(at, j.y)) * dt;
	j.x = j.visiting ? nx : clamp(nx, j.size * 1.5, env.width - j.size * 1.5);
	j.y = clamp(j.y + (j.vy + water.liftAt(at, j.y)) * dt, surface + j.size * 0.8, floor - j.size);
	if (!j.visiting) return true;
	return j.visiting > 0 ? j.x < env.width + j.size * 3 : j.x > -j.size * 3;
}

// ---------------------------------------------------------------- Starfish

export type Starfish = {
	x: number;
	y: number;
	size: number;
	color: number;
	/** Resting angle, degrees. */
	angle: number;
	phase: number;
};

/** Current angle of a starfish, degrees: a slow lazy wiggle around its resting angle. */
export function starfishAngle(s: Starfish, time: number): number {
	return s.angle + Math.sin(time * 0.45 + s.phase) * 7;
}

// ---------------------------------------------------------------- Mermaid

export type Mermaid = {
	/** Middle of her body. */
	x: number;
	y: number;
	vx: number;
	vy: number;
	/** 1 = swimming right, -1 = left. */
	dir: 1 | -1;
	/** Length from the top of her head to the tip of her tail fin, px. */
	length: number;
	/** Phase of the dolphin kick that drives her, radians. */
	phase: number;
	/** Seconds left of darting away after a splash. */
	darting: number;
	/** Depth she drifts toward, as a fraction of the water column. */
	depth: number;
};

const MERMAID_SPEED = 38;

/** A mermaid entering from one side, or undefined if the water is too shallow for her. */
export function makeMermaid(env: Env, length: number): Mermaid | undefined {
	const dir = env.rand() < 0.5 ? 1 : -1;
	const x = dir === 1 ? -length * 0.6 : env.width + length * 0.6;
	const surface = env.water.surfaceY(env.width / 2);
	const floor = env.seabedY(env.width / 2);
	if (floor - surface < length * 0.45) return undefined;
	const depth = 0.3 + env.rand() * 0.4;
	return { x, y: surface + (floor - surface) * depth, vx: dir * MERMAID_SPEED, vy: 0, dir, length, phase: 0, darting: 0, depth };
}

/** Moves her along; returns false once she has swum out of view. */
export function stepMermaid(m: Mermaid, env: Env, dt: number, bubbles?: Bubble[]): boolean {
	const { water } = env;
	m.darting = Math.max(0, m.darting - dt);
	const dart = m.darting > 0;
	const speed = MERMAID_SPEED * (dart ? 4.2 : 1) * Math.sqrt(m.length / 120);
	m.vx += (m.dir * speed - m.vx) * Math.min(1, (dart ? 4 : 1.2) * dt);
	const surface = water.surfaceY(Math.max(0, Math.min(env.width, m.x)));
	const floor = env.seabedY(Math.max(0, Math.min(env.width, m.x)));
	// Drift toward her chosen depth with a lazy rise and fall, clear of surface and sand.
	const top = surface + m.length * 0.14;
	const bottom = floor - m.length * 0.16;
	const want = top + (bottom - top) * m.depth + Math.sin(m.phase * 0.12) * m.length * 0.12;
	m.vy += ((Math.max(top, Math.min(bottom, want)) - m.y) * 1.4 - m.vy) * Math.min(1, 2 * dt);
	m.x += m.vx * dt;
	m.y += m.vy * dt;
	if (bottom > top) m.y = Math.max(top, Math.min(bottom, m.y));
	m.phase += dt * (dart ? 11 : 4.2);
	// A stream of bubbles from her tail as she bolts.
	if (dart && bubbles && bubbles.length < 160 && env.rand() < dt * 18) {
		bubbles.push({ x: m.x - m.dir * m.length * 0.4, y: m.y + (env.rand() - 0.5) * m.length * 0.06, r: 0.8 + env.rand() * 1.6, phase: env.rand() * 6 });
	}
	return m.dir === 1 ? m.x < env.width + m.length * 0.7 : m.x > -m.length * 0.7;
}

/** A splash near her sends her darting away from it, turning around if she was swimming toward it. */
export function scareMermaid(m: Mermaid, x: number, y: number, radius: number): void {
	const d = Math.hypot(m.x - x, m.y - y);
	if (d > radius + m.length * 0.5) return;
	if ((x - m.x) * m.dir > 0) {
		m.dir = m.dir === 1 ? -1 : 1;
		m.vx *= -0.3;
	}
	m.darting = 2.2;
	// Dive away from the surface.
	m.depth = Math.min(0.85, m.depth + 0.3);
	m.vy += 30;
}
