import assert from "node:assert/strict";
import { test } from "node:test";

import { AudioReactor } from "./audio-reactor.ts";

const SAMPLE_DT = 1 / 60;

function feed(reactor: AudioReactor, peak: number | ((i: number) => number), seconds: number): void {
	const samples = Math.round(seconds / SAMPLE_DT);
	for (let i = 0; i < samples; i++) reactor.update(typeof peak === "number" ? peak : peak(i), SAMPLE_DT);
}

test("silence and hiss below the gate give no level and no onsets", () => {
	const reactor = new AudioReactor();
	feed(reactor, 0, 1);
	feed(reactor, 0.015, 1);
	assert.equal(reactor.level, 0);
	assert.equal(reactor.onsets, 0);
});

test("sound starting after silence is an onset, and level rises quickly", () => {
	const reactor = new AudioReactor();
	feed(reactor, 0, 2);
	feed(reactor, 0.8, 0.1);
	assert.equal(reactor.onsets, 1);
	assert.ok(reactor.level > 0.7, `level only reached ${reactor.level}`);
});

test("steady sound doesn't keep firing onsets", () => {
	const reactor = new AudioReactor();
	feed(reactor, 0.6, 3);
	const before = reactor.onsets;
	feed(reactor, 0.6, 3);
	assert.equal(reactor.onsets, before);
});

test("beats in music fire onsets", () => {
	const reactor = new AudioReactor();
	// 120 bpm: a loud hit every 30 samples over a quieter bed.
	feed(reactor, (i) => (i % 30 < 4 ? 0.9 : 0.25), 4);
	assert.ok(reactor.onsets >= 6, `only ${reactor.onsets} onsets for 8 beats`);
});

test("level falls back to near zero within a second of silence", () => {
	const reactor = new AudioReactor();
	feed(reactor, 0.9, 1);
	feed(reactor, 0, 1);
	assert.ok(reactor.level < 0.05, `level still ${reactor.level}`);
});

test("music already playing when the meter starts is not taken for a beat", () => {
	const reactor = new AudioReactor();
	feed(reactor, 0.8, 3);
	assert.equal(reactor.onsets, 0);
	// And again after a restart (a deck connecting).
	reactor.reset();
	feed(reactor, 0.8, 3);
	assert.equal(reactor.onsets, 0);
	assert.ok(reactor.level > 0.7);
});
