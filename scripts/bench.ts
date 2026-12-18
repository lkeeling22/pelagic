import { lookFor } from "../src/engine/looks.ts";
import { OceanWorld } from "../src/engine/ocean-world.ts";
import { encodePng } from "../src/engine/png.ts";
import { mulberry32 } from "../src/engine/random.ts";
import { renderKey, TILE } from "../src/engine/raster/render.ts";
import { parseSettings } from "../src/settings.ts";
for (const [c, r, res, theme] of [[5, 3, 72, "tropical"], [8, 4, 96, "tropical"], [8, 4, 96, "deep"]] as const) {
	const s = parseSettings({ theme });
	const w = new OceanWorld(c * TILE, r * TILE, s, mulberry32(1));
	const look = lookFor(s.theme, {});
	const caches = Array.from({ length: c * r }, () => ({}));
	for (let i = 0; i < 120; i++) w.step(1 / 60);
	// Warm up: the first frame decodes the scans and builds each key's scenery.
	let t0 = performance.now();
	for (let y = 0; y < r; y++) for (let x = 0; x < c; x++) renderKey(w, x, y, res, look, { lightRays: true, caustics: true }, caches[y * c + x]);
	const build = performance.now() - t0;
	let render = 0, png = 0, bytes = 0; const frames = 25;
	for (let f = 0; f < frames; f++) {
		for (let k = 0; k < 2; k++) w.step(1 / 60);
		for (let y = 0; y < r; y++) for (let x = 0; x < c; x++) {
			let t = performance.now();
			const b = renderKey(w, x, y, res, look, { lightRays: true, caustics: true }, caches[y * c + x]);
			render += performance.now() - t; t = performance.now();
			bytes += encodePng(res, res, b).length; png += performance.now() - t;
		}
	}
	console.log(`${c}x${r}@${res} ${theme}: render ${(render / frames).toFixed(1)} ms/frame, png ${(png / frames).toFixed(1)} ms/frame, ${(bytes / frames / (c * r) / 1024).toFixed(1)} KB/key, first frame ${build.toFixed(0)} ms`);
}
