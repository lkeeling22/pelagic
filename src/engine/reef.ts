import { mulberry32 } from "./random.ts";
import type { OceanSettings } from "../settings.ts";

/**
 * Where the cartoon reef goes on the sand. Like a picture book, the reef frames the scene:
 * a cluster of rocks and coral on each side, a few shells and a starfish in between, and
 * open water and sand in the middle for the animals.
 */

export type ReefKind = "rock" | "pore" | "bump" | "pink" | "tube" | "shell" | "conch" | "star" | "pebble";

export type ReefPiece = {
	kind: ReefKind;
	/** Centre x and the y it rests on, world px. */
	x: number;
	base: number;
	/** Width, world px; height follows from the kind. */
	w: number;
	/** 0 at the far edge of the sand .. 1 nearest the viewer; drawn back to front. */
	depth: number;
	seed: number;
	flip: boolean;
	/** The rock the octopus lives under. */
	home?: boolean;
};

type Env = { width: number; height: number; seabedY(x: number): number };

/** Widths in metres. */
const SIZE: Record<ReefKind, number> = { rock: 0.42, pore: 0.3, bump: 0.26, pink: 0.28, tube: 0.22, shell: 0.1, conch: 0.12, star: 0.15, pebble: 0.05 };
/** Height ÷ width. */
export const ASPECT: Record<ReefKind, number> = { rock: 0.62, pore: 0.62, bump: 0.7, pink: 0.6, tube: 1.25, shell: 0.8, conch: 0.62, star: 0.42, pebble: 0.55 };

export function layoutReef(env: Env, s: OceanSettings, seed: number, pxPerMetre: number): ReefPiece[] {
	const r = mulberry32(seed + 11);
	const out: ReefPiece[] = [];
	const W = env.width;
	const sandAt = (x: number, depth: number) => {
		const far = env.seabedY(x);
		return far + (env.height - far) * depth;
	};
	const add = (kind: ReefKind, x: number, depth: number, scale = 1, home = false) => {
		// Further back looks smaller: a floor seen from just above it.
		const w = SIZE[kind] * pxPerMetre * scale * (0.72 + 0.4 * depth) * (0.9 + r() * 0.2);
		out.push({ kind, x, base: sandAt(x, depth), w, depth, seed: Math.floor(r() * 1e6), flip: r() < 0.5, home });
	};
	// The deck repeats the side clusters every 360 px or so, so an XL is framed the same way.
	const groups = Math.max(1, Math.round(W / 360));
	const span = W / groups;
	if (s.coral) {
		const extra = s.coralAmount === "few" ? 0 : s.coralAmount === "some" ? 1 : 2;
		for (let g = 0; g < groups; g++) {
			const L = g * span;
			const R = L + span;
			// Left: a big rock with an orange coral in front and a tube sponge behind.
			add("rock", L + span * 0.09, 0.12, 1, g === 0);
			add("pore", L + span * 0.17, 0.55);
			if (extra >= 1) add("tube", L + span * 0.02, 0.05, 0.9);
			if (extra >= 2) add("bump", L + span * 0.3, 0.3, 0.8);
			// Right: a pink coral and a green bump coral in front of a smaller rock.
			add("rock", R - span * 0.12, 0.08, 0.8);
			add("pink", R - span * 0.2, 0.45);
			add("bump", R - span * 0.05, 0.62, 0.95);
			if (extra >= 1) add("tube", R - span * 0.3, 0.1, 0.75);
			if (extra >= 2) add("pore", R - span * 0.36, 0.7, 0.7);
		}
	}
	if (s.shells) {
		for (let g = 0; g < groups; g++) {
			const L = g * span;
			add("shell", L + span * (0.38 + r() * 0.08), 0.75);
			add("conch", L + span * (0.6 + r() * 0.08), 0.6);
			for (let k = 0; k < 4; k++) add("pebble", L + span * (0.3 + r() * 0.45), 0.3 + r() * 0.6);
		}
	}
	if (s.starfish) {
		for (let i = 0; i < s.starCount * groups; i++) add("star", W * (0.28 + ((i * 0.618 + 0.13) % 1) * 0.46), 0.5 + r() * 0.4);
	}
	return out.sort((a, b) => a.depth - b.depth);
}
