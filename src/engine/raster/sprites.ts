import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { decodePng } from "../png-decode.ts";

/**
 * The baked images of real CC0 scans (see scripts/assets): an albedo image (colour and
 * coverage) and a normal image (surface direction) per sprite, plus tileable photo
 * textures. Loaded lazily the first time a layout uses them, and kept as bytes.
 */

export type SpriteInfo = {
	id: string;
	/** Pixel size of the baked image. */
	width: number;
	height: number;
	/** Width in the scene, metres. */
	metres: number;
	role: string;
	/** Bleached museum specimen: shade it with a living colour. */
	tint: boolean;
};

type Level = {
	w: number;
	h: number;
	/** Linear-light colour premultiplied by alpha, then alpha, as 16-bit fixed point (0..65535). */
	px: Uint16Array;
	/** Normal (x right, y up, z toward the viewer) as 0..255. */
	nrm: Uint8Array | undefined;
};

export type Sprite = SpriteInfo & { levels: Level[] };

/** Where the baked assets are: next to the built plugin, or in the repository when testing. */
function findAssets(): string | undefined {
	const candidates = [
		process.env.PELAGIC_ASSETS,
		fileURLToPath(new URL("../assets/", import.meta.url)),
		fileURLToPath(new URL("../../../com.reform.pelagic.sdPlugin/assets/", import.meta.url)),
	];
	return candidates.find((dir) => dir && existsSync(`${dir}/assets.json`));
}

/** The folder the baked assets are in, if found. */
export const ASSET_DIR = findAssets();
const DIR = ASSET_DIR;
const INDEX: Record<string, SpriteInfo> = (() => {
	if (!DIR) return {};
	const raw = JSON.parse(readFileSync(`${DIR}/assets.json`, "utf8")) as Record<string, Omit<SpriteInfo, "id">>;
	const out: Record<string, SpriteInfo> = {};
	for (const [id, info] of Object.entries(raw)) out[id] = { ...info, id };
	return out;
})();

/** True when the baked assets were found (they ship with the plugin). */
export const ASSETS_AVAILABLE = Object.keys(INDEX).length > 0;

export function spriteInfo(id: string): SpriteInfo | undefined {
	return INDEX[id];
}

/** Every sprite id with the given role, in a stable order. */
export function spritesWithRole(role: string): string[] {
	return Object.keys(INDEX)
		.filter((id) => INDEX[id].role === role)
		.sort();
}

/** sRGB byte → linear light, as 16-bit fixed point. */
const TO_LINEAR = new Float32Array(256);
for (let i = 0; i < 256; i++) {
	const c = i / 255;
	TO_LINEAR[i] = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

const cache = new Map<string, Sprite>();

/** Loads a sprite's images (once) and builds its chain of half-size levels. */
export function loadSprite(id: string): Sprite | undefined {
	const hit = cache.get(id);
	if (hit) return hit;
	const info = INDEX[id];
	if (!info || !DIR) return undefined;
	const albedo = decodePng(readFileSync(`${DIR}/${id}.albedo.png`));
	const normalFile = `${DIR}/${id}.normal.png`;
	const normal = existsSync(normalFile) ? decodePng(readFileSync(normalFile)) : undefined;

	const w = albedo.width;
	const h = albedo.height;
	const px = new Uint16Array(w * h * 4);
	for (let i = 0; i < w * h; i++) {
		const a = albedo.rgba[i * 4 + 3] / 255;
		px[i * 4] = Math.round(TO_LINEAR[albedo.rgba[i * 4]] * a * 65535);
		px[i * 4 + 1] = Math.round(TO_LINEAR[albedo.rgba[i * 4 + 1]] * a * 65535);
		px[i * 4 + 2] = Math.round(TO_LINEAR[albedo.rgba[i * 4 + 2]] * a * 65535);
		px[i * 4 + 3] = Math.round(a * 65535);
	}
	let nrm: Uint8Array | undefined;
	if (normal && normal.width === w && normal.height === h) {
		nrm = new Uint8Array(w * h * 3);
		for (let i = 0; i < w * h; i++) {
			nrm[i * 3] = normal.rgba[i * 4];
			nrm[i * 3 + 1] = normal.rgba[i * 4 + 1];
			nrm[i * 3 + 2] = normal.rgba[i * 4 + 2];
		}
	}
	const levels: Level[] = [{ w, h, px, nrm }];
	const wrap = info.role === "texture";
	while (levels.at(-1)!.w > 8 && levels.at(-1)!.h > 8) levels.push(half(levels.at(-1)!, wrap));
	const sprite: Sprite = { ...info, levels };
	cache.set(id, sprite);
	return sprite;
}

/** Averages 2 × 2 blocks: premultiplied colour stays correct at soft edges. */
function half(src: Level, wrap: boolean): Level {
	const w = Math.max(1, src.w >> 1);
	const h = Math.max(1, src.h >> 1);
	const px = new Uint16Array(w * h * 4);
	const nrm = src.nrm ? new Uint8Array(w * h * 3) : undefined;
	for (let y = 0; y < h; y++)
		for (let x = 0; x < w; x++) {
			const o = (y * w + x) * 4;
			let wsum = 0;
			const n = [0, 0, 0];
			for (let dy = 0; dy < 2; dy++)
				for (let dx = 0; dx < 2; dx++) {
					let sx = x * 2 + dx;
					let sy = y * 2 + dy;
					if (sx >= src.w) sx = wrap ? 0 : src.w - 1;
					if (sy >= src.h) sy = wrap ? 0 : src.h - 1;
					const i = sy * src.w + sx;
					for (let c = 0; c < 4; c++) px[o + c] += src.px[i * 4 + c] / 4;
					if (src.nrm && nrm) {
						// Weight normals by coverage, so edges don't pick up the empty background's.
						const a = src.px[i * 4 + 3] + 1;
						wsum += a;
						for (let c = 0; c < 3; c++) n[c] += src.nrm[i * 3 + c] * a;
					}
				}
			if (nrm) for (let c = 0; c < 3; c++) nrm[(y * w + x) * 3 + c] = Math.round(n[c] / wsum);
		}
	return { w, h, px, nrm };
}

/**
 * Where a sprite's outline starts at horizontal position u (0..1): the fraction of its
 * height from the top down to the first solid pixel in that column, or 1 if it is empty.
 */
export function opaqueTop(id: string, u: number): number {
	const sp = loadSprite(id);
	if (!sp) return 0;
	const L = sp.levels.find((l) => l.w <= 96) ?? sp.levels.at(-1)!;
	const x = Math.max(0, Math.min(L.w - 1, Math.floor(u * L.w)));
	for (let y = 0; y < L.h; y++) if (L.px[(y * L.w + x) * 4 + 3] > 32768) return y / L.h;
	return 1;
}

/** The level to sample when `texels` of the full-size image cover one output pixel. */
export function levelFor(sprite: Sprite, texels: number): number {
	const level = Math.floor(Math.log2(Math.max(1, texels)));
	return Math.min(sprite.levels.length - 1, level);
}

/**
 * Samples a level at (u, v) in 0..1 (v down), bilinearly. Writes premultiplied linear
 * colour and alpha to out[0..3], and the surface normal (x right, y down, z out) to
 * out[4..6]. Outside the image, alpha is 0 unless the sprite is a wrapping texture.
 */
export function sample(sprite: Sprite, level: number, u: number, v: number, out: Float32Array): void {
	const L = sprite.levels[level];
	const wrap = sprite.role === "texture";
	let fx = u * L.w - 0.5;
	let fy = v * L.h - 0.5;
	if (wrap) {
		fx = ((fx % L.w) + L.w) % L.w;
		fy = ((fy % L.h) + L.h) % L.h;
	}
	const x0 = Math.floor(fx);
	const y0 = Math.floor(fy);
	const tx = fx - x0;
	const ty = fy - y0;
	for (let c = 0; c < 7; c++) out[c] = 0;
	let nw = 0;
	for (let k = 0; k < 4; k++) {
		let x = x0 + (k & 1);
		let y = y0 + (k >> 1);
		const wgt = (k & 1 ? tx : 1 - tx) * (k >> 1 ? ty : 1 - ty);
		if (wgt === 0) continue;
		if (wrap) {
			if (x >= L.w) x -= L.w;
			if (y >= L.h) y -= L.h;
		} else if (x < 0 || y < 0 || x >= L.w || y >= L.h) continue;
		const i = y * L.w + x;
		out[0] += L.px[i * 4] * wgt;
		out[1] += L.px[i * 4 + 1] * wgt;
		out[2] += L.px[i * 4 + 2] * wgt;
		const a = L.px[i * 4 + 3] * wgt;
		out[3] += a;
		if (L.nrm) {
			out[4] += L.nrm[i * 3] * a;
			out[5] += L.nrm[i * 3 + 1] * a;
			out[6] += L.nrm[i * 3 + 2] * a;
			nw += a;
		}
	}
	for (let c = 0; c < 4; c++) out[c] /= 65535;
	if (nw > 0) {
		out[4] = out[4] / nw / 127.5 - 1;
		out[5] = -(out[5] / nw / 127.5 - 1);
		out[6] = out[6] / nw / 127.5 - 1;
	} else {
		out[4] = 0;
		out[5] = 0;
		out[6] = 1;
	}
}
