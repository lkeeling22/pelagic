import { halfLength } from "../shoal.ts";
import type { Fish, Jelly } from "../creatures.ts";
import type { OceanWorld } from "../ocean-world.ts";
import type { RGB } from "./color.ts";
import type { Frame } from "./frame.ts";
import { drawMermaid } from "./mermaid.ts";
import { blockSize, drawPixelSprite, pixelate, pixelBegin } from "./pixel-sprites.ts";
import { drawToonPlant } from "./toon-plants.ts";
import { drawFarSchools, drawPixelPlants } from "./pixel-scenery.ts";
import { drawBoat } from "./pixel-boat.ts";
import { drawOctopus, drawToonCrab, drawTurtle, setMinStroke } from "./toon-critters.ts";
import type { LinLook } from "./palette.ts";

const WHITE: RGB = [1, 1, 1];

/** Draws every moving thing onto the key, back to front. */
export function drawLife(f: Frame, world: OceanWorld, look: LinLook): void {
	const scene = blockSize(f, world.settings.scenePixel);
	drawFarSchools(f, world, scene);
	for (const p of world.plants) drawToonPlant(f, p, world.zoom / 2.25);
	drawPixelPlants(f, world, scene);
	// The drawn critters are turned into crisp pixel art at the scene's pixel size.
	const critters = world.crab !== undefined || world.visitor !== undefined || world.mermaid !== undefined;
	if (critters) {
		const B = blockSize(f, world.settings.scenePixel);
		pixelBegin(f);
		setMinStroke(B > 1 ? (B * 1.05) / f.s : 0);
		if (world.visitor?.kind === "octopus") drawOctopus(f, world.visitor, world.time);
		if (world.crab) drawToonCrab(f, world.crab, world.time);
		if (world.visitor?.kind === "turtle") drawTurtle(f, world.visitor);
		if (world.mermaid) drawMermaid(f, world.mermaid, world.time);
		setMinStroke(0);
		pixelate(f, B);
	}
	bubbles(f, world);
	snow(f, world, look);
}

/** The pixel-art sprites, drawn crisp over the finished (pixelated) scene. */
export function drawSprites(f: Frame, world: OceanWorld, look: LinLook): void {
	const scale = world.settings.fishScale;
	// The big visitors are further off, behind the tank's own fish.
	for (const fish of world.passers) pixelFish(f, fish, world, 0.2);
	for (const j of world.jellies) peach(f, j, look, scale);
	for (const fish of world.fish) pixelFish(f, fish, world, 0.18);
	drawBoat(f, world, look);
}

/** Peach, a little pink jellyfish, pulsing along; she glows softly in the dark. */
function peach(f: Frame, j: Jelly, look: LinLook, scale: number): void {
	const length = halfLength("peach", scale) * 2;
	const reach = length * 1.5;
	if (!f.overlaps(j.x - reach, j.y - reach, j.x + reach, j.y + reach)) return;
	drawPixelSprite(f, {
		species: "peach",
		action: j.stranded ? "rest" : "swim",
		clock: j.anim,
		x: j.x,
		y: j.y,
		length,
		flip: j.vx > 2,
		squash: 1,
		fogd: 0.15,
		emit: look.glow ? PEACH_GLOW : undefined,
	});
}
const PEACH_GLOW = [0.05, 0.015, 0.03] as const;

/** A pixel-art fish: swimming, idling when it hangs still, nibbling when it has come to look at something. */
function pixelFish(f: Frame, fish: Fish, world: OceanWorld, fogd: number): void {
	// Generous: some art is taller than it is long (the seahorse).
	const reach = fish.size * 2.2;
	if (!f.overlaps(fish.x - reach, fish.y - reach, fish.x + reach, fish.y + reach)) return;
	const speed = Math.hypot(fish.vx, fish.vy);
	const it = fish.interest;
	const feeding = it !== undefined && world.time >= it.from && fish.scared === 0 && Math.hypot(fish.x - it.x, fish.y - it.y) < fish.size * 2.8 && speed < 18;
	drawPixelSprite(f, {
		species: fish.species,
		// The blobfish crawls (its crawl is its "rest" loop) and sits still when it stops.
		action: fish.guest === "crawler" ? "rest" : feeding ? "feed" : fish.stranded || speed < 6 ? "rest" : "swim",
		// Fleeing, the tail beats faster.
		clock: fish.anim * (fish.scared > 0 ? 1.8 : 1),
		x: fish.x,
		y: fish.y,
		length: fish.size * 2,
		flip: fish.turn > 0,
		// Seen end-on halfway through a turn.
		squash: Math.max(0.2, Math.abs(fish.turn)),
		fogd,
	});

}

// ---------------------------------------------------------------- Plants

// ---------------------------------------------------------------- Fish

// ---------------------------------------------------------------- Jellyfish

// ---------------------------------------------------------------- Crab

// ---------------------------------------------------------------- Bubbles, snow, droplets

/** Air bubbles: nearly invisible inside, with a bright rim and a pinpoint highlight. */
/**
 * Cartoon bubbles: clear, with a bright ring round the edge, a faint sheen inside, and a
 * curved glint and a dot of light on the upper side. They wobble as they rise.
 */
function bubbles(f: Frame, world: OceanWorld): void {
	const tint: RGB = [0.8, 0.95, 1];
	const pixel = 1 / f.s;
	for (const b of world.bubbles) {
		const r = Math.max(1.2 * pixel, b.r * 1.25);
		// Big bubbles wobble out of round.
		const wob = Math.min(0.12, b.r * 0.03);
		const sx = 1 + wob * Math.sin(b.phase * 2.3);
		const sy = 1 - wob * Math.sin(b.phase * 2.3);
		if (!f.overlaps(b.x - r - 1, b.y - r - 1, b.x + r + 1, b.y + r + 1)) continue;
		f.each(b.x - r - 1, b.y - r - 1, b.x + r + 1, b.y + r + 1, (px, py, wx, wy) => {
			const d = Math.hypot((wx - b.x) / sx, (wy - b.y) / sy) / r;
			if (d > 1.2) return;
			const edge = f.cover((d - 1) * r);
			const ring = Math.max(0, 1 - Math.abs(d - 0.9) * r / Math.max(pixel, r * 0.14));
			f.put(px, py, tint, (0.12 + 0.75 * ring) * edge, 0.04);
			// The glint: a short arc on the upper left and a small round dot.
			const a = Math.atan2(wy - b.y, wx - b.x);
			if (d > 0.55 && d < 0.78 && a < -1.7 && a > -2.9) f.add(px, py, WHITE, 0.7 * edge);
			const hd = Math.hypot(wx - (b.x + r * 0.38), wy - (b.y - r * 0.4)) / r;
			if (hd < 0.16) f.add(px, py, WHITE, (1 - hd / 0.16) * 0.8);
		});
	}
}

/** Marine snow: specks of drifting organic matter catching the light, softer the farther away. */
function snow(f: Frame, world: OceanWorld, look: LinLook): void {
	for (const p of world.snow) {
		const blur = 0.5 + p.z * 1.2;
		const r = p.size * 0.6 + blur * 0.4;
		if (!f.overlaps(p.x - r * 2, p.y - r * 2, p.x + r * 2, p.y + r * 2)) continue;
		const bright = (0.55 - p.z * 0.35) * (0.6 + p.size * 0.6);
		f.each(p.x - r * 2, p.y - r * 2, p.x + r * 2, p.y + r * 2, (px, py, wx, wy) => {
			if (!f.underwater(px, py)) return;
			const d2 = ((wx - p.x) ** 2 + (wy - p.y) ** 2) / (r * r);
			const k = Math.exp(-d2 * 1.6) * bright;
			if (k < 0.01) return;
			const L = py * 3;
			if (look.glow) f.add(px, py, look.snow, k * 1.6);
			else {
				const i = py * f.res + px;
				f.r[i] += look.snow[0] * f.light[L] * k * 0.5;
				f.g[i] += look.snow[1] * f.light[L + 1] * k * 0.5;
				f.b[i] += look.snow[2] * f.light[L + 2] * k * 0.5;
			}
		});
	}
}
