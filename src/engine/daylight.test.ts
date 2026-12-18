import assert from "node:assert/strict";
import { test } from "node:test";

import { daylight, dayPhase } from "./daylight.ts";
import { LOOKS } from "./looks.ts";
import { daylitLook } from "./raster/palette.ts";
import { parseSettings } from "../settings.ts";

const brightness = (c: readonly number[]) => c[0] + c[1] + c[2];

test("the clock mode follows the PC's time", () => {
	assert.equal(dayPhase("clock", 10, 0, new Date(2026, 0, 1, 12, 0, 0)), 0.5);
	assert.equal(dayPhase("clock", 10, 0, new Date(2026, 0, 1, 6, 0, 0)), 0.25);
});

test("the cycle mode runs through a whole day in the chosen minutes", () => {
	const start = dayPhase("cycle", 4, 0);
	assert.ok(Math.abs(dayPhase("cycle", 4, 240) - start) < 1e-9, "back where it started after 4 minutes");
	assert.ok(Math.abs(dayPhase("cycle", 4, 120) - ((start + 0.5) % 1)) < 1e-9, "half a day after 2 minutes");
});

test("the sun is up by day and down at night, and low light is golden", () => {
	assert.ok(daylight(0.5).sun > 0.9 && daylight(0.5).night === 0);
	assert.ok(daylight(0).sun < -0.9 && daylight(0).night === 1);
	assert.ok(daylight(0.27).golden > 0.5, "sunrise is golden");
	assert.ok(daylight(0.5).golden < 0.1, "midday is not");
});

test("night darkens the sky and the sea; the deep sea stays dark all day", () => {
	const noon = daylitLook(LOOKS.tropical, 0.5);
	const night = daylitLook(LOOKS.tropical, 0.98);
	assert.ok(!noon.night && night.night);
	assert.ok(brightness(night.skyZenith) < brightness(noon.skyZenith) * 0.2);
	assert.ok(brightness(night.waterTop) < brightness(noon.waterTop));
	assert.ok(night.glow, "plankton and jellyfish glow at night");
	assert.ok(daylitLook(LOOKS.deep, 0.5).night, "the deep sea has no daytime");
});

test("time of day settings are read and checked", () => {
	assert.equal(parseSettings({}).timeOfDay, "clock");
	assert.equal(parseSettings({ timeOfDay: "sunset" }).timeOfDay, "sunset");
	assert.equal(parseSettings({ timeOfDay: "teatime" }).timeOfDay, "clock");
	assert.equal(parseSettings({ cycleMinutes: 999 }).cycleMinutes, 60);
});
