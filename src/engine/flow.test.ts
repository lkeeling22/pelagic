import assert from "node:assert/strict";
import { test } from "node:test";

import { Flow } from "./flow.ts";

const DT = 1 / 30;
const SURFACE = 40;
const FLOOR = 190;
const run = (flow: Flow, seconds: number) => {
	for (let i = 0; i < Math.round(seconds / DT); i++) flow.step(DT, () => SURFACE, () => FLOOR);
};

test("still water stays still", () => {
	const flow = new Flow(360, 216);
	run(flow, 1);
	assert.ok(!flow.moving);
	assert.deepEqual(flow.velocity(180, 100), [0, 0]);
});

test("an underwater burst pushes water away from it", () => {
	const flow = new Flow(360, 216);
	flow.burst(180, 110, 1500, 40);
	run(flow, 0.1);
	assert.ok(flow.velocity(205, 110)[0] > 5, "water to the right moves right");
	assert.ok(flow.velocity(155, 110)[0] < -5, "water to the left moves left");
});

test("water can't be squeezed, so a burst drives it up through the surface", () => {
	const flow = new Flow(360, 216);
	flow.burst(180, 120, 1500, 40);
	run(flow, 0.1);
	// Below there is only sand, so the water heads for the open surface above.
	assert.ok(flow.surfaceSpeed(180, SURFACE) < -10, `the surface should be pushed up (${flow.surfaceSpeed(180, SURFACE).toFixed(1)} px/s)`);
	assert.ok(Math.abs(flow.velocity(180, FLOOR - 2)[1]) < Math.abs(flow.surfaceSpeed(180, SURFACE)), "the sand holds firm");
});

test("currents swirl, then fade and come to rest", () => {
	const flow = new Flow(360, 216);
	flow.push(120, 110, 200, 0, 30);
	run(flow, 0.5);
	assert.ok(flow.moving);
	run(flow, 20);
	assert.ok(!flow.moving, "the water should settle");
});
