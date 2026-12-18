import assert from "node:assert/strict";
import { test } from "node:test";

import { AudioDrive } from "./audio-drive.ts";
import { AudioReactor } from "./audio-reactor.ts";
import { OceanWorld } from "./ocean-world.ts";
import { mulberry32 } from "./random.ts";
import { DEFAULT_SETTINGS } from "../settings.ts";

/** Plays a beat at `peak` for `seconds` and returns the average wave height, px. */
function waviness(peak: number, seconds: number, configure: (d: AudioDrive) => void = () => {}): number {
	const world = new OceanWorld(360, 216, { ...DEFAULT_SETTINGS, fish: false, plants: false }, mulberry32(5));
	// Only the waves the music makes count, not the idle swell.
	world.water.idle = 0;
	const reactor = new AudioReactor();
	// The meter has been listening a while before the music starts.
	for (let i = 0; i < 120; i++) reactor.update(0, 1 / 60);
	const drive = new AudioDrive(reactor, mulberry32(6));
	configure(drive);
	let sum = 0;
	const steps = Math.round(seconds * 60);
	for (let i = 0; i < steps; i++) {
		reactor.update(i % 30 < 4 ? peak : peak * 0.3, 1 / 60);
		drive.apply(world, 1 / 60);
		world.step(1 / 60);
		sum += world.water.h.reduce((a, b) => a + Math.abs(b), 0) / world.water.count;
	}
	return sum / steps;
}

test("silence leaves the water still", () => {
	assert.ok(waviness(0, 3) < 0.01);
});

test("louder music makes bigger waves", () => {
	const quiet = waviness(0.25, 4);
	const loud = waviness(0.9, 4);
	assert.ok(loud > quiet * 1.5, `quiet ${quiet.toFixed(2)} vs loud ${loud.toFixed(2)}`);
});

test("turning audio off ignores the music", () => {
	assert.ok(waviness(0.9, 3, (d) => (d.enabled = false)) < 0.01);
});

test("loud music rolls the sea in smooth swells, not spikes, and doesn't scare the fish", () => {
	const world = new OceanWorld(360, 216, { ...DEFAULT_SETTINGS, waveStrength: 2, boat: false }, mulberry32(5));
	const reactor = new AudioReactor();
	for (let i = 0; i < 120; i++) reactor.update(0, 1 / 60);
	const drive = new AudioDrive(reactor, mulberry32(6));
	const w = world.water;
	let slope = 0;
	let samples = 0;
	for (let i = 0; i < 60 * 20; i++) {
		reactor.update(i % 30 < 4 ? 1 : 0.35, 1 / 60);
		drive.apply(world, 1 / 60);
		world.step(1 / 60);
		assert.ok(!world.fish.some((f) => f.scared > 0), "a beat shouldn't frighten the fish");
		for (let c = 1; c < w.count; c++) slope += Math.abs(w.h[c] - w.h[c - 1]) / w.spacing;
		samples += w.count - 1;
	}
	// Average steepness (rise per run) of the surface: gentle rolling water is well under 0.3.
	assert.ok(slope / samples < 0.3, `surface too rough: ${(slope / samples).toFixed(3)}`);
});
