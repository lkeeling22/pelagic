/**
 * The "hold to exit" overlay: the key dims, a ring fills clockwise from the top, and a
 * back arrow sits in the middle. Coordinates are key-local, 0..72.
 */

const CX = 36;
const CY = 36;
const RING_RADIUS = 24;
const RING_WIDTH = 4;
const DIM = 0.6;
const TRACK_ALPHA = 0.3;

// Back arrow: a shaft and a triangular head pointing left.
const SHAFT = { x0: 32, x1: 48, y0: 33, y1: 39 };
const HEAD: [number, number][] = [
	[22, 36],
	[34, 25],
	[34, 47],
];

/** SVG for the overlay at `progress` (0..1), drawn over a key whose window starts at (x0, y0). */
export function overlaySvg(progress: number, x0: number, y0: number): string {
	if (progress <= 0) return "";
	const circumference = 2 * Math.PI * RING_RADIUS;
	const dash = (progress * circumference).toFixed(1);
	const head = HEAD.map(([x, y]) => `${x},${y}`).join(" ");
	return (
		`<g transform="translate(${x0} ${y0})">` +
		`<rect width="72" height="72" fill="#000" fill-opacity="${DIM}"/>` +
		`<circle cx="${CX}" cy="${CY}" r="${RING_RADIUS}" fill="none" stroke="#fff" stroke-opacity="${TRACK_ALPHA}" stroke-width="${RING_WIDTH}"/>` +
		`<circle cx="${CX}" cy="${CY}" r="${RING_RADIUS}" fill="none" stroke="#fff" stroke-width="${RING_WIDTH}" ` +
		`stroke-dasharray="${dash} ${circumference.toFixed(1)}" transform="rotate(-90 ${CX} ${CY})"/>` +
		`<rect x="${SHAFT.x0}" y="${SHAFT.y0}" width="${SHAFT.x1 - SHAFT.x0}" height="${SHAFT.y1 - SHAFT.y0}" fill="#fff"/>` +
		`<polygon points="${head}" fill="#fff"/>` +
		`</g>`
	);
}

function inTriangle(px: number, py: number): boolean {
	const [[ax, ay], [bx, by], [cx, cy]] = HEAD;
	const d1 = (px - bx) * (ay - by) - (ax - bx) * (py - by);
	const d2 = (px - cx) * (by - cy) - (bx - cx) * (py - cy);
	const d3 = (px - ax) * (cy - ay) - (cx - ax) * (py - ay);
	const hasNeg = d1 < 0 || d2 < 0 || d3 < 0;
	const hasPos = d1 > 0 || d2 > 0 || d3 > 0;
	return !(hasNeg && hasPos);
}

/** Draws the overlay into packed RGB pixels of a `size` × `size` key. */
export function overlayRaster(pixels: Uint8Array, size: number, progress: number): void {
	if (progress <= 0) return;
	const scale = 72 / size;
	const sweep = progress * 2 * Math.PI;
	for (let py = 0; py < size; py++) {
		for (let px = 0; px < size; px++) {
			const x = (px + 0.5) * scale;
			const y = (py + 0.5) * scale;
			const i = (py * size + px) * 3;
			let white = 0;

			const d = Math.hypot(x - CX, y - CY);
			// Soft-edged ring coverage, 1 px of anti-aliasing each side.
			const ring = Math.max(0, Math.min(1, RING_WIDTH / 2 + 0.5 - Math.abs(d - RING_RADIUS)));
			if (ring > 0) {
				// Angle clockwise from 12 o'clock.
				let angle = Math.atan2(x - CX, -(y - CY));
				if (angle < 0) angle += 2 * Math.PI;
				white = ring * (angle <= sweep ? 1 : TRACK_ALPHA);
			}
			if ((x >= SHAFT.x0 && x <= SHAFT.x1 && y >= SHAFT.y0 && y <= SHAFT.y1) || inTriangle(x, y)) white = 1;

			for (let c = 0; c < 3; c++) {
				const dimmed = pixels[i + c] * (1 - DIM);
				pixels[i + c] = dimmed + (255 - dimmed) * white;
			}
		}
	}
}
