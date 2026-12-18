import assert from "node:assert/strict";
import { test } from "node:test";

import { DEFAULT_SETTINGS, FIXED_SETTINGS, LIMITS, parseSettings, SETTINGS_VERSION, upgradeSettings } from "./settings.ts";

test("missing or broken settings fall back to the defaults", () => {
	assert.deepEqual(parseSettings(undefined), DEFAULT_SETTINGS);
	assert.deepEqual(parseSettings("nope"), DEFAULT_SETTINGS);
	assert.deepEqual(parseSettings({ fishCount: "lots", theme: "lava", customWater: "blue", plants: 3 }), DEFAULT_SETTINGS);
});

test("numbers from the panel arrive as strings and are clamped", () => {
	const s = parseSettings({ waterLevel: "250", fishCount: "-3", plantSway: "1.5", tidePeriod: "44.6" });
	assert.equal(s.waterLevel, LIMITS.waterLevel.max);
	assert.equal(s.fishCount, 0);
	assert.equal(s.plantSway, 1.5);
	assert.equal(s.tidePeriod, 45);
	assert.equal(parseSettings({ waterLevel: 20 }).waterLevel, 50, "never under half full");
});

test("every feature toggle can be turned off, including as strings", () => {
	const s = parseSettings({ plants: false, fish: "false", bubbles: false, crab: false, residentJelly: false, starfish: false, coral: false, tide: "true", audio: false });
	assert.equal(s.plants, false);
	assert.equal(s.fish, false);
	assert.equal(s.tide, true);
	assert.equal(s.audio, false);
});

test("choices and colours are kept when valid", () => {
	const s = parseSettings({ theme: "custom", customWater: "#AA00FF", plantHeight: "large", timeOfDay: "sunset" });
	assert.equal(s.theme, "custom");
	assert.equal(s.customWater, "#aa00ff");
	assert.equal(s.plantHeight, "large");
	assert.equal(s.timeOfDay, "sunset");
});

test("settings the panel doesn't offer always keep their defaults, music off", () => {
	const s = parseSettings({ audio: true, waveStrength: 2, fishScale: 2, coralAmount: "lots", bubbles: false });
	for (const key of FIXED_SETTINGS) assert.equal(s[key], DEFAULT_SETTINGS[key], key);
	assert.equal(s.audio, false);
	assert.equal(DEFAULT_SETTINGS.fps, 10);
	assert.equal(DEFAULT_SETTINGS.waterLevel, 75);
});

test("the settings panel has a control for every setting, with matching ranges and defaults", async () => {
	const { readFileSync } = await import("node:fs");
	const html = readFileSync(new URL("../com.reform.pelagic.sdPlugin/ui/pelagic.html", import.meta.url), "utf8");
	const controls = new Map<string, string>();
	for (const m of html.matchAll(/<sdpi-(\w+) setting="(\w+)"([^>]*)>/g)) controls.set(m[2], `${m[1]} ${m[3]}`);
	for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
		const control = controls.get(key);
		if ((FIXED_SETTINGS as readonly string[]).includes(key)) {
			assert.ok(!control, `${key} is fixed, so the panel shouldn't offer it`);
			continue;
		}
		assert.ok(control, `no control for ${key}`);
		assert.match(control, /\bglobal\b/, `${key} must be a global setting`);
		if (typeof value === "boolean") {
			assert.equal(/default="true"/.test(control), value, `${key} checkbox default`);
		} else {
			assert.match(control, new RegExp(`default="${value}"`), `${key} default`);
		}
		const limits = (LIMITS as Record<string, { min: number; max: number }>)[key];
		if (limits) {
			assert.match(control, new RegExp(`min="${limits.min}"`), `${key} min`);
			assert.match(control, new RegExp(`max="${limits.max}"`), `${key} max`);
		}
	}
});

test("older saved settings take on the new defaults once, keeping everything else", () => {
	const old = { waterLevel: 65, fps: 20, fishCount: 3, theme: "kelp" };
	const up = upgradeSettings(old)!;
	assert.equal(up.settingsVersion, SETTINGS_VERSION);
	const s = parseSettings(up);
	assert.equal(s.waterLevel, 75);
	assert.equal(s.fps, 10);
	assert.equal(s.fishCount, 6);
	assert.equal(s.theme, "kelp");
	assert.equal(upgradeSettings({ ...up, waterLevel: 60 }), undefined, "and after that, the user's choices stick");
});

test("an XL has its own water level, which can go lower", async () => {
	const { waterLevelFor } = await import("./settings.ts");
	const s = parseSettings({});
	assert.equal(waterLevelFor(s, 3), 75);
	assert.equal(waterLevelFor(s, 4), 55);
	assert.equal(parseSettings({ waterLevelXL: 10 }).waterLevelXL, 30, "an XL goes down to 30%");
	assert.equal(parseSettings({ waterLevel: 30 }).waterLevel, 50, "a 15-key deck still stops at 50%");
});
