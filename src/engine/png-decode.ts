import { inflateSync } from "node:zlib";

export type DecodedPng = {
	width: number;
	height: number;
	/** Pixels as RGBA, 4 bytes each, row-major. */
	rgba: Uint8Array;
};

/**
 * Decodes a non-interlaced PNG: 8-bit greyscale, RGB, grey + alpha or RGBA (what browsers
 * write and what the asset bake produces), or indexed colour at 1, 2, 4 or 8 bits (what
 * many pixel-art packs ship).
 */
export function decodePng(file: Uint8Array): DecodedPng {
	const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
	if (view.getUint32(0) !== 0x89504e47) throw new Error("Not a PNG");
	let pos = 8;
	let width = 0;
	let height = 0;
	let type = 0;
	let depth = 8;
	let palette: Uint8Array | undefined;
	let paletteAlpha: Uint8Array | undefined;
	const idat: Uint8Array[] = [];
	while (pos < file.length) {
		const length = view.getUint32(pos);
		const name = String.fromCharCode(file[pos + 4], file[pos + 5], file[pos + 6], file[pos + 7]);
		const data = file.subarray(pos + 8, pos + 8 + length);
		if (name === "IHDR") {
			width = view.getUint32(pos + 8);
			height = view.getUint32(pos + 12);
			depth = file[pos + 16];
			type = file[pos + 17];
			const interlace = file[pos + 20];
			const indexed = type === 3 && [1, 2, 4, 8].includes(depth);
			if (interlace !== 0 || !(indexed || (depth === 8 && [0, 2, 4, 6].includes(type)))) throw new Error(`Unsupported PNG (depth ${depth}, type ${type}, interlace ${interlace})`);
		} else if (name === "PLTE") palette = data;
		else if (name === "tRNS") paletteAlpha = data;
		else if (name === "IDAT") idat.push(data);
		else if (name === "IEND") break;
		pos += 12 + length;
	}
	const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[type]!;
	const raw = inflateSync(Buffer.concat(idat));
	// Bytes per row, and per pixel as the filters see it (at least one).
	const stride = Math.ceil((width * channels * depth) / 8);
	const step = Math.max(1, (channels * depth) >> 3);
	const pixels = new Uint8Array(stride * height);
	for (let y = 0; y < height; y++) {
		const filter = raw[y * (stride + 1)];
		const src = y * (stride + 1) + 1;
		const out = y * stride;
		for (let i = 0; i < stride; i++) {
			const x = raw[src + i];
			const a = i >= step ? pixels[out + i - step] : 0;
			const b = y > 0 ? pixels[out - stride + i] : 0;
			const c = i >= step && y > 0 ? pixels[out - stride + i - step] : 0;
			let v: number;
			switch (filter) {
				case 0:
					v = x;
					break;
				case 1:
					v = x + a;
					break;
				case 2:
					v = x + b;
					break;
				case 3:
					v = x + ((a + b) >> 1);
					break;
				case 4: {
					const p = a + b - c;
					const pa = Math.abs(p - a);
					const pb = Math.abs(p - b);
					const pc = Math.abs(p - c);
					v = x + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c);
					break;
				}
				default:
					throw new Error(`Bad PNG filter ${filter}`);
			}
			pixels[out + i] = v & 0xff;
		}
	}
	if (channels === 4) return { width, height, rgba: pixels };
	if (type === 3) {
		if (!palette) throw new Error("Indexed PNG without a palette");
		const rgba = new Uint8Array(width * height * 4);
		const mask = (1 << depth) - 1;
		for (let y = 0; y < height; y++) {
			for (let x = 0; x < width; x++) {
				const bit = x * depth;
				const index = (pixels[y * stride + (bit >> 3)] >> (8 - depth - (bit & 7))) & mask;
				const o = (y * width + x) * 4;
				rgba[o] = palette[index * 3];
				rgba[o + 1] = palette[index * 3 + 1];
				rgba[o + 2] = palette[index * 3 + 2];
				rgba[o + 3] = paletteAlpha && index < paletteAlpha.length ? paletteAlpha[index] : 255;
			}
		}
		return { width, height, rgba };
	}
	const rgba = new Uint8Array(width * height * 4);
	for (let i = 0; i < width * height; i++) {
		if (channels === 3) {
			rgba[i * 4] = pixels[i * 3];
			rgba[i * 4 + 1] = pixels[i * 3 + 1];
			rgba[i * 4 + 2] = pixels[i * 3 + 2];
			rgba[i * 4 + 3] = 255;
		} else {
			const g = pixels[i * channels];
			rgba[i * 4] = rgba[i * 4 + 1] = rgba[i * 4 + 2] = g;
			rgba[i * 4 + 3] = channels === 2 ? pixels[i * 2 + 1] : 255;
		}
	}
	return { width, height, rgba };
}
