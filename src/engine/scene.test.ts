import assert from "node:assert/strict";
import { test } from "node:test";

import { mulberry32 } from "./random.ts";
import { Scene } from "./scene.ts";
import { DEFAULT_SETTINGS } from "../settings.ts";
import type { OceanSettings } from "../settings.ts";

/** A still tank: nothing alive, no moving light or clouds. */
const STILL: OceanSettings = {
	...DEFAULT_SETTINGS,
	// Low enough that the top row is all sky.
	waterLevel: 60,
	plants: false,
	// The boat sails through the sky keys; these tests want them still.
	boat: false,
	fish: false,
	bubbles: false,
	crab: false,
	residentJelly: false,
	starfish: false,
	particles: false,
	lightRays: false,
	caustics: false,
	sky: false,
};

/** A 5×3 scene with stub keys that record images, driven by manual ticks. */
function setup(settings: OceanSettings = STILL, resolution = 72) {
	const scene = new Scene({ columns: 5, rows: 3, resolution, settings, rand: mulberry32(1) });
	const images = new Map<string, string[]>();
	for (let c = 0; c < 5; c++)
		for (let r = 0; r < 3; r++) {
			const id = `${c},${r}`;
			images.set(id, []);
			scene.addTile(id, c, r, {
				setImage: async (image) => {
					images.get(id)!.push(image);
				},
			});
		}
	scene.stop(); // drive with explicit ticks instead of the real timer
	let now = performance.now();
	const run = async (seconds: number) => {
		for (let i = 0; i < seconds * 60; i++) {
			now += 1000 / 60;
			scene.tick(now);
			// PNG compression runs on the threadpool: let it finish before the next tick.
			while (scene.busy) await new Promise((resolve) => setTimeout(resolve, 1));
		}
	};
	const count = (ids: string[]) => ids.reduce((n, id) => n + images.get(id)!.length, 0);
	return { scene, images, run, count };
}

const SKY_ROW = ["0,0", "1,0", "2,0", "3,0", "4,0"];

test("every key gets a first image, then keys showing only still sky send nothing", async () => {
	const { images, run, count } = setup();
	await run(1);
	assert.ok([...images.values()].every((list) => list.length >= 1));
	const before = count(SKY_ROW);
	await run(2);
	assert.equal(count(SKY_ROW), before);
});

test("a press splashes the column and redraws the surface keys", async () => {
	const { scene, images, run } = setup();
	await run(1);
	const before = images.get("2,1")!.length;
	scene.poke(2, 1);
	await run(0.3);
	assert.ok(images.get("2,1")!.length > before + 1, `the surface key above the press should animate (${before} -> ${images.get("2,1")!.length})`);
	assert.ok(scene.world.water.surfaceY(180) !== scene.world.water.meanY);
});

test("changing the environment redraws every key", async () => {
	const { scene, images, run, count } = setup();
	await run(1);
	const before = new Map([...images].map(([id, list]) => [id, list.length]));
	const sky = count(SKY_ROW);
	scene.configure({ ...STILL, theme: "deep" });
	await run(0.2);
	for (const [id, list] of images) assert.ok(list.length > before.get(id)!, `key ${id} should redraw`);
	assert.equal(count(SKY_ROW) - sky, 5);
});

/** Width and height from a PNG data URL's header. */
function pngSize(url: string): [number, number] {
	assert.ok(url.startsWith("data:image/png;base64,"));
	const png = Buffer.from(url.slice("data:image/png;base64,".length), "base64");
	assert.equal(png.subarray(1, 4).toString("ascii"), "PNG");
	return [png.readUInt32BE(16), png.readUInt32BE(20)];
}

test("keys are PNGs at the device's key resolution", async () => {
	const small = setup(DEFAULT_SETTINGS, 72);
	await small.run(0.2);
	assert.deepEqual(pngSize(small.images.get("0,2")![0]), [72, 72]);
	const xl = setup(DEFAULT_SETTINGS, 96);
	await xl.run(0.2);
	assert.deepEqual(pngSize(xl.images.get("4,1")![0]), [96, 96]);
});
