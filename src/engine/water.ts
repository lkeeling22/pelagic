import { Flow } from "./flow.ts";
import type { Random } from "./random.ts";

/**
 * A blob of water thrown out of the sea: a drop, or a piece of a sheet or jet that holds
 * together with its neighbours. Units are world px and seconds; y grows downward.
 */
export type Droplet = {
	x: number;
	y: number;
	vx: number;
	vy: number;
	r: number;
};

export type WaterOptions = {
	width: number;
	height: number;
	/** Fraction of the world height that is water, 0..1. */
	level?: number;
	/** World px between surface columns. */
	spacing?: number;
	/** Wave speed knob, px/s; 150 is natural. Scales every wave's speed. */
	waveSpeed?: number;
	/** 0 = waves ring on for a long time, 1 = they settle quickly. */
	calm?: number;
	/** Multiplies every splash, slosh and chop. */
	strength?: number;
	/** How close the view is, relative to the medium view (1). Waves, drops and splashes scale with it. */
	scale?: number;
	rand?: Random;
};

/**
 * Dispersion of the surface waves, ω² = g·k + T·k³ (k in rad/px), at the medium view
 * (180 px per metre): gravity a little under real so big waves read clearly, and surface
 * tension that makes ripples shorter than about a finger's width run fast.
 */
const WAVE_G = 700;
const WAVE_T = 2300;
/** Damping of mode k, 1/s: a floor for the long waves plus a k² term that eats fine ripples first. */
const DAMP_BASE = 0.28;
const DAMP_VISCOUS = 0.9;
/** How strongly a sloped surface pushes the water sideways, px/s² per unit of slope. */
const FLOW_PUSH = 900;
/** Fraction of sideways flow lost per second. */
const FLOW_DECAY = 1.4;
const MAX_FLOW = 220;
/** Pull on flying water at the medium view, px/s². */
const GRAVITY = 1100;
const MAX_DROPLETS = 420;
/** How far crests lean toward each other (Gerstner): 0 round sine waves, 1 sharp peaks. */
const CHOP = 0.85;
/** A crest rising faster than this (px/s, at the medium view) tears off into spray. */
const SHED_SPEED = 330;
/** Seconds after impact that the rebound jet leaps up from the middle of a splash. */
const JET_DELAY = 0.13;
/** Fastest the tank fills or drains, as a fraction of its height per second. */
const FILL_RATE = 0.12;
/** The surface never comes closer than this to the top or bottom of the world, px. */
const EDGE_GAP = 1.5;
/**
 * How much the level drops per px² of water in the air, per px of width. Drops are round,
 * not slabs through the whole tank, so they hold less than their outline suggests.
 */
const AIR_SHARE = 0.3;

/**
 * The sea in side view. The surface is the sum of the tank's standing waves (cosine modes,
 * flat against each side wall). Each mode rings at the frequency real water gives its
 * wavelength, so a disturbance breaks up into short quick ripples ahead of long slow
 * swells; they cross, interfere and bounce off the edges of the deck. Crests are pulled
 * sharp and troughs flattened, as in real waves, and a crest that folds over breaks into
 * foam. Each mode is advanced exactly, so the surface never goes unstable however hard it
 * is hit, and water is conserved: what is thrown into the air lowers the sea until it
 * falls back.
 *
 * Under the surface, a coarse fluid grid (`flow`) holds the water's own currents. An
 * underwater burst pushes water up through the surface, which bulges into a dome; where the
 * surface rises fast enough it tears into flying water. Flying water is a crowd of blobs
 * that cling to their neighbours, so it flies as sheets, strings and clumps, breaks into
 * drops, and starts its own rings where it lands.
 */
/** A wave breaks once its crest rises past this share of the air above the water. */
const BREAK_AIR = 0.7;
/** Or once its height passes this share of the water's depth. */
const BREAK_DEPTH = 0.22;
/** Never taller than this, world px at the medium view. */
const BREAK_MAX = 42;
/** How fast a breaking wave loses height (per second, as a rate of approach to the limit). */
const BREAK_RATE = 6;
/**
 * Real waves can't be steeper than about this (rise per run) before their crests spill;
 * the short waves riding on a steeper patch lose energy until it is back under the limit.
 */
const STEEP_MAX = 0.75;
/** Waves shorter than this (world px at the medium view) are the ones that spill. */
const STEEP_SHORT = 70;

export class Water {
	readonly width: number;
	readonly height: number;
	readonly spacing: number;
	readonly count: number;
	/** Displacement of the surface above each column from the mean, px. Positive is downward. */
	readonly h: Float64Array;
	/** Sideways flow just under each column, px/s. */
	readonly u: Float64Array;
	/** Whitewater on each column, 0..1: churned up by splashes and breaking crests, fading over a few seconds. */
	readonly foam: Float64Array;
	/** Flying water. */
	readonly droplets: Droplet[] = [];
	/** The currents under the surface. */
	readonly flow: Flow;

	/** Current fill, as a fraction of the world height. Eases toward the target. */
	level: number;
	/** Fill the user asked for, before the tide. */
	baseLevel: number;
	/** Tide swing either side of `baseLevel`, as a fraction of the height. 0 turns the tide off. */
	tideAmplitude = 0;
	/** Seconds for one full tide cycle. */
	tidePeriod = 60;

	waveSpeed: number;
	calm: number;
	strength: number;
	/** How close the view is, relative to the medium view. */
	scale: number;
	/** Strength of the idle swell and wind ripples, 0 = a mirror-flat sea. */
	idle = 0;
	/** How far crests lean toward each other (Gerstner): 0 round sine waves, 1 sharp peaks. */
	sharpness = CHOP;
	/** Whether splashes throw water into the air. */
	dropletsEnabled = true;
	/** World y of the sand at x, for the currents. */
	floorY: (x: number) => number;

	private readonly rand: Random;
	private time = 0;
	private flowClock = 0;
	/** The last mode index (the grid's Nyquist wave, never used). */
	private readonly last: number;
	/** cos(π·j·i / last) and sin(π·j·i / last) for mode j at column i, row-major by mode. */
	private readonly basis: Float32Array;
	private readonly sinBasis: Float32Array;
	/** Each mode's amplitude, and its phase partner (rate of change over the ringing frequency). */
	private readonly amp: Float64Array;
	private readonly partner: Float64Array;
	/** Each mode's ringing frequency (rad/s), and its per-step decay·cos and decay·sin. */
	private readonly omega: Float64Array;
	private readonly stepCos: Float64Array;
	private readonly stepSin: Float64Array;
	/**
	 * Per column, before crests are sharpened: height, rising speed of the broad swells (not
	 * the fine ripples, which never tear off as sheets), and sideways shift.
	 */
	private readonly raw: Float64Array;
	private readonly rise: Float64Array;
	private readonly shift: Float64Array;
	/** Spray owed to each column, so a rising crest sheds steadily rather than all at once. */
	private readonly shed: Float64Array;
	/** What the per-step factors were computed for; they are rebuilt when any of it changes. */
	private tuned = "";
	/** Rebound jets and delayed eruptions waiting to happen. */
	private readonly jets: { at: number; x: number; s: number; plume: boolean }[] = [];
	/** Phases of the idle swell and wind ripples, so each tank's sea differs a little. */
	private readonly idlePhase: number[];
	/** Water in the air, px², which lowers the sea until it lands. */
	private airborne = 0;
	/** Spatial hash for neighbouring blobs. */
	private readonly bins = new Map<number, number[]>();

	constructor(options: WaterOptions) {
		this.width = options.width;
		this.height = options.height;
		this.spacing = options.spacing ?? 2;
		this.count = Math.ceil(this.width / this.spacing) + 1;
		const n = this.count;
		this.h = new Float64Array(n);
		this.u = new Float64Array(n);
		this.foam = new Float64Array(n);
		this.raw = new Float64Array(n);
		this.rise = new Float64Array(n);
		this.shift = new Float64Array(n);
		this.shed = new Float64Array(n);
		this.level = this.baseLevel = clamp(options.level ?? 0.6, 0, 1);
		this.waveSpeed = options.waveSpeed ?? 150;
		this.calm = options.calm ?? 0.5;
		this.strength = options.strength ?? 1;
		this.scale = options.scale ?? 1;
		this.rand = options.rand ?? Math.random;
		this.flow = new Flow(this.width, this.height);
		this.floorY = () => this.height;

		this.last = n - 1;
		this.basis = new Float32Array(n * n);
		this.sinBasis = new Float32Array(n * n);
		for (let j = 0; j < n; j++) {
			for (let i = 0; i < n; i++) {
				this.basis[j * n + i] = Math.cos((Math.PI * j * i) / this.last);
				this.sinBasis[j * n + i] = Math.sin((Math.PI * j * i) / this.last);
			}
		}
		this.amp = new Float64Array(n);
		this.partner = new Float64Array(n);
		this.omega = new Float64Array(n);
		this.stepCos = new Float64Array(n);
		this.stepSin = new Float64Array(n);
		this.idlePhase = Array.from({ length: 10 }, () => this.rand() * Math.PI * 2);
	}

	/** The level the tank is filling or draining toward, including the tide. */
	get targetLevel(): number {
		const tide = this.tideAmplitude > 0 ? this.tideAmplitude * Math.sin((2 * Math.PI * this.time) / this.tidePeriod) : 0;
		return clamp(this.baseLevel + tide, 0.04, 1);
	}

	/** World y of the flat surface, before waves, lowered by whatever is in the air. */
	get meanY(): number {
		return clamp(this.height * (1 - this.level) + (this.airborne * AIR_SHARE) / this.width, EDGE_GAP, this.height - EDGE_GAP);
	}

	/** Water in the air, px². */
	get inAir(): number {
		return this.airborne;
	}

	/** World y of the surface at x, waves included. */
	surfaceY(x: number): number {
		const f = clamp(x / this.spacing, 0, this.count - 1);
		const i = Math.min(Math.floor(f), this.count - 2);
		const t = f - i;
		return clamp(this.meanY + this.h[i] * (1 - t) + this.h[i + 1] * t, EDGE_GAP, this.height - EDGE_GAP);
	}

	/**
	 * Sideways water speed at (x, y), px/s: the waves' own sloshing, strongest just under the
	 * surface and fading with depth, plus the currents. Zero above the water.
	 */
	flowAt(x: number, y: number): number {
		const surface = this.surfaceY(x);
		if (y < surface) return 0;
		const f = clamp(x / this.spacing, 0, this.count - 1);
		const i = Math.min(Math.floor(f), this.count - 2);
		const t = f - i;
		const u = this.u[i] * (1 - t) + this.u[i + 1] * t;
		return u * Math.exp(-(y - surface) / (70 * this.scale)) + this.flow.velocity(x, y)[0];
	}

	/** Vertical water speed at (x, y), px/s, positive downward. Zero above the water. */
	liftAt(x: number, y: number): number {
		if (y < this.surfaceY(x)) return 0;
		return this.flow.velocity(x, y)[1];
	}

	isUnderwater(x: number, y: number): boolean {
		return y > this.surfaceY(x);
	}

	/**
	 * Something dropped onto the surface at x: a dent that rings outward, a crown of water
	 * thrown out to both sides and, a moment later, a rebound jet from the middle.
	 */
	splash(x: number, strength: number, droplets = this.dropletsEnabled): void {
		const s = strength * this.strength;
		if (s <= 0) return;
		const z = this.scale;
		this.impulse(x, 260 * s * Math.sqrt(z), 7 * z);
		this.flow.push(x, this.surfaceY(x) + 10 * z, 0, 120 * s * z, 24 * z);
		this.addFoam(x, Math.min(1, 0.6 * s), 8 * z);
		if (!droplets) return;
		const y = this.surfaceY(x);
		const lift = Math.sqrt(Math.min(s, 2.5));
		// The crown: a ring of sheet flung up and outward that tears into drops.
		const crown = Math.round(16 + 14 * Math.min(s, 2));
		for (let i = 0; i < crown; i++) {
			const side = i % 2 === 0 ? -1 : 1;
			const tilt = 0.3 + this.rand() * 0.55;
			const speed = (200 + this.rand() * 170) * lift * z;
			this.drop(x + side * (3 + this.rand() * 4) * z, y - 0.5, side * speed * Math.sin(tilt), -speed * Math.cos(tilt), (0.9 + this.rand() * 1.1) * Math.sqrt(z));
		}
		this.jets.push({ at: this.time + JET_DELAY * Math.sqrt(z), x, s, plume: false });
	}

	/**
	 * An underwater explosion at (x, y): water rushes out from it, lifting the surface above
	 * into a dome that bursts into a plume of flying water. Deeper bursts lift a wider, lower
	 * dome and throw less.
	 */
	blast(x: number, y: number, strength: number): void {
		const s = strength * this.strength;
		if (s <= 0) return;
		const z = this.scale;
		const surface = this.surfaceY(x);
		const depth = Math.max(0, y - surface);
		// The gas pocket shoves aside about a third of a key's worth of water.
		this.flow.burst(x, Math.max(y, surface + 8 * z), 1500 * s * z * z, (30 + depth * 0.2) * z);
		// The plume breaks the surface once the pressure wave and the gas get there.
		const reach = Math.exp(-depth / (240 * z));
		if (this.dropletsEnabled && reach > 0.15) this.jets.push({ at: this.time + 0.05 + depth / (900 * z), x, s: s * reach, plume: true });
		else this.impulse(x, -320 * s * reach * Math.sqrt(z), (10 + depth * 0.1) * z);
	}

	/** A small local disturbance with no flying water, such as a bubble popping. */
	ripple(x: number, speed: number, width = 3): void {
		this.impulse(x, speed * this.strength * Math.sqrt(this.scale), width * this.scale);
	}

	/** A broad, gentle heave of the surface at x with no spray: a beat in the music. */
	swell(x: number, strength: number): void {
		const s = strength * this.strength;
		if (s <= 0) return;
		const z = this.scale;
		this.impulse(x, 110 * s * Math.sqrt(z), 20 * z);
	}

	/** Rocks the whole tank so the water sloshes slowly from side to side. */
	slosh(strength: number): void {
		const s = 20 * strength * this.strength * this.scale * (this.rand() < 0.5 ? -1 : 1);
		this.tune(1 / 60);
		this.partner[1] += s / this.omega[1];
	}

	/** Roughens the surface in proportion to `amount` (0..1) for `dt` seconds, used for loud music. */
	chop(amount: number, dt: number): void {
		if (amount <= 0) return;
		let hits = 10 * amount * dt;
		while (hits > 0) {
			if (this.rand() < hits) this.impulse(this.rand() * this.width, (this.rand() - 0.5) * 90 * amount * this.strength * Math.sqrt(this.scale), 9 * this.scale);
			hits -= 1;
		}
	}

	step(dt: number): void {
		this.time += dt;
		const target = this.targetLevel;
		const maxMove = FILL_RATE * dt;
		this.level += clamp(target - this.level, -maxMove, maxMove);

		// The currents change slowly, so they are solved at half the rate.
		this.flowClock += dt;
		if (this.flowClock >= 1 / 31) {
			this.flow.step(this.flowClock, (x) => this.surfaceY(x), this.floorY);
			this.flowClock = 0;
		}
		this.lift(dt);
		this.stepModes(dt);
		this.breakWaves(dt);
		this.spillSteep(dt);
		this.addIdle();
		this.sharpen();
		this.limitDepth();
		this.shedSpray(dt);

		// Water runs downhill: from where the surface is high (small h) to where it is low.
		const n = this.count;
		const { h, u } = this;
		const keep = Math.exp(-FLOW_DECAY * dt);
		for (let i = 1; i < n - 1; i++) {
			const slope = (h[i + 1] - h[i - 1]) / (2 * this.spacing);
			u[i] = clamp((u[i] + FLOW_PUSH * slope * dt) * keep, -MAX_FLOW, MAX_FLOW);
		}
		u[0] = u[n - 1] = 0;

		const fade = Math.exp(-0.45 * dt);
		for (let i = 0; i < n; i++) this.foam[i] *= fade;

		for (let k = this.jets.length - 1; k >= 0; k--) {
			const jet = this.jets[k];
			if (jet.at > this.time) continue;
			this.jets.splice(k, 1);
			if (jet.plume) this.plume(jet.x, jet.s);
			else this.jet(jet.x, jet.s);
		}
		this.stepDroplets(dt);
	}

	/** Adds whitewater in a bell shape around x. */
	addFoam(x: number, amount: number, width: number): void {
		const reach = Math.ceil((width * 2.5) / this.spacing);
		const center = Math.round(x / this.spacing);
		for (let i = Math.max(0, center - reach); i <= Math.min(this.count - 1, center + reach); i++) {
			const d = (i * this.spacing - x) / width;
			this.foam[i] = Math.min(1, this.foam[i] + amount * Math.exp(-d * d));
		}
	}

	/** Whitewater at x, 0..1. */
	foamAt(x: number): number {
		const f = clamp(x / this.spacing, 0, this.count - 1);
		const i = Math.min(Math.floor(f), this.count - 2);
		const t = f - i;
		return this.foam[i] * (1 - t) + this.foam[i + 1] * t;
	}

	/** True once the surface is flat to within `tolerance` px, nothing is moving and the level has reached its target. */
	isCalm(tolerance = 0.25): boolean {
		if (this.droplets.length > 0 || this.jets.length > 0 || this.flow.moving || Math.abs(this.level - this.targetLevel) > 1e-6) return false;
		for (let i = 0; i < this.count; i++) if (Math.abs(this.h[i]) > tolerance) return false;
		return true;
	}

	/** Rebuilds each mode's frequency and per-step rotation when the step, view or knobs change. */
	private tune(dt: number): void {
		const key = `${dt}|${this.scale}|${this.calm}|${this.waveSpeed}`;
		if (key === this.tuned) return;
		this.tuned = key;
		const z = this.scale;
		const speed = this.waveSpeed / 150;
		const g = WAVE_G * z * speed * speed;
		const T = WAVE_T * z * z * speed * speed;
		const calm = Math.pow(10, clamp(this.calm, 0, 1) - 0.5);
		for (let j = 1; j < this.last; j++) {
			const k = (Math.PI * j) / (this.last * this.spacing);
			const w2 = g * k + T * k * k * k;
			const kz = k * z;
			const gamma = (DAMP_BASE + DAMP_VISCOUS * kz * kz) * calm;
			const wd = Math.sqrt(Math.max(w2 - gamma * gamma, 0.01 * w2));
			this.omega[j] = wd;
			const decay = Math.exp(-gamma * dt);
			this.stepCos[j] = decay * Math.cos(wd * dt);
			this.stepSin[j] = decay * Math.sin(wd * dt);
		}
	}

	/**
	 * Water rising or sinking under the surface hands its motion to the surface: a burst
	 * below lifts a dome, which then falls back under gravity and rings outward as waves.
	 * The momentum leaves the currents as it enters the surface, so nothing is counted twice.
	 */
	private lift(dt: number): void {
		if (!this.flow.moving) return;
		const n = this.count;
		const push = new Float64Array(n);
		const share = Math.min(1, 9 * dt);
		const cellCols = Math.max(1, Math.round(this.flow.cell / this.spacing));
		let any = false;
		for (let i = 0; i < n; i += cellCols) {
			const x = i * this.spacing;
			const w = this.flow.takeSurface(x, this.surfaceY(x), share);
			if (Math.abs(w) < 0.3) continue;
			for (let c = i; c < Math.min(n, i + cellCols); c++) push[c] = w * (c === 0 || c === n - 1 ? 0.5 : 1);
			any = true;
		}
		if (!any) return;
		this.tune(dt);
		const norm = 2 / this.last;
		for (let j = 1; j < this.last; j++) {
			const row = j * n;
			let sum = 0;
			for (let i = 0; i < n; i++) if (push[i] !== 0) sum += push[i] * this.basis[row + i];
			this.partner[j] += (norm * sum) / this.omega[j];
		}
	}

	/** Advances every mode exactly by dt, then rebuilds the surface, its rising speed and its sideways shift. */
	private stepModes(dt: number): void {
		this.tune(dt);
		const n = this.count;
		const { amp, partner, stepCos, stepSin, basis, sinBasis, raw, rise, shift, omega } = this;
		raw.fill(0);
		rise.fill(0);
		shift.fill(0);
		// Waves longer than about 30 px (at the medium view) count as broad swells.
		const broad = (2 * this.last * this.spacing) / (30 * this.scale);
		for (let j = 1; j < this.last; j++) {
			const a = amp[j];
			const p = partner[j];
			if (a === 0 && p === 0) continue;
			const na = a * stepCos[j] + p * stepSin[j];
			const np = p * stepCos[j] - a * stepSin[j];
			if (Math.abs(na) < 1e-7 && Math.abs(np) < 1e-7) {
				amp[j] = partner[j] = 0;
				continue;
			}
			amp[j] = na;
			partner[j] = np;
			const speed = j < broad ? np * omega[j] : 0;
			const row = j * n;
			for (let i = 0; i < n; i++) {
				raw[i] += na * basis[row + i];
				rise[i] += speed * basis[row + i];
				if (j < broad) shift[i] += na * sinBasis[row + i];
			}
		}
	}

	/**
	 * Adds a sea that never quite rests when `idle` is on: a slow heave as long swells pass
	 * under the deck, shorter swells rolling in from the left with a weaker set crossing
	 * them, and patches of fine wind ripples that come and go with the gusts.
	 */
	private addIdle(): void {
		if (this.idle <= 0) return;
		const { raw, rise, shift } = this;
		const n = this.count;
		const z = this.scale;
		const t = this.time;
		const ph = this.idlePhase;
		const A = this.idle * z;
		const dx = this.spacing;
		// Sets of bigger swells come and go every half minute or so.
		const sets = 0.75 + 0.35 * Math.sin(t * 0.21 + ph[7]) * Math.sin(t * 0.13 + ph[8]);
		const add = (length: number, height: number, dir: number, phase: number, gust: Float64Array | undefined) => {
			const k = (2 * Math.PI) / (length * z);
			const w = Math.sqrt(WAVE_G * z * k + WAVE_T * z * z * k * k * k);
			const a = height * A;
			// Walk along the columns by rotating (cos, sin) one column's worth of phase at a time.
			const c1 = Math.cos(dir * k * dx);
			const s1 = Math.sin(dir * k * dx);
			let c = Math.cos(-w * t + phase);
			let sn = Math.sin(-w * t + phase);
			for (let i = 0; i < n; i++) {
				if (gust) raw[i] += a * gust[i] * sn;
				else {
					raw[i] += a * sn;
					rise[i] -= a * w * c;
					shift[i] -= dir * a * c;
				}
				const nc = c * c1 - sn * s1;
				sn = sn * c1 + c * s1;
				c = nc;
			}
		};
		add(900, 3.2 * sets, 1, ph[9], undefined);
		add(170, 2.6 * sets, 1, ph[0], undefined);
		add(105, 1.3, 1, ph[1], undefined);
		add(130, 0.9, -1, ph[2], undefined);
		// Patches of fine wind ripples come and go with the gusts.
		const gust = (this.gust ??= new Float64Array(n));
		for (let i = 0; i < n; i++) {
			const x = i * dx;
			gust[i] = Math.max(0, Math.sin(x / (70 * z) + t * 0.23 + ph[3]) * Math.sin(x / (43 * z) - t * 0.17 + ph[4]));
		}
		add(11, 0.32, 1, ph[5], gust);
		add(16, 0.26, 1, ph[6], gust);
	}

	private gust: Float64Array | undefined;

	/**
	 * Real crests are sharp and troughs flat: each bit of surface leans toward the nearest
	 * crest (Gerstner). The shifted surface is laid back onto the columns; where it folds
	 * over itself the crest is breaking, which churns up foam.
	 */
	/**
	 * Waves can only grow so tall before they break. A crest can't climb much further than
	 * the air above the water allows, nor a trough dig more than a fraction of the depth;
	 * past that, the wave topples and its energy goes into whitewater within a fraction of
	 * a second. Without this, a splash in a nearly full tank throws walls of water to the
	 * top of the deck that slosh for many seconds.
	 */
	private breakWaves(dt: number): void {
		const { raw, rise, shift, amp, partner } = this;
		const n = this.count;
		let peak = 0;
		let at = 0;
		for (let i = 0; i < n; i++) {
			const a = Math.abs(raw[i]);
			if (a > peak) {
				peak = a;
				at = i;
			}
		}
		const z = this.scale;
		const mean = this.meanY;
		const limit = clamp(Math.min(mean * BREAK_AIR, (this.height - mean) * BREAK_DEPTH), 4 * z, BREAK_MAX * z);
		if (peak <= limit) return;
		const f = Math.pow(limit / peak, Math.min(1, dt * BREAK_RATE));
		for (let j = 1; j < this.last; j++) {
			amp[j] *= f;
			partner[j] *= f;
		}
		for (let i = 0; i < n; i++) {
			raw[i] *= f;
			rise[i] *= f;
			shift[i] *= f;
		}
		this.addFoam(at * this.spacing, Math.min(0.5, (peak / limit - 1) * 0.6), 6 * z);
	}

	/** Spills the short waves on any patch steeper than real water allows. */
	private spillSteep(dt: number): void {
		// Round, linear waves (no sharpening) are kept exactly linear.
		if (this.sharpness <= 0) return;
		const { raw, amp, partner } = this;
		const n = this.count;
		let steep = 0;
		let at = 0;
		for (let i = 1; i < n; i++) {
			const s = Math.abs(raw[i] - raw[i - 1]);
			if (s > steep) {
				steep = s;
				at = i;
			}
		}
		steep /= this.spacing;
		if (steep <= STEEP_MAX) return;
		const f = Math.pow(STEEP_MAX / steep, Math.min(1, dt * 10));
		const first = Math.max(2, Math.floor((2 * this.last * this.spacing) / (STEEP_SHORT * this.scale)));
		for (let j = first; j < this.last; j++) {
			amp[j] *= f;
			partner[j] *= f;
		}
		this.addFoam(at * this.spacing, Math.min(0.3, (steep / STEEP_MAX - 1) * 0.3), 5 * this.scale);
	}

	private sharpen(): void {
		const folds = sharpenSurface(this.raw, this.shift, this.h, this.spacing, this.width, this.sharpness);
		for (const i of folds) this.foam[i] = Math.min(1, this.foam[i] + 0.08);
	}

	/**
	 * Water can never sink below the sand: in shallow water a deep trough flattens out over
	 * the bottom and churns into foam, the way waves break on a shore.
	 */
	private limitDepth(): void {
		const mean = this.meanY;
		const soft = 4 * this.scale;
		for (let i = 0; i < this.count; i++) {
			const depth = this.floorY(i * this.spacing) - mean;
			const most = depth - Math.max(4, 0.35 * depth);
			const knee = most - soft;
			if (this.h[i] <= knee) continue;
			this.h[i] = knee + soft * (1 - Math.exp(-(this.h[i] - knee) / soft));
			this.foam[i] = Math.min(1, this.foam[i] + 0.02);
		}
	}

	/** A crest rising faster than water can hold together tears off into flying water. */
	private shedSpray(dt: number): void {
		if (!this.dropletsEnabled) return;
		const z = this.scale;
		const limit = SHED_SPEED * Math.sqrt(z);
		for (let i = 1; i < this.count - 1; i++) {
			const up = -this.rise[i];
			if (up < limit || this.raw[i] > 0) {
				this.shed[i] = 0;
				continue;
			}
			// A blob roughly every few px of crest per frame while it races upward.
			this.shed[i] += dt * 22 * ((up - limit) / limit + 0.3);
			while (this.shed[i] >= 1) {
				this.shed[i] -= 1;
				const x = i * this.spacing + (this.rand() - 0.5) * this.spacing;
				const slope = (this.h[i + 1] - this.h[i - 1]) / (2 * this.spacing);
				this.drop(x, this.surfaceY(x) - 0.5, -slope * up * 0.5 + (this.rand() - 0.5) * 30 * z, -up * (0.9 + this.rand() * 0.35), (1 + this.rand() * 1.2) * Math.sqrt(z));
			}
		}
	}

	/**
	 * Gives the surface a vertical kick of `speed` (px/s, positive down) around x: a dent
	 * `width` px wide with a raised rim either side that adds up to nothing, the way a dropped
	 * stone pushes water out of its way. Its energy goes into waves about the size of the dent,
	 * not into a slow slop of the whole tank.
	 */
	private impulse(x: number, speed: number, width: number): void {
		if (speed === 0) return;
		this.tune(1 / 60);
		const n = this.count;
		const reach = Math.ceil((width * 3.5) / this.spacing);
		const center = Math.round(x / this.spacing);
		const lo = Math.max(0, center - reach);
		const hi = Math.min(n - 1, center + reach);
		const kick = new Float64Array(hi - lo + 1);
		for (let i = lo; i <= hi; i++) {
			const d = (i * this.spacing - x) / width;
			// End columns count half in the cosine transform.
			kick[i - lo] = speed * (1 - 2 * d * d) * Math.exp(-d * d) * (i === 0 || i === n - 1 ? 0.5 : 1);
		}
		const norm = 2 / this.last;
		for (let j = 1; j < this.last; j++) {
			const row = j * n;
			let sum = 0;
			for (let i = lo; i <= hi; i++) sum += kick[i - lo] * this.basis[row + i];
			this.partner[j] += (norm * sum) / this.omega[j];
		}
	}

	/** The rebound jet: a column of water thrown nearly straight up, the top fastest. */
	private jet(x: number, s: number): void {
		const z = this.scale;
		const y = this.surfaceY(x);
		const lift = Math.sqrt(Math.min(s, 2.5));
		const count = Math.round(5 + 4 * Math.min(s, 2));
		for (let i = 0; i < count; i++) {
			const speed = (180 + 55 * (count - i) + this.rand() * 30) * lift * z;
			this.drop(x + (this.rand() - 0.5) * 2 * z, y - 0.5, (this.rand() - 0.5) * 30 * z, -speed, (1.1 + 0.8 * (i / count) + this.rand() * 0.4) * Math.sqrt(z));
		}
		this.impulse(x, -140 * lift * Math.sqrt(z), 4 * z);
	}

	/**
	 * A burst breaking the surface: a dome that blows out into a fountain of water, the
	 * middle thrown highest, fanning out to the sides.
	 */
	private plume(x: number, s: number): void {
		const z = this.scale;
		const lift = Math.sqrt(Math.min(s, 2.5));
		const count = Math.round(75 + 70 * Math.min(s, 2));
		const width = (15 + 8 * lift) * z;
		for (let i = 0; i < count; i++) {
			const across = (this.rand() + this.rand() - 1) * 1.1;
			const px = x + across * width;
			const core = Math.max(0, 1 - Math.abs(across));
			// A fan of water: a tall core column (the fastest leaves the top of the deck, as in
			// Ball Pit), sheets flung out to the sides, and a spray of loose drops.
			const speed = (150 + 380 * core * core * core + this.rand() * 170) * lift * Math.sqrt(z);
			const angle = across * 0.8 + (this.rand() - 0.5) * 0.35;
			const fine = this.rand() < 0.3;
			this.drop(px, this.surfaceY(px) - 0.5, Math.sin(angle) * speed * (fine ? 1.25 : 1), -Math.cos(angle) * speed * (fine ? 1.1 : 1), (fine ? 0.6 + this.rand() * 0.5 : 1.2 + this.rand() * 1.6) * Math.sqrt(z));
		}
		this.impulse(x, -170 * lift * Math.sqrt(z), width * 1.2);
		this.addFoam(x, Math.min(1, 0.8 * s), width * 1.4);
	}

	private drop(x: number, y: number, vx: number, vy: number, r: number): void {
		if (this.droplets.length >= MAX_DROPLETS) return;
		this.droplets.push({ x, y, vx, vy, r });
		this.airborne += Math.PI * r * r;
	}

	/**
	 * Flying water: falls, feels a little air drag, and clings to its neighbours with a
	 * short-range pull and push (surface tension) and shared motion (viscosity), so it flies
	 * as sheets and strings that neck and break into drops. Drops that touch can merge.
	 * Landing gives the water back to the sea with rings sized by its momentum.
	 */
	private stepDroplets(dt: number): void {
		const drops = this.droplets;
		if (drops.length === 0) {
			this.airborne = 0;
			return;
		}
		const z = this.scale;
		this.cohere(dt);
		const gravity = GRAVITY * z;
		const drag = Math.exp(-0.35 * dt);
		for (let i = drops.length - 1; i >= 0; i--) {
			const d = drops[i];
			d.vy += gravity * dt;
			d.vx *= drag;
			d.vy *= drag;
			d.x += d.vx * dt;
			d.y += d.vy * dt;
			if (d.x < d.r) {
				d.x = d.r;
				d.vx = Math.abs(d.vx) * 0.3;
			} else if (d.x > this.width - d.r) {
				d.x = this.width - d.r;
				d.vx = -Math.abs(d.vx) * 0.3;
			}
			if (d.vy > 0 && d.y >= this.surfaceY(d.x)) {
				// Each drop starts its own set of rings, sized by its momentum; big fast
				// ones kick up a little spray of their own.
				const r = d.r / Math.sqrt(z);
				this.impulse(d.x, d.vy * 0.035 * r * r, (2.5 + r * 1.6) * z);
				this.addFoam(d.x, 0.06 * r, (2 + r) * z);
				this.airborne -= Math.PI * d.r * d.r;
				drops.splice(i, 1);
				if (r > 2.2 && d.vy > 420 * Math.sqrt(z) && this.rand() < 0.5) {
					for (let k = 0; k < 2; k++) {
						const side = k === 0 ? -1 : 1;
						this.drop(d.x + side * d.r, this.surfaceY(d.x) - 0.5, side * d.vy * 0.25, -d.vy * 0.3, d.r * 0.4);
					}
				}
			}
		}
		if (drops.length === 0 || this.airborne < 0) this.airborne = Math.max(0, drops.reduce((a, d) => a + Math.PI * d.r * d.r, 0));
	}

	private cohere(dt: number): void {
		const drops = this.droplets;
		const z = this.scale;
		const cell = 7 * Math.sqrt(z);
		const bins = this.bins;
		bins.clear();
		for (let i = 0; i < drops.length; i++) {
			const key = Math.floor(drops[i].x / cell) * 4096 + Math.floor((drops[i].y + 4096) / cell);
			let list = bins.get(key);
			if (!list) bins.set(key, (list = []));
			list.push(i);
		}
		const dead = new Set<number>();
		for (let i = 0; i < drops.length; i++) {
			if (dead.has(i)) continue;
			const a = drops[i];
			const bx = Math.floor(a.x / cell);
			const by = Math.floor((a.y + 4096) / cell);
			for (let ox = -1; ox <= 1; ox++) {
				for (let oy = -1; oy <= 1; oy++) {
					const list = bins.get((bx + ox) * 4096 + by + oy);
					if (!list) continue;
					for (const j of list) {
						if (j <= i || dead.has(j)) continue;
						const b = drops[j];
						const dx = b.x - a.x;
						const dy = b.y - a.y;
						const d = Math.hypot(dx, dy) || 1e-3;
						const rest = (a.r + b.r) * 1.05;
						const reach = rest * 1.9;
						if (d > reach) continue;
						const ma = a.r * a.r;
						const mb = b.r * b.r;
						// Small drops that touch become one, keeping their water and momentum.
						if (d < (a.r + b.r) * 0.55 && Math.sqrt(ma + mb) < 3.2 * Math.sqrt(z)) {
							a.x = (a.x * ma + b.x * mb) / (ma + mb);
							a.y = (a.y * ma + b.y * mb) / (ma + mb);
							a.vx = (a.vx * ma + b.vx * mb) / (ma + mb);
							a.vy = (a.vy * ma + b.vy * mb) / (ma + mb);
							a.r = Math.sqrt(ma + mb);
							dead.add(j);
							continue;
						}
						// Pushed apart when squeezed, drawn together when stretched, gone when torn:
						// water flying apart fast breaks rather than snapping back.
						const nx0 = dx / d;
						const ny0 = dy / d;
						const apart = (b.vx - a.vx) * nx0 + (b.vy - a.vy) * ny0;
						const stretch = (d - rest) / rest;
						if (stretch > 0 && apart > 70 * Math.sqrt(z)) continue;
						const pull = (stretch < 0 ? 3000 : 1400 * (1 - (d - rest) / (reach - rest))) * stretch * dt * z;
						const nx = dx / d;
						const ny = dy / d;
						const ka = (2 * mb) / (ma + mb);
						const kb = (2 * ma) / (ma + mb);
						a.vx += nx * pull * ka;
						a.vy += ny * pull * ka;
						b.vx -= nx * pull * kb;
						b.vy -= ny * pull * kb;
						// Neighbours drag each other toward a shared speed.
						const share = Math.min(0.5, 6 * dt);
						const rvx = (b.vx - a.vx) * share;
						const rvy = (b.vy - a.vy) * share;
						a.vx += rvx * ka;
						a.vy += rvy * ka;
						b.vx -= rvx * kb;
						b.vy -= rvy * kb;
					}
				}
			}
		}
		if (dead.size) {
			const keep = drops.filter((_, k) => !dead.has(k));
			drops.length = 0;
			drops.push(...keep);
		}
	}
}

/**
 * Lays a surface whose points are shifted sideways (each by sharpness × shift) back onto
 * evenly spaced columns: raw heights in, sharpened heights out. Where the shifted surface
 * overlaps itself the higher sheet wins. Returns the columns where it folded over.
 */
export function sharpenSurface(raw: ArrayLike<number>, shift: ArrayLike<number>, out: Float64Array, spacing: number, width: number, sharpness: number): number[] {
	const n = out.length;
	const folds: number[] = [];
	out.fill(NaN);
	let prevX = 0;
	for (let i = 0; i < n; i++) {
		const x = clamp(i * spacing + sharpness * shift[i], 0, width);
		if (i > 0) {
			const a = prevX;
			const b = x;
			if (b < a - 0.5 * spacing) folds.push(i);
			const lo = Math.min(a, b);
			const hi = Math.max(a, b);
			const c1 = Math.min(n - 1, Math.floor(hi / spacing));
			for (let c = Math.ceil(lo / spacing); c <= c1; c++) {
				const t = hi - lo < 1e-6 ? 0 : clamp((c * spacing - a) / (b - a), 0, 1);
				const y = raw[i - 1] + (raw[i] - raw[i - 1]) * t;
				if (!(out[c] <= y)) out[c] = y;
			}
		}
		prevX = x;
	}
	for (let c = 0; c < n; c++) if (Number.isNaN(out[c])) out[c] = c > 0 ? out[c - 1] : raw[0];
	return folds;
}

export function clamp(value: number, min: number, max: number): number {
	return value < min ? min : value > max ? max : value;
}
