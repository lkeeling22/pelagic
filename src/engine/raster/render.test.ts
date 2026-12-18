import assert from "node:assert/strict";
import { test } from "node:test";

import { LOOKS, lookFor } from "../looks.ts";
import { OceanWorld } from "../ocean-world.ts";
import { mulberry32 } from "../random.ts";
import { DEFAULT_SETTINGS } from "../../settings.ts";
import { renderKey, TILE } from "./render.ts";
import { spriteInfo } from "./sprites.ts";
import { artLength, pixelSpritesAvailable } from "./pixel-sprites.ts";
import { SPECIES, type SpeciesId } from "../shoal.ts";
import { makeFish } from "../creatures.ts";
import type { KeyCache } from "./render.ts";

const world = () => {
	// The top row is all sky at 60% water. Daytime, so the result does not depend on the clock.
	const w = new OceanWorld(5 * TILE, 3 * TILE, { ...DEFAULT_SETTINGS, waterLevel: 60, timeOfDay: "day", boat: false }, mulberry32(4));
	for (let i = 0; i < 60; i++) w.step(1 / 60);
	return w;
};

/** Average sRGB colour of a rectangle of a key's pixels. */
function average(bytes: Uint8Array, res: number, x0: number, y0: number, x1: number, y1: number): [number, number, number] {
	const sum = [0, 0, 0];
	for (let y = y0; y < y1; y++)
		for (let x = x0; x < x1; x++) for (let c = 0; c < 3; c++) sum[c] += bytes[(y * res + x) * 3 + c];
	const n = (x1 - x0) * (y1 - y0);
	return [sum[0] / n, sum[1] / n, sum[2] / n];
}

test("a key is res × res RGB pixels", () => {
	assert.equal(renderKey(world(), 0, 0, 72, LOOKS.tropical).length, 72 * 72 * 3);
	assert.equal(renderKey(world(), 0, 0, 96, LOOKS.tropical).length, 96 * 96 * 3);
});

test("tropical water is blue-green and gets darker with depth", () => {
	const w = world();
	w.fish = [];
	const mid = renderKey(w, 2, 1, 72, LOOKS.tropical, {}, {});
	const [r, g, b] = average(mid, 72, 0, 24, 72, 34);
	assert.ok(b > r && g > r, `water should be cyan-blue, got ${[r, g, b].map(Math.round)}`);
	// Lower in the same key, still above the sand: the light has come through more water.
	const below = average(mid, 72, 0, 62, 72, 72);
	assert.ok(below[0] + below[1] + below[2] < r + g + b, "deeper water should be darker");
});

test("the night sky of the deep sea is dark", () => {
	const sky = renderKey(world(), 0, 0, 72, LOOKS.deep, {}, {});
	const [r, g, b] = average(sky, 72, 0, 0, 72, 40);
	assert.ok(r + g + b < 120, `night sky too bright: ${[r, g, b].map(Math.round)}`);
});

test("neighbouring keys join without a seam", () => {
	// Water, light and scenery only: a creature's thin legs crossing the edge would differ
	// between neighbouring pixels anyway.
	const w = new OceanWorld(5 * TILE, 3 * TILE, { ...DEFAULT_SETTINGS, waterLevel: 60, fish: false, crab: false, residentJelly: false, plants: false, bubbles: false, particles: false }, mulberry32(4));
	const left = renderKey(w, 1, 1, 72, LOOKS.tropical, {}, {});
	const right = renderKey(w, 2, 1, 72, LOOKS.tropical, {}, {});
	let diff = 0;
	for (let y = 40; y < 72; y++) for (let c = 0; c < 3; c++) diff += Math.abs(left[(y * 72 + 71) * 3 + c] - right[(y * 72) * 3 + c]);
	assert.ok(diff / (32 * 3) < 14, `edge colours differ by ${diff / 96} on average`);
});

test("a sky-only key is reused until something in it changes", () => {
	const w = world();
	const cache: KeyCache = {};
	renderKey(w, 0, 0, 72, LOOKS.tropical, { sky: false }, cache);
	assert.equal(cache.unchanged, false);
	renderKey(w, 0, 0, 72, LOOKS.tropical, { sky: false }, cache);
	assert.equal(cache.unchanged, true);
	renderKey(w, 0, 0, 72, LOOKS.tropical, { sky: false, overlay: 0.5 }, cache);
	assert.equal(cache.unchanged, false, "the hold overlay must redraw it");
});

test("every environment renders every key without invalid values", () => {
	const w = world();
	for (const name of ["tropical", "kelp", "deep", "open", "murky", "custom"] as const) {
		const look = lookFor(name, { water: DEFAULT_SETTINGS.customWater, sand: DEFAULT_SETTINGS.customSand, plant: DEFAULT_SETTINGS.customPlant });
		for (let r = 0; r < 3; r++)
			for (let c = 0; c < 5; c++) {
				const bytes = renderKey(w, c, r, 72, look, { lightRays: true, caustics: true }, {});
				const [red, green, blue] = average(bytes, 72, 0, 0, 72, 72);
				assert.ok(Number.isFinite(red + green + blue), `${name} key ${c},${r}`);
			}
	}
});

test("every look's scanned fish and crab are baked", () => {
	for (const [name, look] of Object.entries(LOOKS)) {
		assert.ok(look.fish.length >= 3, `${name} needs a few species`);
		for (const id of [...look.fish, look.crabScan]) assert.equal(spriteInfo(id)?.role, id.startsWith("crab") ? "crab" : "fish", `${name}: ${id} missing`);
	}
});

test("the pixel-art fish ship with the plugin, each its own kind", () => {
	assert.ok(pixelSpritesAvailable(), "the fish art should be in the assets folder");
	for (const id of Object.keys(SPECIES) as SpeciesId[]) assert.ok(artLength(id), `${id}: art missing`);
	const w = new OceanWorld(TILE, TILE, { ...DEFAULT_SETTINGS, timeOfDay: "day", plants: false, crab: false, bubbles: false, particles: false, fishCount: 0 }, mulberry32(1));
	const look = LOOKS.tropical;
	const colourOf = (species: SpeciesId) => {
		w.fish = [makeFish(w, 30, species)];
		Object.assign(w.fish[0], { x: TILE / 2, y: TILE * 0.55, vx: 30, vy: 0, turn: 1, facing: 1 });
		return average(renderKey(w, 0, 0, 72, look, { lightRays: false, caustics: false }, {}), 72, 16, 30, 56, 50);
	};
	const clown = colourOf("clownfish");
	const tang = colourOf("blueTang");
	assert.ok(clown[0] > clown[2], `the clownfish should be orange, got ${clown.map(Math.round)}`);
	assert.ok(tang[2] > tang[0], `the blue tang should be blue, got ${tang.map(Math.round)}`);
});

test("each species' height in the shoal table matches its art, so fish keep below the surface", async () => {
	const { artAspect } = await import("./pixel-sprites.ts");
	for (const id of Object.keys(SPECIES) as SpeciesId[]) {
		const drawn = artAspect(id)!;
		assert.ok(Math.abs(drawn - SPECIES[id].aspect) < 0.03, `${id}: table ${SPECIES[id].aspect}, art ${drawn.toFixed(2)}`);
	}
});
