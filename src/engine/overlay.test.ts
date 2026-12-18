import assert from "node:assert/strict";
import { test } from "node:test";

import { overlaySvg } from "./overlay.ts";

test("no overlay at progress 0", () => {
	assert.equal(overlaySvg(0, 0, 0), "");
});

test("overlay is drawn in the key's window with a ring that grows with progress", () => {
	const half = overlaySvg(0.5, 72, 144);
	assert.match(half, /translate\(72 144\)/);
	assert.match(half, /<polygon/);
	const dash = (svg: string) => parseFloat(/stroke-dasharray="([\d.]+)/.exec(svg)![1]);
	assert.ok(dash(overlaySvg(1, 0, 0)) > dash(half));
});
