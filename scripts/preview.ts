/**
 * Renders the whole deck to one PNG, key by key with the real renderer and a gap between
 * keys like the hardware, so the look can be checked without a Stream Deck. Usage:
 *
 *   node scripts/preview.ts <out.png> [columns rows] [seconds] [theme] [level] [res] [setting=value ...]
 *
 * res is pixels per key (72 for a 15-key deck, 96 for an XL). Add splash=1 to drop a
 * splash a moment (splashAgo=0.25 s) before the snapshot, or blast=column,row to press a
 * key (blastAgo=0.4 s before). guest=jelly|turtle|octopus|mermaid sends that guest in at the start.
 */
import { writeFileSync } from "node:fs";

import { lookFor } from "../src/engine/looks.ts";
import { OceanWorld } from "../src/engine/ocean-world.ts";
import { encodePng } from "../src/engine/png.ts";
import { mulberry32 } from "../src/engine/random.ts";
import { renderKey, TILE } from "../src/engine/raster/render.ts";
import { parseSettings } from "../src/settings.ts";

const [out = "preview.png", cols = "5", rows = "3", seconds = "8", theme = "tropical", level = "60", resArg = "96", ...extra] = process.argv.slice(2);
const columns = Number(cols);
const rowCount = Number(rows);
const res = Number(resArg);
const raw: Record<string, string> = { theme, waterLevel: level };
for (const pair of extra) {
	const [k, v] = pair.split("=");
	raw[k] = v;
}
const settings = parseSettings(raw);
const world = new OceanWorld(columns * TILE, rowCount * TILE, settings, mulberry32(3));
const look = lookFor(settings.theme, { water: settings.customWater, sand: settings.customSand, plant: settings.customPlant });

// Bring a guest in at once rather than after minutes of waiting.
if (raw.guest) {
	world.visitorWait = 1e9;
	world.spawnGuest(raw.guest as Parameters<OceanWorld["spawnGuest"]>[0]);
}

const dt = 1 / 60;
const total = Number(seconds);
for (let i = 0; i < Math.round(total / dt); i++) {
	if (raw.splash && i === Math.round((total - Number(raw.splashAgo ?? 0.25)) / dt)) world.splash(world.width * 0.45, Number(raw.splash));
	if (raw.blast && i === Math.round((total - Number(raw.blastAgo ?? 0.4)) / dt)) {
		const [c, r] = raw.blast.split(",").map(Number);
		world.blast((c + 0.5) * TILE, (r + 0.5) * TILE, 1);
	}
	world.step(dt);
}

const gap = Math.round(res * 0.12);
const W = columns * res + (columns + 1) * gap;
const H = rowCount * res + (rowCount + 1) * gap;
const image = new Uint8Array(W * H * 3).fill(24);
const started = performance.now();
for (let r = 0; r < rowCount; r++) {
	for (let c = 0; c < columns; c++) {
		const key = renderKey(world, c, r, res, look, { lightRays: settings.lightRays, caustics: settings.caustics, sky: settings.sky });
		const ox = gap + c * (res + gap);
		const oy = gap + r * (res + gap);
		for (let y = 0; y < res; y++) image.set(key.subarray(y * res * 3, (y + 1) * res * 3), ((oy + y) * W + ox) * 3);
	}
}
const ms = performance.now() - started;
writeFileSync(out, encodePng(W, H, image));
console.log(`Wrote ${out} (${columns}×${rowCount} at ${res}px, first render ${ms.toFixed(0)} ms incl. scenery)`);
