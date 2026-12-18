import {
	makeCrab,
	makeFish,
	stepCrawler,
	makeJelly,
	makeMermaid,
	scareCrab,
	scareFish,
	scareMermaid,
	stepBubble,
	stepCrab,
	stepEmitter,
	stepFish,
	stepJelly,
	stepMermaid,
} from "./creatures.ts";
import type { Bubble, Crab, Emitter, Fish, Jelly, Mermaid } from "./creatures.ts";
import type { Env } from "./env.ts";
import { makePlant, stepPlant } from "./plants.ts";
import type { Plant, PlantKind } from "./plants.ts";
import type { LookName } from "./looks.ts";
import { mulberry32 } from "./random.ts";
import type { Random } from "./random.ts";
import type { Prop } from "./floor.ts";
import { layoutReef } from "./reef.ts";
import type { ReefPiece } from "./reef.ts";
import { dayPhase } from "./daylight.ts";
import { halfLength, MAX_OF_A_KIND, RESIDENTS, SPECIES, type SpeciesId } from "./shoal.ts";
import { makeOctopus, makeTurtle, scareVisitor, stepOctopus, stepTurtle } from "./visitors.ts";
import type { Visitor } from "./visitors.ts";
import { Water } from "./water.ts";
import { type Boat, makeBoat, stepBoat } from "./boat.ts";
import type { OceanSettings } from "../settings.ts";
import { DEFAULT_SETTINGS, PX_PER_METRE, waterLevelFor } from "../settings.ts";

export type Chest = { x: number; y: number; w: number; h: number };
/** A speck of marine snow. `z` is how far it is from the glass: far specks are dimmer and softer. */
export type Speck = { x: number; y: number; vx: number; size: number; z: number; phase: number };

/** Golden-ratio spacing: point i of a sequence that fills [0, 1) evenly, so adding items fills gaps instead of moving the others. */
const spread = (i: number, offset: number) => (offset + i * 0.6180339887) % 1;

/** Height of the sand floor at its lowest, world px, at the closest-looking scale. */
const SAND_DEPTH = 26;
const SEABED_STEP = 2;

const PLANT_HEIGHT = { small: 0.3, medium: 0.5, large: 0.72 } as const;

/** What grows in each environment, in the order clumps are planted. */
const PLANTS: Record<LookName, readonly PlantKind[]> = {
	tropical: ["kelp", "weed", "grass", "kelp", "grass", "weed"],
	kelp: ["kelp", "grass", "kelp", "kelp"],
	deep: ["fan", "whip", "fan"],
	open: ["grass", "weed"],
	murky: ["grass", "weed", "grass"],
	custom: ["kelp", "weed", "grass", "kelp", "grass", "weed"],
};
/** Peach's bell radius, in sprite pixels. */
const JELLY_BELL = 16;
/** How often each kind of guest is picked: the octopus is rare and the mermaid rarer still. */
const GUEST_WEIGHT = { jelly: 4, turtle: 3, octopus: 1.5, mermaid: 1, ray: 1.4, shark: 1, eel: 1, swordfish: 0.6, angler: 1.5, blobfish: 0.9 } as const;
/** Guests that are big fish passing through, or creeping along the sand. */
const BIG_GUESTS = ["ray", "shark", "eel", "swordfish", "angler", "blobfish"] as const;
type Guest = keyof typeof GUEST_WEIGHT;

/**
 * The whole tank: water, sand and decorations, plants and animals. Layout is seeded, so a
 * given deck size always gets the same scenery, and changing a count adds or removes items
 * without moving the rest.
 */
export class OceanWorld implements Env {
	readonly width: number;
	readonly height: number;
	/** Rows of keys (72 world px each): 3 on a 15-key deck, 4 on an XL. */
	get rows(): number {
		return Math.round(this.height / 72);
	}
	readonly water: Water;
	readonly rand: Random;
	time = 0;
	/** The moment of the day shown, as a fraction from midnight (see daylight.ts). */
	dayPhase = 0.46;
	private clockCheck = -1;

	/** Sand height sampled every SEABED_STEP px. */
	seabed: Float64Array;
	/** World px per metre, from the view distance setting. */
	pxPerMetre = PX_PER_METRE.medium;
	/** Scanned reef life on the sand (unused by the cartoon reef). */
	props: Prop[] = [];
	/** The cartoon reef: rocks, corals, shells and starfish framing the sides. */
	reef: ReefPiece[] = [];
	chest: Chest | undefined;
	/** Bumped whenever the static scenery changes, so renderers can rebuild cached layers. */
	decorVersion = 0;

	plants: Plant[] = [];
	fish: Fish[] = [];
	bubbles: Bubble[] = [];
	emitters: Emitter[] = [];
	crab: Crab | undefined;
	/** Big fish swimming through, and the blobfish creeping along the sand. */
	passers: Fish[] = [];
	/** The fishing boat on the surface. */
	boat: Boat | undefined;
	jellies: Jelly[] = [];
	snow: Speck[] = [];
	/** The mermaid, while she is passing through. */
	mermaid: Mermaid | undefined;
	/** The turtle or octopus, while one is visiting. */
	visitor: Visitor | undefined;
	/** Seconds until the next guest, and which kind came last. */
	visitorWait = 0;
	lastGuest: Guest | undefined;
	/** Seconds until each fish on its way in arrives. */
	fishArrivals: number[] = [];

	settings: OceanSettings;
	readonly seed: number;
	/** Bigger decks get proportionally more plants, fish and vents than a 5 × 3. */
	private readonly scale: number;

	constructor(width: number, height: number, settings: OceanSettings = DEFAULT_SETTINGS, rand: Random = Math.random, seed = 7) {
		this.width = width;
		this.height = height;
		this.rand = rand;
		this.seed = seed;
		this.scale = width / 360;
		this.settings = settings;
		this.water = new Water({ width, height, level: waterLevelFor(settings, this.rows) / 100, rand });
		this.seabed = new Float64Array(Math.ceil(width / SEABED_STEP) + 1);
		this.water.floorY = (x) => this.seabedY(x);
		this.configure(settings, true);
	}

	/** How many times closer than the original 80 px per metre the view is: sizes scale by this. */
	get zoom(): number {
		return this.pxPerMetre / 80;
	}

	/** The sand's gentle undulations, larger and gentler the closer the view. */
	private shapeSeabed(): void {
		const r = mulberry32(this.seed);
		const a = r() * 6;
		const b = r() * 6;
		const c = r() * 6;
		const z = this.zoom;
		const depth = SAND_DEPTH * Math.sqrt(z);
		for (let i = 0; i < this.seabed.length; i++) {
			const x = (i * SEABED_STEP) / z;
			this.seabed[i] = this.height - depth - z * (3 * (1 + Math.sin(x * 0.017 + a)) + 1.6 * Math.sin(x * 0.045 + b) + 0.8 * Math.sin(x * 0.1 + c));
		}
	}

	seabedY(x: number): number {
		const f = Math.max(0, Math.min(x / SEABED_STEP, this.seabed.length - 1));
		const i = Math.min(Math.floor(f), this.seabed.length - 2);
		const t = f - i;
		return this.seabed[i] * (1 - t) + this.seabed[i + 1] * t;
	}

	/** Applies settings, adding, removing or rebuilding only what changed. */
	configure(next: OceanSettings, initial = false): void {
		const prev = this.settings;
		this.settings = next;
		const changed = (...keys: (keyof OceanSettings)[]) => initial || keys.some((k) => prev[k] !== next[k]);

		const w = this.water;
		// "Mostly underwater" keeps just a sliver of sky and surface at the top.
		const level = waterLevelFor(next, this.rows);
		w.baseLevel = (next.above === "underwater" ? Math.max(level, 90) : level) / 100;
		w.strength = next.waveStrength;
		w.calm = next.waveCalm;
		w.dropletsEnabled = next.droplets;
		w.tideAmplitude = next.tide ? next.tideHeight / 100 : 0;
		w.tidePeriod = next.tidePeriod;

		// A new view distance rescales everything.
		const view = changed("viewDistance");
		if (view) {
			this.pxPerMetre = PX_PER_METRE[next.viewDistance];
			this.shapeSeabed();
			this.jellies = [];
			this.mermaid = undefined;
			this.visitor = undefined;
		}
		const m = this.pxPerMetre;
		// Waves, ripples and spray are sized for the medium view, and the sea is never mirror-flat.
		w.scale = m / PX_PER_METRE.medium;
		w.idle = 1;
		if (view || changed("coral", "coralAmount", "chest", "starfish", "starCount", "shells", "theme")) this.layoutDecor();
		if (view || changed("plants", "plantCount", "plantHeight")) this.layoutPlants();
		if (view || changed("bubbles", "chest", "coral", "coralAmount")) this.layoutEmitters();
		if (view || changed("fish", "fishCount", "fishScale")) this.syncFish();
		if (view || changed("crab")) this.crab = next.crab ? makeCrab(this, 0.15 * m) : undefined;
		if (view || changed("boat")) this.boat = next.boat ? makeBoat(this) : undefined;
		if (view || changed("residentJelly", "jellyCount", "fishScale")) this.syncJellies();
		if (changed("particles", "particleAmount")) this.syncSnow();
		if (changed("visitors", "visitorEvery", "visitJelly", "visitTurtle", "visitOctopus", "visitMermaid", "visitBig") || view) {
			if (!next.visitors || (this.visitor?.kind === "turtle" && !next.visitTurtle) || (this.visitor?.kind === "octopus" && !next.visitOctopus)) this.visitor = undefined;
			if (!next.visitors || !next.visitMermaid) this.mermaid = undefined;
			if (!next.visitors || !next.visitBig) this.passers = [];
			if (!next.visitors || !next.visitJelly) this.jellies = this.jellies.filter((j) => !j.visiting);
			// The first guest turns up fairly soon, so you know they exist.
			if (!this.guestHere()) this.visitorWait = initial ? 25 + this.rand() * 20 : 8 + this.rand() * 8;
		}
		if (!next.bubbles) this.bubbles.length = 0;
	}

	/** A splash at x (dropped onto the surface), which also startles nearby animals. */
	splash(x: number, strength: number, droplets?: boolean): void {
		if (strength <= 0) return;
		this.water.splash(x, strength, droplets);
		const y = this.water.surfaceY(x);
		const radius = 45 + 35 * Math.min(strength * this.water.strength, 2);
		for (const f of this.fish) scareFish(f, x, y, radius);
		if (this.crab) scareCrab(this.crab, x, radius * 0.6);
		if (this.mermaid) scareMermaid(this.mermaid, x, y, radius * 1.5);
		for (const j of this.jellies) if (Math.abs(j.x - x) < radius) j.vy += 25 * strength;
		// A plunging splash drives a cloud of air bubbles down under the surface.
		if (this.settings.bubbles) {
			const s = Math.min(strength * this.water.strength, 2);
			const count = Math.round(8 + 14 * s);
			for (let i = 0; i < count && this.bubbles.length < 160; i++) {
				const r = (0.7 + this.rand() * this.rand() * 2.4) * Math.sqrt(this.zoom / 2.25);
				this.bubbles.push({ x: x + (this.rand() - 0.5) * 12 * s, y: y + 2 + this.rand() * 16 * s, r, phase: this.rand() * 6 });
			}
		}
	}

	/**
	 * An explosion at (x, y), as when a key is pressed: underwater, a pocket of gas blasts the
	 * water aside, scattering the animals and a cloud of bubbles, and the sea above heaves up
	 * and bursts into a fountain. At or above the surface, the surface itself erupts.
	 */
	blast(x: number, y: number, strength: number): void {
		if (strength <= 0) return;
		const z = this.zoom / 2.25;
		const surface = this.water.surfaceY(x);
		const at = Math.max(y, surface + 6 * z);
		this.water.blast(x, at, strength);
		const radius = (70 + 40 * Math.min(strength * this.water.strength, 2)) * z;
		for (const f of this.fish) {
			scareFish(f, x, at, radius);
			// Then curiosity wins: each fish comes back for a look, one after another.
			f.interest = { x, y: at, from: this.time + 1.4 + this.rand() * 1.6, until: this.time + 9 + this.rand() * 3 };
		}
		if (this.crab) scareCrab(this.crab, x, radius * 0.8);
		if (this.visitor) scareVisitor(this.visitor, x, at, radius);
		if (this.mermaid) scareMermaid(this.mermaid, x, at, radius * 1.5);
		for (const j of this.jellies) {
			const d = Math.hypot(j.x - x, j.y - at);
			if (d < radius) {
				j.vx += ((j.x - x) / (d || 1)) * 60 * strength;
				j.vy += ((j.y - at) / (d || 1)) * 60 * strength;
			}
		}
		// The gas breaks up into a burst of bubbles of every size.
		if (this.settings.bubbles) {
			const s = Math.min(strength * this.water.strength, 2);
			const count = Math.round(18 + 22 * s);
			for (let i = 0; i < count && this.bubbles.length < 200; i++) {
				const a = this.rand() * Math.PI * 2;
				const d = Math.sqrt(this.rand()) * 14 * z * (0.6 + s * 0.4);
				const r = (0.8 + this.rand() * this.rand() * 3.4) * Math.sqrt(this.zoom / 2.25);
				this.bubbles.push({ x: x + Math.cos(a) * d, y: at + Math.sin(a) * d, r, phase: this.rand() * 6 });
			}
		}
	}

	step(dt: number): void {
		this.time += dt;
		// The PC clock is read once a second; the other modes are cheap to work out.
		const s0 = this.settings;
		if (s0.timeOfDay !== "clock") this.dayPhase = dayPhase(s0.timeOfDay, s0.cycleMinutes, this.time);
		else if (this.time - this.clockCheck >= 1 || this.clockCheck < 0) {
			this.clockCheck = this.time;
			this.dayPhase = dayPhase("clock", s0.cycleMinutes, this.time);
		}
		const s = this.settings;
		this.water.step(dt);
		for (const p of this.plants) stepPlant(p, this, s.plantSway, dt);
		this.stepFish(dt);
		if (s.bubbles) for (const e of this.emitters) stepEmitter(e, this, s.bubbleRate, this.bubbles, dt);
		this.bubbles = this.bubbles.filter((b) => stepBubble(b, this, dt));
		if (this.crab) stepCrab(this.crab, this, dt);
		if (this.boat) stepBoat(this.boat, this, dt);
		this.jellies = this.jellies.filter((j) => stepJelly(j, this, dt));
		this.stepSnow(dt);
		this.stepPassers(dt);
		this.stepGuests(dt);
	}

	/**
	 * Fish come and go: each stays a while, then swims off the deck, and a little later a
	 * different one swims in from one side or the other.
	 */
	private stepFish(dt: number): void {
		const s = this.settings;
		const before = this.fish.length;
		const all = this.fish;
		this.fish = this.fish.filter((f) => stepFish(f, this, s.fishSpeed * SPECIES[f.species].speed, dt, all));
		for (let i = this.fish.length; i < before; i++) this.fishArrivals.push(3 + this.rand() * 9);
		for (let i = this.fishArrivals.length - 1; i >= 0; i--) {
			this.fishArrivals[i] -= dt;
			if (this.fishArrivals[i] > 0) continue;
			this.fishArrivals.splice(i, 1);
			const species = this.newSpecies();
			this.fish.push(makeFish(this, this.fishSize(species), species, this.rand() < 0.5 ? -1 : 1));
		}
	}

	/** Half a fish's length, world px: by how long the species really is, at the chosen size. */
	fishSize(species: SpeciesId): number {
		return halfLength(species, this.settings.fishScale);
	}

	/**
	 * The next resident to swim in: a species not in the tank yet if there is one, otherwise
	 * one with fewer than MAX_OF_A_KIND here.
	 */
	private newSpecies(): SpeciesId {
		const count = new Map<SpeciesId, number>();
		for (const f of this.fish) count.set(f.species, (count.get(f.species) ?? 0) + 1);
		const absent = RESIDENTS.filter((id) => !count.has(id));
		const room = RESIDENTS.filter((id) => (count.get(id) ?? 0) < MAX_OF_A_KIND);
		// (The tank is capped so there is always room; the last fallback is only a safeguard.)
		const pool = absent.length ? absent : room.length ? room : RESIDENTS;
		return pool[Math.floor(this.rand() * pool.length)];
	}

	/** True while a guest of any kind is on the deck (or on its way off it). */
	private guestHere(): boolean {
		return this.visitor !== undefined || this.mermaid !== undefined || this.passers.length > 0 || this.jellies.some((j) => j.visiting);
	}

	/** True between dusk and dawn. */
	get night(): boolean {
		return this.dayPhase < 0.23 || this.dayPhase > 0.77;
	}

	/** Moves the big visitors along; false once each has gone. */
	private stepPassers(dt: number): void {
		const s = this.settings;
		this.passers = this.passers.filter((f) => {
			if (f.guest === "crawler") return stepCrawler(f, this, dt);
			return stepFish(f, this, s.fishSpeed * SPECIES[f.species].speed, dt);
		});
	}

	/**
	 * One guest at a time swims in from off the deck: a jellyfish or a turtle most often,
	 * the octopus now and then, and the mermaid rarely. Never the same kind twice running
	 * when there is a choice.
	 */
	private stepGuests(dt: number): void {
		const s = this.settings;
		const v = this.visitor;
		if (v) {
			const still = v.kind === "turtle" ? stepTurtle(v, this, dt) : stepOctopus(v, this, dt, this.fish.map((f) => ({ x: f.x, y: f.y })));
			if (!still) this.visitor = undefined;
		}
		if (this.mermaid && !stepMermaid(this.mermaid, this, dt, s.bubbles ? this.bubbles : undefined)) this.mermaid = undefined;
		if (this.guestHere()) {
			this.visitorWait = s.visitorEvery * 60 * (0.5 + this.rand());
			return;
		}
		if (!s.visitors) return;
		this.visitorWait -= dt;
		if (this.visitorWait > 0) return;
		const home = this.reef.find((p) => p.home);
		const big = (g: Guest) => (BIG_GUESTS as readonly string[]).includes(g);
		const allowed = (Object.keys(GUEST_WEIGHT) as Guest[]).filter(
			(g) =>
				(g === "jelly" && s.visitJelly) ||
				(g === "turtle" && s.visitTurtle) ||
				(g === "octopus" && s.visitOctopus && home !== undefined) ||
				(g === "mermaid" && s.visitMermaid) ||
				(big(g) && s.visitBig && (g !== "angler" || this.night)),
		);
		const pool = allowed.length > 1 ? allowed.filter((g) => g !== this.lastGuest) : allowed;
		if (!pool.length) return;
		const total = pool.reduce((sum, g) => sum + GUEST_WEIGHT[g], 0);
		let pick = this.rand() * total;
		const guest = pool.find((g) => (pick -= GUEST_WEIGHT[g]) < 0) ?? pool[pool.length - 1];
		this.spawnGuest(guest);
		this.lastGuest = guest;
		// No room in shallow water: try again a little later.
		if (!this.guestHere()) this.visitorWait = 20;
	}

	/** Sends a guest of this kind in from off the deck now. */
	spawnGuest(guest: Guest): void {
		const m = this.pxPerMetre;
		const home = this.reef.find((p) => p.home);
		if (guest === "jelly") this.jellies.push(makeJelly(this, JELLY_BELL * this.settings.fishScale, this.rand() < 0.5 ? 1 : -1));
		else if (guest === "turtle") this.visitor = makeTurtle(this, 0.5 * m);
		else if (guest === "octopus" && home) this.visitor = makeOctopus(home, 0.1 * m, this);
		// About 1.5 m long, but never wider than most of the deck.
		else if (guest === "mermaid") this.mermaid = makeMermaid(this, Math.min(1.5 * m, this.width * 0.62));
		else {
			const id = guest as SpeciesId;
			const from = this.rand() < 0.5 ? -1 : 1;
			const fish = makeFish(this, this.fishSize(id), id, from);
			if (guest === "blobfish") {
				fish.guest = "crawler";
				fish.y = this.seabedY(fish.x) - fish.size * 0.45;
			} else {
				fish.guest = "passer";
				// Straight across and away: it doesn't stay.
				fish.stay = -1;
				// Big fish keep to the lower half of the water.
				const surface = this.water.meanY;
				const floor = this.seabedY(fish.x);
				fish.y = surface + (floor - surface) * (0.45 + this.rand() * 0.3);
			}
			this.passers.push(fish);
		}
	}

	private stepSnow(dt: number): void {
		const w = this.water;
		for (const p of this.snow) {
			p.phase += dt * 0.7;
			const surface = w.surfaceY(p.x);
			const floor = this.seabedY(p.x);
			p.x += (p.vx + Math.sin(p.phase) * 1.2 + w.flowAt(p.x, p.y) * 0.8) * dt;
			p.y += (1.2 + p.size * 0.8) * dt;
			if (p.x < 0) p.x += this.width;
			if (p.x > this.width) p.x -= this.width;
			// Settled specks reappear near the top of the water, so the snow keeps falling.
			if (p.y > floor || p.y < surface) p.y = surface + 2 + this.rand() * Math.max(1, (floor - surface) * 0.5);
		}
	}

	private syncSnow(): void {
		const s = this.settings;
		const target = s.particles ? Math.round(55 * s.particleAmount * this.scale * (this.height / 216)) : 0;
		while (this.snow.length > target) this.snow.pop();
		while (this.snow.length < target) {
			const x = this.rand() * this.width;
			const top = this.water.surfaceY(x);
			const y = top + this.rand() * Math.max(1, this.seabedY(x) - top);
			this.snow.push({ x, y, vx: (this.rand() - 0.5) * 2, size: 0.3 + this.rand() * this.rand() * 1.1, z: this.rand(), phase: this.rand() * 6 });
		}
	}

	private layoutDecor(): void {
		const s = this.settings;
		const r = mulberry32(this.seed + 1);
		this.reef = layoutReef(this, s, this.seed, this.pxPerMetre);
		this.chest = undefined;
		if (s.chest) {
			// A small chest, about 45 cm wide.
			const w = 0.45 * this.pxPerMetre;
			const x = this.width * (0.3 + r() * 0.12);
			this.chest = { x, y: this.seabedY(x) + 6 * this.zoom, w, h: w * 0.7 };
		}
		this.decorVersion++;
	}

	private layoutPlants(): void {
		const s = this.settings;
		const r = mulberry32(this.seed + 3);
		const count = s.plants ? Math.round(s.plantCount * this.scale) : 0;
		const maxHeight = (this.height - SAND_DEPTH * Math.sqrt(this.zoom)) * PLANT_HEIGHT[s.plantHeight];
		const m = this.pxPerMetre;
		const z = this.zoom / 2.25;
		const cycle = PLANTS[s.theme];
		this.plants = [];
		// Plants frame the scene: they grow in the side clusters, leaving the middle open.
		const groups = Math.max(1, Math.round(this.width / 360));
		const span = this.width / groups;
		for (let i = 0; i < count; i++) {
			const kind = cycle[i % cycle.length];
			const g = Math.floor(i / 2) % groups;
			const left = i % 2 === 0;
			const u = spread(Math.floor(i / 2), 0.37);
			const x = g * span + (left ? 0.03 + 0.25 * u : 0.97 - 0.25 * u) * span + (r() - 0.5) * 6;
			const far = this.seabedY(x);
			const sand = this.height - far;
			// Rooted anywhere from the back of the sand to about halfway toward us; tall kelp stays back.
			const ground = sand * (kind === "kelp" ? 0.03 + r() * 0.15 : 0.04 + r() * 0.4);
			const color = Math.floor(r() * 1000);
			const vary = 0.8 + r() * 0.4;
			const phase = r() * 6;
			const root = far + ground;
			if (kind === "kelp" && s.theme === "kelp") {
				// Giant kelp reaches most of the way up toward the surface.
				const column = root - this.height * (1 - this.water.baseLevel);
				const reach = { small: 0.5, medium: 0.78, large: 0.92 }[s.plantHeight];
				this.plants.push(makePlant(kind, x, root, Math.max(maxHeight * 0.6, column * reach * (0.85 + r() * 0.15)), 14, color, 6 * z, phase, { ground }));
			} else if (kind === "fan") {
				const h = Math.min(maxHeight, 0.3 * m * vary);
				this.plants.push(makePlant(kind, x, root, h, 5, color, 3 * z, phase, { ground, stiff: 0.6, span: h * (0.8 + r() * 0.3) }));
			} else if (kind === "kelp") {
				// A cartoon kelp ribbon, a little over a key tall.
				this.plants.push(makePlant(kind, x, root, maxHeight * 1.1 * vary, 10, color, 6 * z, phase, { ground }));
			} else if (kind === "weed") {
				this.plants.push(makePlant(kind, x, root, maxHeight * 0.8 * vary, 7, color, 4 * z, phase, { ground, stiff: 0.15 }));
			} else if (kind === "whip") {
				const h = Math.min(maxHeight * 0.9, 0.38 * m * vary);
				this.plants.push(makePlant(kind, x, root, h, 7, color, 2.4 * z, phase, { ground, stiff: 0.22, span: 0.12 * m }));
			} else if (kind === "grass") {
				// A bed of seagrass: many blades along a stretch of sand.
				this.plants.push(makePlant(kind, x, root, maxHeight * 0.5 * vary, 8, color, 4.2 * z, phase, { ground, span: 0.32 * m * vary }));
			} else {
				this.plants.push(makePlant(kind, x, root, maxHeight * 0.6 * vary, 8, color, 4.2 * z, phase, { ground }));
			}
		}
	}

	private layoutEmitters(): void {
		const s = this.settings;
		this.emitters = [];
		if (!s.bubbles) return;
		const vents = Math.round(3 * this.scale);
		for (let i = 0; i < vents; i++) {
			const x = this.width * (0.08 + 0.84 * spread(i, 0.71));
			this.emitters.push({ kind: "vent", x, y: this.seabedY(x), timer: this.rand() * 3 });
		}
		if (this.chest) this.emitters.push({ kind: "chest", x: this.chest.x + 2, y: this.chest.y - this.chest.h, timer: 1 });
	}

	private syncFish(): void {
		const s = this.settings;
		// Never more than two of a kind, so never more fish than that allows.
		const target = s.fish ? Math.min(Math.round(s.fishCount * this.scale), RESIDENTS.length * MAX_OF_A_KIND) : 0;
		while (this.fish.length + this.fishArrivals.length > target) {
			if (this.fishArrivals.length) this.fishArrivals.pop();
			else this.fish.pop();
		}
		for (const f of this.fish) f.size = this.fishSize(f.species);
		for (const f of this.passers) f.size = this.fishSize(f.species);
		while (this.fish.length + this.fishArrivals.length < target) {
			const species = this.newSpecies();
			const fish = makeFish(this, this.fishSize(species), species);
			// Spread out when they leave, so the tank never empties all at once.
			fish.stay *= 0.3 + 0.7 * ((this.fish.length + 1) / Math.max(1, target));
			this.fish.push(fish);
		}
	}

	/** The jellyfish that live here; visiting ones come and go on their own. */
	private syncJellies(): void {
		const s = this.settings;
		const target = s.residentJelly ? s.jellyCount : 0;
		const size = JELLY_BELL * s.fishScale;
		const resident = this.jellies.filter((j) => !j.visiting);
		while (resident.length > target) resident.pop();
		for (const j of this.jellies) j.size = size;
		while (resident.length < target) resident.push(makeJelly(this, size));
		this.jellies = [...resident, ...this.jellies.filter((j) => j.visiting)];
	}
}
