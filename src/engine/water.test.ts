import assert from "node:assert/strict";
import { test } from "node:test";

import { mulberry32 } from "./random.ts";
import { sharpenSurface, Water } from "./water.ts";

const DT = 1 / 60;
const run = (water: Water, seconds: number) => {
	for (let i = 0; i < Math.round(seconds / DT); i++) water.step(DT);
};
const water = (options: Partial<ConstructorParameters<typeof Water>[0]> = {}) =>
	new Water({ width: 360, height: 216, level: 0.6, rand: mulberry32(1), ...options });
/** Round sine waves, so the tank's modes simply add up. */
const linear = (options: Partial<ConstructorParameters<typeof Water>[0]> = {}) => {
	const w = water(options);
	w.sharpness = 0;
	return w;
};
/** Water displaced, counting the end columns half (each covers half a gap). */
const volume = (w: Water) => w.h.reduce((a, b, i) => a + (i === 0 || i === w.count - 1 ? b / 2 : b), 0);
const maxAbs = (a: Float64Array) => a.reduce((m, v) => Math.max(m, Math.abs(v)), 0);

test("a still surface stays flat at the requested level", () => {
	const w = water();
	run(w, 5);
	assert.ok(w.isCalm(1e-9));
	assert.equal(w.surfaceY(100), 216 * 0.4);
});

test("a splash dents the surface, rings spread slowly across the deck, then settle", () => {
	const w = water();
	w.splash(180, 1, false);
	run(w, 0.1);
	assert.ok(w.surfaceY(180) > w.meanY + 1, "the splash should push the surface down");
	// Water can't be squeezed, so the whole sea stirs very slightly at once; the rings themselves take time.
	assert.ok(Math.abs(w.surfaceY(20) - w.meanY) < 0.3, "the far edge shouldn't move yet");
	// The biggest stir at the edge before the rings get there, and once they have.
	const most = (seconds: number) => {
		let m = 0;
		for (let i = 0; i < Math.round(seconds / DT); i++) {
			w.step(DT);
			m = Math.max(m, Math.abs(w.surfaceY(20) - w.meanY));
		}
		return m;
	};
	const early = most(0.15);
	const later = most(2);
	assert.ok(later > early * 2 + 0.2, `the rings should reach the edge in a second or two (${early.toFixed(2)} then ${later.toFixed(2)})`);
	run(w, 40);
	assert.ok(w.isCalm(), "waves should die down");
});

test("short ripples run ahead of long ones", () => {
	// How far out the disturbance has reached a second after a kick of the given width.
	const front = (width: number) => {
		const w = linear();
		w.ripple(180, 200, width);
		run(w, 1);
		const peak = maxAbs(w.h);
		let reach = 0;
		for (let i = 0; i < w.count; i++) if (Math.abs(w.h[i]) > peak * 0.05) reach = Math.max(reach, Math.abs(i * w.spacing - 180));
		return reach;
	};
	assert.ok(front(1.5) > front(10) + 15, `narrow ${front(1.5)} vs wide ${front(10)}`);
});

test("ripples pass through each other: two disturbances add up", () => {
	const after = (xs: number[]) => {
		const w = linear();
		for (const x of xs) w.ripple(x, 200, 6);
		run(w, 2.5);
		return w.h;
	};
	const a = after([90]);
	const b = after([270]);
	const both = after([90, 270]);
	for (let i = 0; i < both.length; i++) assert.ok(Math.abs(both[i] - a[i] - b[i]) < 1e-6);
});

test("ripples bounce off the edges of the deck instead of vanishing", () => {
	const w = water({ calm: 0 });
	w.splash(40, 1, false);
	run(w, 1.5);
	// The rings have hit the left wall; what comes back keeps the middle moving.
	run(w, 4);
	const middle = w.h.slice(60, 120);
	assert.ok(maxAbs(middle) > 0.05);
});

test("splashes conserve volume", () => {
	const w = linear();
	w.splash(60, 2, false);
	w.splash(300, 1, false);
	for (let s = 0; s < 120; s++) {
		w.step(DT);
		assert.ok(Math.abs(volume(w)) < 1e-4, `volume drifted to ${volume(w)}`);
	}
});

test("calm setting makes waves settle faster", () => {
	const energyAfter = (calm: number) => {
		const w = water({ calm });
		w.splash(180, 1, false);
		run(w, 4);
		return w.h.reduce((a, b) => a + b * b, 0);
	};
	assert.ok(energyAfter(1) < energyAfter(0) * 0.2);
});

test("a splash throws a crown of drops to both sides, then a jet straight up", () => {
	const w = water();
	w.splash(180, 1);
	assert.ok(w.droplets.some((d) => d.vx < -20) && w.droplets.some((d) => d.vx > 20), "the crown flies out both ways");
	const crown = w.droplets.length;
	run(w, 0.2);
	assert.ok(w.droplets.some((d) => Math.abs(d.x - 180) < 4 && d.vy < -100), "a rebound jet should leap up from the middle");
	assert.ok(w.droplets.length > 0 && crown > 0);
	run(w, 0.1);
	assert.ok(w.droplets.some((d) => d.y < w.meanY - 5), "drops should rise above the surface");
	run(w, 3);
	assert.equal(w.droplets.length, 0, "every drop falls back in");
});

test("each falling drop starts its own rings where it lands", () => {
	const w = water();
	w.droplets.push({ x: 100, y: w.meanY - 20, vx: 0, vy: 0, r: 1.2 });
	run(w, 0.5);
	assert.equal(w.droplets.length, 0);
	assert.ok(Math.abs(w.surfaceY(100) - w.meanY) > 0.02 || Math.abs(w.surfaceY(110) - w.meanY) > 0.02, "rings around the landing spot");
	assert.ok(Math.abs(w.surfaceY(300) - w.meanY) < 1e-3, "nothing far away yet");
});

test("the idle sea swells gently and never stops", () => {
	const w = water();
	w.idle = 1;
	const samples: number[] = [];
	for (let i = 0; i < 20; i++) {
		run(w, 0.5);
		samples.push(w.surfaceY(180) - w.meanY);
	}
	const spread = Math.max(...samples) - Math.min(...samples);
	assert.ok(spread > 0.3, `the swell should move the surface (moved ${spread.toFixed(2)} px)`);
	assert.ok(maxAbs(w.h) < 14, "but without anything breaking the calm");
	assert.ok(!w.isCalm());
});

test("a closer view makes bigger waves and spray", () => {
	const reach = (scale: number) => {
		const w = water({ scale });
		w.splash(180, 1);
		let top = 0;
		for (let i = 0; i < 30; i++) {
			w.step(DT);
			for (const d of w.droplets) top = Math.max(top, w.meanY - d.y);
		}
		return { top, dent: maxAbs(w.h) };
	};
	const near = reach(4 / 3);
	const far = reach(2 / 3);
	assert.ok(near.top > far.top * 1.5, `spray ${near.top} vs ${far.top}`);
	assert.ok(near.dent > far.dent, `dent ${near.dent} vs ${far.dent}`);
});

test("the level eases toward a new target instead of jumping", () => {
	const w = water();
	w.baseLevel = 0.2;
	run(w, 1);
	assert.ok(w.level < 0.6 && w.level > 0.2, `level jumped to ${w.level}`);
	run(w, 10);
	assert.equal(w.level, 0.2);
});

test("the tide raises and lowers the water around the slider level", () => {
	const w = water();
	w.tideAmplitude = 0.15;
	w.tidePeriod = 20;
	let min = 1;
	let max = 0;
	for (let i = 0; i < 40 * 60; i++) {
		w.step(DT);
		min = Math.min(min, w.level);
		max = Math.max(max, w.level);
	}
	assert.ok(max > 0.72 && min < 0.48, `tide only spanned ${min.toFixed(2)}–${max.toFixed(2)}`);
});

test("a sloped surface makes the water flow sideways", () => {
	const w = water();
	w.slosh(1);
	run(w, 1.5);
	const flow = Math.max(...w.u.map(Math.abs));
	assert.ok(flow > 3, `flow only ${flow}`);
	assert.equal(w.flowAt(180, 0), 0, "no flow above the surface");
});

test("an underwater blast lifts a dome that bursts into a fountain reaching the top of the deck", () => {
	const w = water({ level: 0.82 });
	const surface = w.meanY;
	w.blast(180, surface + 60, 1);
	let top = Infinity;
	let dome = Infinity;
	for (let i = 0; i < 90; i++) {
		w.step(DT);
		dome = Math.min(dome, w.surfaceY(180));
		for (const d of w.droplets) top = Math.min(top, d.y);
	}
	assert.ok(dome < surface - 8, `the surface should bulge up (peak ${(surface - dome).toFixed(1)} px)`);
	assert.ok(top < 20, `water should fly to the top of the deck (reached y=${top.toFixed(0)})`);
	run(w, 4);
	assert.equal(w.droplets.length, 0, "it all falls back");
});

test("a deeper blast throws less water", () => {
	const thrown = (depth: number) => {
		const w = water({ level: 0.82 });
		w.blast(180, w.meanY + depth, 1);
		let most = 0;
		for (let i = 0; i < 40; i++) {
			w.step(DT);
			most = Math.max(most, w.droplets.length);
		}
		return most;
	};
	assert.ok(thrown(20) > thrown(150), `shallow ${thrown(20)} vs deep ${thrown(150)}`);
});

test("water in the air lowers the sea until it lands", () => {
	const w = water({ level: 0.82 });
	const still = w.meanY;
	w.blast(180, still + 20, 1.5);
	run(w, 0.3);
	assert.ok(w.inAir > 0 && w.meanY > still, "the sea is lower while water flies");
	run(w, 5);
	assert.equal(w.inAir, 0);
	assert.ok(Math.abs(w.meanY - still) < 1e-9, "the water is all back");
});

test("crests are sharp and troughs are broad, like real waves", () => {
	// One steep wave (height × wavenumber = 0.4), positive heights downward.
	const n = 181;
	const k = (2 * Math.PI) / 60;
	const A = 0.4 / k;
	const raw = Array.from({ length: n }, (_, i) => A * Math.sin(k * i * 2));
	const shift = Array.from({ length: n }, (_, i) => -A * Math.cos(k * i * 2));
	const above = (sharpness: number) => {
		const out = new Float64Array(n);
		sharpenSurface(raw, shift, out, 2, 360, sharpness);
		return out.filter((v) => v < 0).length / n;
	};
	assert.ok(Math.abs(above(0) - 0.5) < 0.03, "a round wave is half crest, half trough");
	assert.ok(above(0.85) < 0.42, `crests should be narrow (${above(0.85).toFixed(2)} of the surface)`);
});
