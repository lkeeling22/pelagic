import type { Env } from "./env.ts";
import type { ReefPiece } from "./reef.ts";
import { clamp } from "./water.ts";

/**
 * Occasional guests, so there is always something new to watch: a sea turtle gliding
 * across, a jellyfish drifting through, the octopus jetting in to sit on its rock and peek
 * about, or (in creatures.ts) a mermaid.
 */

export type Turtle = {
	kind: "turtle";
	x: number;
	y: number;
	vy: number;
	dir: 1 | -1;
	/** Shell length, px. */
	size: number;
	/** Flipper stroke phase, radians. */
	phase: number;
	/** Depth it cruises at, as a fraction of the water column. */
	depth: number;
	/** Seconds left of hurrying away after a blast. */
	hurry: number;
};

export type Octopus = {
	kind: "octopus";
	/** The rock it settles on. */
	home: ReefPiece;
	/**
	 * in: jetting in from off the deck to its rock; perch: sitting on the rock looking
	 * around; hide: sinking out of sight behind it; wait: hidden; rise: peeking out again;
	 * out: jetting away off the deck.
	 */
	mode: "in" | "perch" | "hide" | "wait" | "rise" | "out";
	/** Where its head is, world px, and how fast it is going. */
	x: number;
	y: number;
	vx: number;
	vy: number;
	/** Seconds left in the current mode (perch and wait). */
	timer: number;
	/** How far out from behind the rock it is while there, 0 hidden .. 1 sitting on top. */
	out: number;
	/** Progress through a jet stroke, 0..1. */
	pulse: number;
	/** The side it leaves by. */
	exit: 1 | -1;
	/** Mantle size, px. */
	size: number;
	/** Where it is looking, world px. */
	lookX: number;
	lookY: number;
	/** Peeks left before it leaves. */
	peeks: number;
};

export type Visitor = Turtle | Octopus;

const TURTLE_SPEED = 20;

export function makeTurtle(env: Env, size: number): Turtle | undefined {
	const dir = env.rand() < 0.5 ? 1 : -1;
	const mid = env.width / 2;
	const surface = env.water.meanY;
	const floor = env.seabedY(mid);
	if (floor - surface < size * 1.1) return undefined;
	return { kind: "turtle", x: dir === 1 ? -size : env.width + size, y: surface + (floor - surface) * 0.4, vy: 0, dir, size, phase: 0, depth: 0.3 + env.rand() * 0.25, hurry: 0 };
}

/** Moves the turtle along; false once it has swum out of view. */
export function stepTurtle(t: Turtle, env: Env, dt: number): boolean {
	const { water } = env;
	t.hurry = Math.max(0, t.hurry - dt);
	const z = t.size / 90;
	const speed = TURTLE_SPEED * z * (t.hurry > 0 ? 3 : 1);
	const x = clamp(t.x, 0, env.width);
	const surface = water.surfaceY(x);
	const floor = env.seabedY(x);
	const want = surface + (floor - surface) * t.depth + Math.sin(t.phase * 0.25) * t.size * 0.12;
	const top = surface + t.size * 0.35;
	const bottom = floor - t.size * 0.35;
	t.vy += ((clamp(want, top, Math.max(top, bottom)) - t.y) * 1.2 - t.vy) * Math.min(1, 1.5 * dt);
	t.x += (t.dir * speed + water.flowAt(x, t.y) * 0.4) * dt;
	t.y += (t.vy + water.liftAt(x, t.y) * 0.4) * dt;
	// A slow, strong stroke: faster when hurrying.
	t.phase += dt * (t.hurry > 0 ? 6 : 2.1);
	return t.dir === 1 ? t.x < env.width + t.size * 1.2 : t.x > -t.size * 1.2;
}

/** Where the octopus's head is when it sits `out` of the way out from behind its rock. */
export function perchAt(o: Octopus, out: number): [number, number] {
	const p = o.home;
	const rockTop = p.base - p.w * 0.62;
	return [p.x + p.w * 0.08 * (p.flip ? -1 : 1), rockTop + o.size * 1.6 - out * o.size * 2.3];
}

/** The octopus arrives from off one side of the deck, at mid-depth. */
export function makeOctopus(home: ReefPiece, size: number, env: Env): Octopus {
	const from = home.x < env.width / 2 ? -1 : 1;
	const surface = env.water.meanY;
	const x = from < 0 ? -size * 3 : env.width + size * 3;
	const y = surface + (home.base - surface) * (0.35 + env.rand() * 0.2);
	return { kind: "octopus", home, mode: "in", x, y, vx: 0, vy: 0, timer: 0, out: 1, pulse: env.rand(), exit: from < 0 ? 1 : -1, size, lookX: home.x, lookY: home.base, peeks: 1 };
}

/** True while it is jetting through open water rather than sitting at its rock. */
export function octopusSwimming(o: Octopus): boolean {
	return o.mode === "in" || o.mode === "out";
}

/** One jet stroke: a quick squeeze that shoots it toward (tx, ty), then a glide with the arms spread. */
function jet(o: Octopus, tx: number, ty: number, dt: number, hurry: number): void {
	o.pulse += dt / (hurry > 1 ? 0.6 : 1.3);
	const squeeze = o.pulse % 1 < 0.3;
	if (o.pulse >= 1) o.pulse -= 1;
	const dx = tx - o.x;
	const dy = ty - o.y;
	const d = Math.hypot(dx, dy) || 1;
	const thrust = squeeze ? o.size * 5.5 * hurry : 0;
	o.vx += (dx / d) * thrust * dt;
	o.vy += (dy / d) * thrust * dt;
	const keep = Math.exp(-1.6 * dt);
	o.vx *= keep;
	o.vy *= keep;
}

/** Advances the octopus; false once it has left the deck. */
export function stepOctopus(o: Octopus, env: Env, dt: number, interesting: { x: number; y: number }[]): boolean {
	const s = o.size;
	const [px, py] = perchAt(o, 1);
	switch (o.mode) {
		case "in": {
			jet(o, px, py, dt, 1);
			o.lookX = px;
			o.lookY = py;
			// Slows into its seat on the rock.
			const d = Math.hypot(px - o.x, py - o.y);
			if (d < s * 2.5) {
				o.vx += (px - o.x) * 2 * dt;
				o.vy += (py - o.y) * 2 * dt;
			}
			if (d < s * 0.35) {
				o.mode = "perch";
				o.timer = 8 + env.rand() * 6;
				o.vx = o.vy = 0;
			}
			break;
		}
		case "perch":
			o.timer -= dt;
			if (o.timer < 0) o.mode = o.peeks > 0 ? "hide" : "out";
			break;
		case "hide":
			o.out = Math.max(0, o.out - dt / 1.2);
			if (o.out === 0) {
				o.mode = "wait";
				o.timer = 2.5 + env.rand() * 4;
			}
			break;
		case "wait":
			o.timer -= dt;
			if (o.timer < 0) {
				o.mode = "rise";
				o.peeks--;
			}
			break;
		case "rise":
			o.out = Math.min(1, o.out + dt / 1.8);
			if (o.out === 1) {
				o.mode = "perch";
				o.timer = 5 + env.rand() * 4;
			}
			break;
		case "out": {
			const tx = o.exit > 0 ? env.width + s * 6 : -s * 6;
			jet(o, tx, py - s * 2, dt, 1.2);
			o.lookX = tx;
			o.lookY = o.y;
			break;
		}
	}
	if (!octopusSwimming(o)) {
		[o.x, o.y] = perchAt(o, o.out);
		// It looks at whatever moves nearby: fish swimming past, or straight at you now and then.
		const t = env.time;
		const target = interesting.length ? interesting[Math.floor(t / 2.5) % interesting.length] : undefined;
		const tx = target ? target.x : o.home.x + Math.sin(t * 0.7) * s * 4;
		const ty = target ? target.y : o.home.base - s * 3;
		o.lookX += (tx - o.lookX) * Math.min(1, 3 * dt);
		o.lookY += (ty - o.lookY) * Math.min(1, 3 * dt);
	} else {
		o.x += (o.vx + env.water.flowAt(Math.max(0, Math.min(env.width, o.x)), o.y) * 0.5) * dt;
		o.y += o.vy * dt;
		// Keep clear of the surface and the sand.
		const at = Math.max(0, Math.min(env.width, o.x));
		o.y = clamp(o.y, env.water.surfaceY(at) + s * 1.2, env.seabedY(at) - s * 1.5);
	}
	if (o.mode === "out") return o.exit > 0 ? o.x < env.width + s * 5 : o.x > -s * 5;
	return true;
}

/** A blast nearby sends the turtle hurrying off and the octopus diving for home. */
export function scareVisitor(v: Visitor, x: number, y: number, radius: number): void {
	if (v.kind === "turtle") {
		if (Math.hypot(v.x - x, v.y - y) > radius + v.size) return;
		v.hurry = 2.5;
		v.depth = Math.min(0.75, v.depth + 0.2);
		return;
	}
	if (Math.hypot(v.x - x, v.y - y) > radius * 1.4) return;
	// At its rock it ducks out of sight at once; out in the open it jets away.
	if (v.mode === "perch" || v.mode === "rise") {
		v.mode = "hide";
		v.out = Math.min(v.out, 0.6);
	} else if (v.mode === "in") {
		v.mode = "out";
		v.exit = v.x < x ? -1 : 1;
	}
	if (v.mode === "out") {
		v.vx += v.exit * v.size * 6;
		v.pulse = 0;
	}
}
