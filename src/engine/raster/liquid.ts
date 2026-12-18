import type { OceanWorld } from "../ocean-world.ts";
import type { Frame } from "./frame.ts";
import { fbm } from "./noise.ts";
import type { LinLook } from "./palette.ts";

/**
 * Flying water drawn as one liquid, not as separate dots: every blob adds to a smooth
 * field, and where the field is strong enough there is water (metaballs). Blobs near each
 * other melt into sheets, strings and fat drops. The water is clear: it bends the view
 * of what is behind it, tints it, reflects the sky at grazing angles along its edges, and
 * catches the sun in a sharp highlight.
 */

/** A blob's field reaches this many radii, and the surface sits where the field is THRESHOLD. */
const REACH = 2.2;
const THRESHOLD = 0.5;

type Buffers = { field: Float32Array; gx: Float32Array; gy: Float32Array; r: Float32Array; g: Float32Array; b: Float32Array };
const scratch = new WeakMap<Frame, Buffers>();

export function drawLiquid(f: Frame, world: OceanWorld, L: LinLook): void {
	const drops = world.water.droplets;
	if (drops.length === 0) return;
	const res = f.res;
	let buf = scratch.get(f);
	if (!buf) {
		const n = res * res;
		buf = { field: new Float32Array(n), gx: new Float32Array(n), gy: new Float32Array(n), r: new Float32Array(n), g: new Float32Array(n), b: new Float32Array(n) };
		scratch.set(f, buf);
	}
	const { field, gx, gy } = buf;
	let x0 = res;
	let y0 = res;
	let x1 = -1;
	let y1 = -1;
	const s = f.s;
	for (const d of drops) {
		const R = d.r * REACH;
		if (!f.overlaps(d.x - R, d.y - R, d.x + R, d.y + R)) continue;
		const px0 = Math.max(0, Math.floor((d.x - R - f.x0) * s));
		const py0 = Math.max(0, Math.floor((d.y - R - f.y0) * s));
		const px1 = Math.min(res - 1, Math.ceil((d.x + R - f.x0) * s));
		const py1 = Math.min(res - 1, Math.ceil((d.y + R - f.y0) * s));
		if (px0 < x0) x0 = px0;
		if (py0 < y0) y0 = py0;
		if (px1 > x1) x1 = px1;
		if (py1 > y1) y1 = py1;
		const inv = 1 / (R * R);
		for (let py = py0; py <= py1; py++) {
			const dy = f.y0 + (py + 0.5) / s - d.y;
			for (let px = px0; px <= px1; px++) {
				const dx = f.x0 + (px + 0.5) / s - d.x;
				const q = (dx * dx + dy * dy) * inv;
				if (q >= 1) continue;
				const k = 1 - q;
				const i = py * res + px;
				field[i] += k * k * k;
				// d(field)/dx = -6·k²·dx/R².
				const g = -6 * k * k * inv;
				gx[i] += g * dx;
				gy[i] += g * dy;
			}
		}
	}
	if (x1 < 0) return;

	// Copy what is behind, so the water can show it bent.
	const { r: br, g: bg, b: bb } = buf;
	for (let py = y0; py <= y1; py++) {
		for (let px = x0; px <= x1; px++) {
			const i = py * res + px;
			br[i] = f.r[i];
			bg[i] = f.g[i];
			bb[i] = f.b[i];
		}
	}
	const sky = [L.skyHorizon[0] * 0.7 + L.skyZenith[0] * 0.3, L.skyHorizon[1] * 0.7 + L.skyZenith[1] * 0.3, L.skyHorizon[2] * 0.7 + L.skyZenith[2] * 0.3];
	// The sun's direction in the picture: toward its side of the sky, from above.
	const sunX = (L.sunAcross - 0.5) * 1.2;
	const sunY = -0.8;
	const sunZ = 0.6;
	const sl = Math.hypot(sunX, sunY, sunZ);
	const hx = sunX / sl;
	const hy = sunY / sl;
	const hz = sunZ / sl + 1;
	const hl = Math.hypot(hx, hy, hz);
	const sunPower = L.night ? 0.35 : 2.6 * Math.min(1, L.sunlight);
	const pixel = 1 / s;

	for (let py = y0; py <= y1; py++) {
		for (let px = x0; px <= x1; px++) {
			const i = py * res + px;
			const F = field[i];
			if (F < THRESHOLD * 0.6) {
				field[i] = gx[i] = gy[i] = 0;
				continue;
			}
			const gxi = gx[i];
			const gyi = gy[i];
			field[i] = gx[i] = gy[i] = 0;
			// Underwater the blobs are part of the sea already.
			if (f.underwater(px, py)) continue;
			const glen = Math.hypot(gxi, gyi) + 1e-4;
			// Distance to the surface of the liquid, world px (negative inside).
			const sd = (THRESHOLD - F) / glen;
			const cover = f.cover(sd);
			if (cover <= 0) continue;
			// Surface normal: outward in the picture, and toward us in the middle of thick water.
			const nx = -gxi / glen;
			const ny = -gyi / glen;
			const depth = Math.min(1, Math.max(0, -sd) / 2.5);
			const nz = Math.sqrt(depth);
			const tl = Math.sqrt(nx * nx * (1 - depth) + ny * ny * (1 - depth) + nz * nz) || 1;
			const ux = (nx * Math.sqrt(1 - depth)) / tl;
			const uy = (ny * Math.sqrt(1 - depth)) / tl;
			const uz = nz / tl;
			// Refraction: the view behind is shifted and magnified like through a lens.
			const sx = Math.max(x0, Math.min(x1, Math.round(px - ux * 2.2 * depth * s * pixel * 2)));
			const sy = Math.max(y0, Math.min(y1, Math.round(py - uy * 2.2 * depth * s * pixel * 2)));
			const j = sy * res + sx;
			// Fresnel: clear face-on, mirror-like at the edges.
			const fres = 0.06 + 0.7 * Math.pow(1 - uz, 3);
			const spec = Math.pow(Math.max(0, (ux * hx + uy * hy + uz * hz) / hl), 60) * sunPower;
			let r = (br[j] * 0.72 + L.waterTop[0] * 0.18) * (1 - fres) + sky[0] * 1.25 * fres + L.sun[0] * spec;
			let g = (bg[j] * 0.8 + L.waterTop[1] * 0.2) * (1 - fres) + sky[1] * 1.25 * fres + L.sun[1] * spec;
			let b = (bb[j] * 0.86 + L.waterTop[2] * 0.22) * (1 - fres) + sky[2] * 1.25 * fres + L.sun[2] * spec;
			// Thrown water is full of air: thin sheets and spray look frothy white, swirling as they fly.
			const froth = (1 - depth) * 0.45 + 0.25 * Math.max(0, fbm(f.wx(px) * 0.35, f.wy(py) * 0.35 + world.time * 3, 2) - 0.45);
			const lightK = L.night ? 0.25 : 1;
			r += (sky[0] * 1.3 * lightK - r) * froth;
			g += (sky[1] * 1.3 * lightK - g) * froth;
			b += (sky[2] * 1.3 * lightK - b) * froth;
			// A thin bright line where the light catches the very edge.
			const rim = Math.max(0, 1 - Math.abs(sd + pixel) / pixel) * 0.35 * Math.max(0, -uy * 0.5 + 0.6);
			r += sky[0] * rim;
			g += sky[1] * rim;
			b += sky[2] * rim;
			f.r[i] = f.r[i] * (1 - cover) + r * cover;
			f.g[i] = f.g[i] * (1 - cover) + g * cover;
			f.b[i] = f.b[i] * (1 - cover) + b * cover;
		}
	}
}
