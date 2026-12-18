import type { LookName } from "./looks.ts";
import { mulberry32 } from "./random.ts";
import type { Random } from "./random.ts";
import { spriteInfo } from "./raster/sprites.ts";
import type { OceanSettings } from "../settings.ts";

/**
 * Where the scanned reef life goes on the sand. The deck is a close window onto a metre
 * or two of sea floor: a few real corals, rocks and shells kept low along the bottom, a
 * couple more further back in the haze, and open water above for the fish.
 */

/**
 * Drawing pass: "back" sits on the far edge of the sand, softened by distance; "front"
 * stands on the sand nearer the glass.
 */
export type Stage = "back" | "front";

export type Prop = {
	id: string;
	role: string;
	/** Centre x and bottom y, world px. */
	x: number;
	base: number;
	w: number;
	h: number;
	flip: boolean;
	/** Extra distance into the haze (see Layer.fogd). */
	fogd: number;
	stage: Stage;
	/** Colour for bleached or grey specimens: an index into the look's coral colours, or a fixed colour. */
	tint?: number | string;
	/** Drawing order when not simply back to front (on top of a rock). */
	z?: number;
	/** Brightness multiplier. */
	dark?: number;
	shadow?: boolean;
};

type Env = { width: number; height: number; seabedY(x: number): number };

const pick = <T>(r: Random, list: readonly T[]): T => list[Math.floor(r() * list.length)];

/** Corals that stay compact when shown close up (the big table and elkhorn colonies would fill the window). */
const CORALS = ["coral-brain", "coral-honeycomb", "coral-cauliflower", "coral-birdsnest", "coral-staghorn", "coral-bushy", "coral-cabbage", "coral-finger", "coral-lettuce", "coral-lace"];
const ROCKS = ["boulder-1", "boulder-2", "rock-slab"];
const SPONGES = ["sponge-basket", "sponge-bath", "sponge-demo"];
const SHELLS = ["conch", "shell-murex", "shell-scallop"];

/** Sea floor life for each environment: which scans, and how many on a 15-key deck. */
type Mix = { ids: readonly string[]; count: number; coral?: boolean };
const FLOOR: Record<LookName, Mix[]> = {
	tropical: [
		{ ids: CORALS, count: 2, coral: true },
		{ ids: SPONGES, count: 1, coral: true },
		{ ids: ROCKS, count: 1, coral: true },
		{ ids: ["clam-giant"], count: 1, coral: true },
	],
	kelp: [
		{ ids: ROCKS, count: 2, coral: true },
		{ ids: ["urchin-purple"], count: 2 },
		{ ids: ["sponge-bath", "sponge-demo"], count: 1, coral: true },
	],
	murky: [
		{ ids: ROCKS, count: 2, coral: true },
		{ ids: ["clam-boring"], count: 1 },
		{ ids: ["sponge-bath"], count: 1, coral: true },
	],
	open: [{ ids: ROCKS, count: 1, coral: true }],
	deep: [
		{ ids: ["rock-slab", "boulder-2"], count: 1, coral: true },
		{ ids: ["coral-lace", "coral-bushy", "coral-finger"], count: 1, coral: true },
		{ ids: ["sponge-basket", "sponge-demo"], count: 1, coral: true },
		{ ids: ["cucumber"], count: 1 },
	],
	custom: [
		{ ids: CORALS, count: 3, coral: true },
		{ ids: ROCKS, count: 1, coral: true },
	],
};

/** A few things further back on the sand, small and hazy, for depth. */
const DISTANT: Record<LookName, readonly string[]> = {
	tropical: ["coral-brain", "coral-birdsnest", "boulder-2", "coral-cauliflower"],
	kelp: ["boulder-1", "boulder-2"],
	murky: ["boulder-1", "rock-slab"],
	open: ["boulder-2"],
	deep: ["rock-slab", "coral-lace"],
	custom: ["coral-brain", "boulder-2"],
};

const AMOUNT = { few: 0.6, some: 1, lots: 1.6 } as const;

/** Young colonies and modest rocks: real scale, but nothing that swamps the window. */
const SHRINK = 0.6;

export function layoutFloor(env: Env, s: OceanSettings, seed: number, pxPerMetre: number): Prop[] {
	const { width: W, height: H } = env;
	const r = mulberry32(seed + 11);
	const scale = W / 360;
	const deep = s.theme === "deep";
	const props: Prop[] = [];

	const size = (id: string, k: number) => {
		const info = spriteInfo(id);
		if (!info) return undefined;
		let w = info.metres * pxPerMetre * SHRINK * k;
		const aspect = info.height / info.width;
		// Keep everything low: no wider than a quarter of the deck or taller than a quarter of it.
		w = Math.min(w, W * 0.24, (H * 0.26) / aspect);
		return { info, w, h: w * aspect };
	};

	// ---- Further back: small, hazy, sitting on the far edge of the sand.
	if (s.coral) {
		const n = Math.round(2 * scale * AMOUNT[s.coralAmount]);
		for (let i = 0; i < n; i++) {
			const id = pick(r, DISTANT[s.theme]);
			const m = size(id, 0.55);
			if (!m) continue;
			const x = W * ((i + 0.2 + r() * 0.6) / n);
			props.push({ id, role: m.info.role, x, base: env.seabedY(x) + 2, w: m.w, h: m.h, flip: r() < 0.5, fogd: 0.32, stage: "back", tint: m.info.tint ? Math.floor(r() * 1000) : undefined, dark: deep ? 0.7 : 0.95 });
		}
	}

	// ---- On the sand in front.
	const front: Prop[] = [];
	const place = (id: string, extra: Partial<Prop> = {}, at?: { x: number; base: number }): Prop | undefined => {
		for (let tries = 0; tries < 8; tries++) {
			const x = at?.x ?? W * (0.05 + 0.9 * r());
			const floor = env.seabedY(x);
			const base = at?.base ?? floor + 4 + r() * Math.max(1, H - floor - 8);
			// Nearer the bottom of the deck is nearer the viewer: a little bigger, no haze.
			const near = Math.max(0, Math.min(1, (base - floor) / Math.max(1, H - floor)));
			const m = size(id, (0.85 + 0.3 * near) * (0.85 + 0.3 * r()));
			if (!m) return undefined;
			const crowded = !at && tries < 7 && front.some((o) => Math.abs(o.x - x) < (o.w + m.w) * 0.45);
			if (crowded) continue;
			const p: Prop = { id, role: m.info.role, x, base, w: m.w, h: m.h, flip: r() < 0.5, fogd: 0.06 * (1 - near), stage: "front", shadow: true, dark: deep ? 0.75 : 1, ...extra };
			front.push(p);
			return p;
		}
		return undefined;
	};
	for (const mix of FLOOR[s.theme]) {
		if (mix.coral && !s.coral) continue;
		const n = Math.round(mix.count * scale * (mix.coral ? AMOUNT[s.coralAmount] : 1));
		for (let i = 0; i < n; i++) {
			const id = pick(r, mix.ids);
			place(id, { tint: spriteInfo(id)?.tint ? Math.floor(r() * 1000) : undefined });
		}
	}
	// A moray eel peering out from behind the biggest rock.
	const den = front.filter((p) => p.role === "rock").sort((a, b) => b.w - a.w)[0];
	if (den && s.coral && s.theme !== "open") {
		const moray = place("moray-head", { shadow: false }, { x: den.x - den.w * 0.42, base: den.base - den.h * 0.3 });
		if (moray) moray.fogd = den.fogd;
	}
	if (s.shells) for (let i = 0; i < Math.round(1 * scale); i++) place(pick(r, SHELLS));
	if (s.starfish) {
		const rocks = front.filter((p) => p.role === "rock");
		for (let i = 0; i < s.starCount; i++) {
			const id = pick(r, ["star-orange", "star-sand", "star-blue", "star-orange"]);
			// The blue sea star scan is grey: give it Linckia's blue.
			const tint = id === "star-blue" ? "#2f62c8" : undefined;
			const rock = rocks[i];
			// Some cling to the top of a rock, the rest lie on the sand.
			if (rock && r() < 0.5) place(id, { tint, shadow: false, z: rock.base + 0.5 }, { x: rock.x + (r() - 0.5) * rock.w * 0.3, base: rock.base - rock.h * 0.7 });
			else place(id, { tint });
		}
	}
	front.sort((a, b) => (a.z ?? a.base) - (b.z ?? b.base));
	props.push(...front);
	return props;
}
