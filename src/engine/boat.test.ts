import assert from "node:assert/strict";
import { test } from "node:test";

import { BOAT_HALF } from "./boat.ts";
import { OceanWorld } from "./ocean-world.ts";
import { mulberry32 } from "./random.ts";
import { DEFAULT_SETTINGS } from "../settings.ts";
import type { OceanSettings } from "../settings.ts";

const make = (settings: Partial<OceanSettings> = {}) => new OceanWorld(360, 216, { ...DEFAULT_SETTINGS, ...settings }, mulberry32(4));

test("the boat floats on the waves and stays on the deck", () => {
	const w = make();
	assert.ok(w.boat);
	for (let i = 0; i < 60 * 90; i++) {
		w.step(1 / 60);
		if (i === 60 * 20) w.blast(w.boat.x + 30, w.water.meanY + 40, 1.5);
		const b = w.boat;
		// It rides the water under its whole length, not the spike under its middle.
		const under = [-0.8, -0.4, 0, 0.4, 0.8].reduce((s, k) => s + w.water.surfaceY(b.x + k * BOAT_HALF), 0) / 5;
		assert.ok(Math.abs(b.y - under) < 12, `boat off the water at ${i}: ${b.y} vs ${under}`);
		assert.ok(b.x - BOAT_HALF > 0 && b.x + b.reach < w.width, `boat off the deck at ${i}: ${b.x}`);
		assert.ok(Math.abs(b.tilt) <= 0.5);
		assert.ok(Number.isFinite(b.bobber.x) && Number.isFinite(b.bobber.y));
	}
});

test("fish nibble the hook, and he casts again", () => {
	const w = make();
	let nibbles = 0;
	let casts = 0;
	let wasNibbling = false;
	let wasCasting = false;
	for (let i = 0; i < 60 * 240; i++) {
		w.step(1 / 60);
		const b = w.boat!;
		if (b.nibble > 0 && !wasNibbling) nibbles++;
		if (b.cast < 0 && wasCasting) {
			casts++;
			// It lands back out on the water.
			assert.ok(Math.abs(b.bobber.x - (b.x + b.dir * b.reach)) < 2);
		}
		wasNibbling = b.nibble > 0;
		wasCasting = b.cast >= 0;
	}
	assert.ok(nibbles >= 2, `only ${nibbles} nibbles in four minutes`);
	assert.ok(casts >= 2, `only ${casts} casts`);
});

test("the boat can be turned off", () => {
	const w = make({ boat: false });
	assert.equal(w.boat, undefined);
	w.configure({ ...w.settings, boat: true });
	assert.ok(w.boat);
});
