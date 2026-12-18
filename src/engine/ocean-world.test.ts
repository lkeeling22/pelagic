import assert from "node:assert/strict";
import { test } from "node:test";

import { OceanWorld } from "./ocean-world.ts";
import { MAX_OF_A_KIND } from "./shoal.ts";
import { ASPECT } from "./reef.ts";
import { mulberry32 } from "./random.ts";
import { DEFAULT_SETTINGS } from "../settings.ts";
import type { OceanSettings } from "../settings.ts";

const make = (settings: Partial<OceanSettings> = {}, width = 360) => new OceanWorld(width, 216, { ...DEFAULT_SETTINGS, ...settings }, mulberry32(2));
const run = (w: OceanWorld, seconds: number) => {
	for (let i = 0; i < seconds * 60; i++) w.step(1 / 60);
};

test("default tank has every kind of scenery and life", () => {
	const w = make();
	assert.equal(w.plants.length, DEFAULT_SETTINGS.plantCount);
	assert.equal(w.fish.length, DEFAULT_SETTINGS.fishCount);
	const kinds = new Set(w.reef.map((p) => p.kind));
	for (const kind of ["rock", "pore", "pink", "bump", "shell"] as const) assert.ok(kinds.has(kind), `no ${kind}`);
	assert.equal(w.reef.filter((p) => p.home).length, 1, "one rock is the octopus's home");
	assert.equal(w.chest, undefined, "the chest is off by default");
	assert.ok(w.crab);
	assert.equal(w.jellies.length, 0, "jellyfish only visit by default");
	assert.equal(w.reef.filter((p) => p.kind === "star").length, 2);
	run(w, 8);
	assert.ok(w.bubbles.length > 0, "bubbles should be rising");
});

test("an XL deck gets proportionally more plants and fish", () => {
	const w = make({}, 576);
	assert.equal(w.plants.length, Math.round(DEFAULT_SETTINGS.plantCount * 1.6));
	assert.equal(w.fish.length, Math.round(DEFAULT_SETTINGS.fishCount * 1.6));
});

test("every feature can be switched off", () => {
	const w = make({ plants: false, coral: false, fish: false, bubbles: false, chest: false, crab: false, residentJelly: false, starfish: false, shells: false });
	run(w, 5);
	assert.equal(w.plants.length + w.fish.length + w.bubbles.length + w.jellies.filter((j) => !j.visiting).length, 0);
	const optional = new Set(["pore", "bump", "pink", "tube", "star", "shell", "conch"]);
	assert.deepEqual(w.reef.filter((p) => optional.has(p.kind)).map((p) => p.kind), []);
	assert.equal(w.crab, undefined);
	assert.equal(w.chest, undefined);
});

test("changing a count keeps the existing items where they are", () => {
	const w = make();
	run(w, 2);
	const firstPlant = w.plants[0].x[0];
	const firstFish = w.fish[0];
	w.configure({ ...w.settings, plantCount: 12, fishCount: 9 });
	assert.equal(w.plants.length, 12);
	assert.equal(w.plants[0].x[0], firstPlant);
	assert.equal(w.fish.length, 9);
	assert.equal(w.fish[0], firstFish);
	w.configure({ ...w.settings, fishCount: 2 });
	assert.equal(w.fish.length, 2);
});

test("scenery only rebuilds when its own settings change", () => {
	const w = make();
	const version = w.decorVersion;
	w.configure({ ...w.settings, fishCount: 3, waterLevel: 40 });
	assert.equal(w.decorVersion, version);
	w.configure({ ...w.settings, coralAmount: "lots" });
	assert.ok(w.decorVersion > version);
});

test("fish stay underwater and above the sand", () => {
	const w = make({ waterLevel: 50 });
	for (let i = 0; i < 20 * 60; i++) {
		w.step(1 / 60);
		if (i % 30 === 0) w.splash(Math.random() * 360, 1.5);
		for (const f of w.fish) {
			// Only fish swimming off the deck, or in, may be past its sides.
			if (f.x < 0 || f.x > w.width) {
				assert.ok(f.leaving || f.entering, "a fish left the deck without meaning to");
				continue;
			}
			// A splash lowers the sea for a moment by the water it throws up, so allow a sliver.
			// A fish too big for the shallows lies stranded on the sand, which a trough can bare.
			if (!f.stranded) assert.ok(f.y >= w.water.surfaceY(f.x) - 2, "fish above the surface");
			assert.ok(f.y <= w.seabedY(f.x), "fish below the sand");
		}
	}
});

test("a splash scares nearby fish into darting away", () => {
	const w = make({ fishCount: 15 });
	run(w, 1);
	const shallowest = w.fish.reduce((a, b) => (b.y < a.y ? b : a));
	const deepest = w.fish.reduce((a, b) => (b.y > a.y ? b : a));
	w.splash(shallowest.x, 1);
	assert.ok(shallowest.scared > 0, "a fish near the splash should flee");
	if (deepest.y - w.water.surfaceY(deepest.x) > 90 && Math.abs(deepest.x - shallowest.x) > 90) assert.equal(deepest.scared, 0);
});

test("plants stand up in water and flop over when it drains", () => {
	const w = make({ plantHeight: "large" });
	run(w, 6);
	const tipHeight = () => w.plants.reduce((s, p) => s + (w.seabedY(p.x[0]) - p.y[p.y.length - 1]), 0) / w.plants.length;
	const standing = tipHeight();
	w.configure({ ...w.settings, waterLevel: 10 });
	run(w, 12);
	const drained = tipHeight();
	assert.ok(drained < standing * 0.6, `tips only dropped from ${standing.toFixed(0)} to ${drained.toFixed(0)} px`);
});

test("plants sway in the current", () => {
	const w = make();
	run(w, 4);
	const before = w.plants.map((p) => p.x[p.x.length - 1]);
	run(w, 3);
	const moved = w.plants.map((p, i) => Math.abs(p.x[p.x.length - 1] - before[i]));
	assert.ok(Math.max(...moved) > 3, `tips moved at most ${Math.max(...moved).toFixed(1)} px`);
});

test("stranded fish lie on the sand when there's almost no water", () => {
	const w = make({ waterLevel: 10 });
	w.water.level = 0.1;
	run(w, 3);
	assert.ok(w.fish.every((f) => f.stranded));
});

test("scenery stays low on the sand, leaving open water above", () => {
	for (const theme of ["tropical", "kelp", "murky", "open", "deep"] as const) {
		const w = make({ theme, coralAmount: "lots" });
		for (const p of w.reef) assert.ok(p.base - p.w * ASPECT[p.kind] > w.height * 0.4, `${theme}: ${p.kind} reaches too high`);
	}
});

test("the view distance scales the scene", () => {
	const near = make({ viewDistance: "near" });
	const far = make({ viewDistance: "far" });
	// Pixel-art fish keep their size; the reef and crab are scaled.
	assert.equal(near.fish[0].size, far.fish[0].size);
	assert.ok(near.crab!.size > far.crab!.size * 1.8);
	const rock = (w: OceanWorld) => w.reef.find((p) => p.kind === "rock")!.w;
	assert.ok(rock(near) > rock(far) * 1.8);
	const w = make();
	const version = w.decorVersion;
	w.configure({ ...w.settings, viewDistance: "near" });
	assert.ok(w.decorVersion > version, "changing the view rebuilds the scenery");
	assert.equal(w.fish[0].size, near.fish[0].size);
});

test("'mostly underwater' keeps the water high", () => {
	const w = make({ above: "underwater", waterLevel: 30 });
	assert.ok(w.water.baseLevel >= 0.9);
	assert.equal(make({ waterLevel: 30 }).water.baseLevel, 0.3);
});

test("guests take turns, the octopus and mermaid more rarely, and only those switched on", () => {
	const count = (settings: Partial<OceanSettings>) => {
		const w = make({ fish: false, plants: false, visitorEvery: 0.5, ...settings });
		const seen: Record<string, number> = {};
		let was: string | undefined;
		for (let i = 0; i < 1800 * 10; i++) {
			w.step(1 / 10);
			const now = w.visitor?.kind ?? (w.mermaid ? "mermaid" : w.jellies.some((j) => j.visiting) ? "jelly" : undefined);
			if (now && now !== was) seen[now] = (seen[now] ?? 0) + 1;
			assert.ok([w.visitor, w.mermaid, w.jellies.find((j) => j.visiting)].filter(Boolean).length <= 1, "one guest at a time");
			was = now;
		}
		return seen;
	};
	// (The big fish have their own test; left out here so the four are counted often enough to compare.)
	const all = count({ visitBig: false });
	for (const kind of ["jelly", "turtle", "octopus", "mermaid"]) assert.ok(all[kind] > 0, `no ${kind} in half an hour: ${JSON.stringify(all)}`);
	assert.ok(all.mermaid < all.jelly && all.mermaid < all.turtle, `the mermaid should be rarest: ${JSON.stringify(all)}`);
	const some = count({ visitMermaid: false, visitOctopus: false });
	assert.equal((some.mermaid ?? 0) + (some.octopus ?? 0), 0);
	assert.deepEqual(count({ visitors: false }), {});
});

test("a splash sends the mermaid darting away", () => {
	const w = make({ fish: false, plants: false });
	w.visitorWait = 1e9;
	w.spawnGuest("mermaid");
	for (let i = 0; i < 60 * 4; i++) w.step(1 / 60);
	const m = w.mermaid;
	assert.ok(m, "she should be swimming through");
	const ahead = m.x + m.dir * 20;
	const dir = m.dir;
	w.splash(ahead, 1.5);
	assert.ok(m.darting > 0);
	assert.equal(m.dir, -dir, "she turns away from a splash in front of her");
	const x = m.x;
	for (let i = 0; i < 30; i++) w.step(1 / 60);
	assert.ok(Math.abs(m.x - x) > 25, "and bolts");
});

test("fish turn round smoothly instead of flipping", () => {
	const w = make({ fishCount: 1 });
	const f = w.fish[0];
	f.facing = 1;
	f.turn = 1;
	f.vx = -30;
	f.facing = -1;
	w.step(1 / 60);
	assert.ok(f.turn < 1 && f.turn > -1, `turned straight to ${f.turn}`);
	for (let i = 0; i < 60; i++) w.step(1 / 60);
	assert.equal(Math.sign(f.turn), f.facing);
});

test("the crab walks on the sand, in front of the seabed's far edge", () => {
	const w = make({ crab: true });
	for (let i = 0; i < 300; i++) w.step(1 / 60);
	const c = w.crab!;
	const feet = c.y + c.size * 0.55;
	assert.ok(feet > w.seabedY(c.x) + 5 && feet < w.height, `feet at ${feet}, seabed edge ${w.seabedY(c.x)}`);
});

test("each environment grows its own plants, rooted all over the sand", () => {
	const kinds = (theme: OceanSettings["theme"]) => new Set(make({ theme, plantCount: 8 }).plants.map((p) => p.kind));
	assert.deepEqual([...kinds("tropical")].sort(), ["grass", "kelp", "weed"]);
	assert.ok(kinds("kelp").has("kelp") && !kinds("kelp").has("fan"));
	const w = make({ plantCount: 8 });
	const depths = w.plants.map((p) => p.y[0] - w.seabedY(p.x[0]));
	assert.ok(Math.max(...depths) - Math.min(...depths) > 8, "roots should be spread from the back of the sand toward the front");
});

test("giant kelp reaches well up toward the surface", () => {
	const w = make({ theme: "kelp", plantCount: 3, plantHeight: "large" });
	for (let i = 0; i < 300; i++) w.step(1 / 60);
	const kelp = w.plants.find((p) => p.kind === "kelp")!;
	const top = Math.min(...kelp.y);
	const surface = w.water.meanY;
	assert.ok((kelp.y[0] - top) / (kelp.y[0] - surface) > 0.6, "kelp should fill most of the water column");
});

test("sea fans are stiff: pushed over, they spring back upright", () => {
	const w = make({ theme: "deep", plantCount: 4, plantSway: 0 });
	const fan = w.plants.find((p) => p.kind === "fan")!;
	const tip = fan.x.length - 1;
	fan.x[tip] += 15;
	fan.px[tip] = fan.x[tip];
	for (let i = 0; i < 120; i++) w.step(1 / 60);
	assert.ok(Math.abs(fan.x[tip] - fan.x[0]) < 4, `tip still ${(fan.x[tip] - fan.x[0]).toFixed(1)} px over`);
});

test("visitors drop by now and then, one at a time, and leave again", () => {
	const w = make();
	w.visitorWait = 0.1;
	run(w, 1);
	const guest = () => w.visitor ?? w.mermaid ?? w.passers[0] ?? w.jellies.find((j) => j.visiting);
	const first = guest();
	assert.ok(first, "a visitor should have arrived");
	run(w, 90);
	assert.ok(guest() !== first, "the first guest should have left by now");
	const off = make({ visitors: false });
	off.visitorWait = 0.1;
	run(off, 2);
	assert.equal(off.visitor ?? off.mermaid ?? off.passers[0] ?? off.jellies.find((j) => j.visiting), undefined);
});

test("fish scatter from a splash, then come back to look", () => {
	const w = make({ fishCount: 4 });
	run(w, 1);
	w.blast(180, 140, 1);
	for (const f of w.fish) assert.ok(f.interest, "every fish should be curious about the splash");
	run(w, 7);
	// Back beside the spot (they hover about a body length off it), looking at it.
	const lookers = w.fish.filter((f) => f.lookX === 180 && Math.hypot(f.x - 180, f.y - 140) < f.size * 3);
	assert.ok(lookers.length >= 2, `fish should come back to look: ${w.fish.map((f) => Math.hypot(f.x - 180, f.y - 140).toFixed(0)).join(", ")} px`);
});

test("fish come and go: one swims off the deck and a different one swims in", () => {
	const w = make({ fishCount: 3 });
	const first = new Set(w.fish);
	const kinds = new Set(w.fish.map((f) => f.species));
	assert.equal(kinds.size, 3, "the first fish are all different kinds");
	w.fish[0].stay = 0;
	let left = false;
	let arrived: (typeof w.fish)[number] | undefined;
	for (let i = 0; i < 90 * 20 && !arrived; i++) {
		w.step(1 / 20);
		left ||= w.fish.length < 3;
		arrived = w.fish.find((f) => !first.has(f));
		assert.ok(w.fish.length + w.fishArrivals.length === 3, "the count stays as set");
	}
	assert.ok(left, "the fish should have swum off");
	assert.ok(arrived, "a new fish should have come");
	assert.ok(arrived.x < 0 || arrived.x > w.width || arrived.entering, "it swims in from a side");
	assert.ok(!w.fish.some((f) => f !== arrived && f.species === arrived.species), "of a kind not already here");
});

test("never more than two of one kind of fish, and sizes follow real life", () => {
	const w = make({ fishCount: 40 }, 1440);
	for (let i = 0; i < 60 * 20; i++) w.step(1 / 20);
	const count = new Map<string, number>();
	for (const f of w.fish) count.set(f.species, (count.get(f.species) ?? 0) + 1);
	for (const [id, n] of count) assert.ok(n <= MAX_OF_A_KIND, `${n} of ${id}`);
	// A reef shark is several times a clownfish's length, a grouper a few times.
	const clown = w.fishSize("clownfish");
	assert.ok(w.fishSize("shark") / clown > 3 && w.fishSize("shark") / clown < 4.5);
	assert.ok(w.fishSize("grouper") > w.fishSize("sergeant") && w.fishSize("sergeant") > clown);
});

test("big fish pass through: across the deck once, then gone", () => {
	const w = make({ visitorEvery: 1 });
	w.spawnGuest("shark");
	assert.equal(w.passers.length, 1);
	const shark = w.passers[0];
	const from = shark.x < 0 ? -1 : 1;
	let crossed = false;
	for (let i = 0; i < 60 * 60 && w.passers.includes(shark); i++) {
		w.step(1 / 60);
		crossed ||= from < 0 ? shark.x > w.width / 2 : shark.x < w.width / 2;
	}
	assert.ok(crossed, "it should cross the deck");
	assert.ok(!w.passers.includes(shark), "and leave");
	w.spawnGuest("blobfish");
	const blob = w.passers[0];
	for (let i = 0; i < 60 * 5; i++) w.step(1 / 60);
	assert.ok(Math.abs(blob.y - (w.seabedY(Math.max(0, Math.min(w.width, blob.x))) - blob.size * 0.45)) < 1, "the blobfish keeps to the sand");
});

test("fish roam the whole water, not back and forth along one lane", () => {
	const w = make({ fishCount: 6, visitors: false, boat: false });
	for (const f of w.fish) f.stay = 1e9;
	const paths = new Map(w.fish.map((f) => [f, { yMin: f.y, yMax: f.y, xMin: f.x, xMax: f.x }]));
	for (let i = 0; i < 60 * 90; i++) {
		w.step(1 / 60);
		for (const f of w.fish) {
			const p = paths.get(f)!;
			p.yMin = Math.min(p.yMin, f.y);
			p.yMax = Math.max(p.yMax, f.y);
			p.xMin = Math.min(p.xMin, f.x);
			p.xMax = Math.max(p.xMax, f.x);
		}
	}
	const depth = w.seabedY(180) - w.water.meanY;
	for (const [f, p] of paths) {
		// Each covers a good stretch of its own depth band and much of the width.
		assert.ok(p.yMax - p.yMin > depth * 0.2, `${f.species} kept to one depth: ${(p.yMax - p.yMin).toFixed(0)} px`);
		assert.ok(p.xMax - p.xMin > w.width * 0.4, `${f.species} kept to one spot: ${(p.xMax - p.xMin).toFixed(0)} px`);
	}
});

test("an XL fills to its own water level", () => {
	const mk2 = make({ waterLevel: 75, waterLevelXL: 40 });
	const xl = new OceanWorld(8 * 72, 4 * 72, { ...DEFAULT_SETTINGS, waterLevel: 75, waterLevelXL: 40 }, mulberry32(2));
	assert.ok(Math.abs(mk2.water.meanY - 216 * 0.25) < 1);
	assert.ok(Math.abs(xl.water.meanY - 288 * 0.6) < 1);
});
