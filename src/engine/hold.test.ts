import assert from "node:assert/strict";
import { test } from "node:test";

import { HoldTracker } from "./hold.ts";

test("a quick tap never completes a hold or shows progress", () => {
	const hold = new HoldTracker(500, 150);
	hold.press("a", 0);
	assert.equal(hold.progress("a", 100), 0);
	assert.deepEqual(hold.takeCompleted(100), []);
	assert.equal(hold.release("a"), false);
	assert.deepEqual(hold.takeCompleted(1000), []);
});

test("holding for 500 ms completes once", () => {
	const hold = new HoldTracker(500, 150);
	hold.press("a", 0);
	assert.deepEqual(hold.takeCompleted(499), []);
	assert.deepEqual(hold.takeCompleted(500), ["a"]);
	assert.deepEqual(hold.takeCompleted(800), [], "fires only once per press");
	assert.equal(hold.release("a"), true);
});

test("releasing early cancels the hold", () => {
	const hold = new HoldTracker(500, 150);
	hold.press("a", 0);
	assert.ok(hold.progress("a", 400) > 0);
	hold.release("a");
	assert.equal(hold.progress("a", 600), 0);
	assert.deepEqual(hold.takeCompleted(600), []);
	assert.equal(hold.anyHeld, false);
});

test("progress rises from the feedback delay to the hold time", () => {
	const hold = new HoldTracker(500, 150);
	hold.press("a", 1000);
	assert.equal(hold.progress("a", 1149), 0);
	assert.ok(Math.abs(hold.progress("a", 1325) - 0.5) < 1e-9);
	assert.equal(hold.progress("a", 1500), 1);
	assert.equal(hold.progress("a", 2000), 1);
});

test("keys are tracked independently", () => {
	const hold = new HoldTracker(500, 150);
	hold.press("a", 0);
	hold.press("b", 300);
	assert.deepEqual(hold.takeCompleted(500), ["a"]);
	assert.deepEqual(hold.takeCompleted(800), ["b"]);
});
