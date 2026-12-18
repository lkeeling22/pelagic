import { constants, crc32, deflate, deflateSync } from "node:zlib";

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function chunk(type: string, data: Buffer): Buffer {
	const out = Buffer.alloc(12 + data.length);
	out.writeUInt32BE(data.length, 0);
	out.write(type, 4, "ascii");
	data.copy(out, 8);
	out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
	return out;
}

const DEFLATE = { level: 1, strategy: constants.Z_RLE };

/** Encodes width × height packed RGB pixels (3 bytes each, row-major) as a PNG. */
export function encodePng(width: number, height: number, rgb: Uint8Array): Buffer {
	return assemble(width, height, deflateSync(filter(width, height, rgb), DEFLATE));
}

/**
 * Like encodePng, but compresses on Node's worker threadpool, so several keys compress in
 * parallel and the render loop isn't blocked.
 */
export function encodePngAsync(width: number, height: number, rgb: Uint8Array): Promise<Buffer> {
	const raw = filter(width, height, rgb);
	return new Promise((resolve, reject) =>
		deflate(raw, DEFLATE, (error, data) => (error ? reject(error) : resolve(assemble(width, height, data)))),
	);
}

/** Each scanline gets a leading filter byte; "Sub" (1) compresses smooth gradients well. */
function filter(width: number, height: number, rgb: Uint8Array): Buffer {
	const stride = width * 3;
	const raw = Buffer.allocUnsafe((stride + 1) * height);
	for (let y = 0; y < height; y++) {
		const row = y * (stride + 1);
		const src = y * stride;
		raw[row] = 1;
		raw[row + 1] = rgb[src];
		raw[row + 2] = rgb[src + 1];
		raw[row + 3] = rgb[src + 2];
		for (let i = 3; i < stride; i++) raw[row + 1 + i] = (rgb[src + i] - rgb[src + i - 3]) & 0xff;
	}
	return raw;
}

function assemble(width: number, height: number, data: Buffer): Buffer {
	const header = Buffer.alloc(13);
	header.writeUInt32BE(width, 0);
	header.writeUInt32BE(height, 4);
	header[8] = 8; // bit depth
	header[9] = 2; // colour type: truecolour RGB
	// compression, filter and interlace methods all 0
	return Buffer.concat([SIGNATURE, chunk("IHDR", header), chunk("IDAT", data), chunk("IEND", Buffer.alloc(0))]);
}
