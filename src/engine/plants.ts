import type { Env } from "./env.ts";
import { clamp } from "./water.ts";

/**
 * kelp: a tall stem with blades (giant kelp in the kelp look). weed and grass: a clump or a
 * whole bed of seagrass blades. fan: a sea fan, a stiff flat lattice. whip: soft coral, a
 * cluster of bendy sea whips.
 */
export type PlantKind = "kelp" | "weed" | "grass" | "fan" | "whip";

/**
 * A plant is a rope of points rooted in the sand (Verlet integration with fixed segment
 * lengths). Underwater it floats upward and is carried by the current and the waves;
 * above the water it has nothing holding it up, so it flops over onto the sand.
 */
export type Plant = {
	kind: PlantKind;
	/** Index into the theme's plant colours. */
	color: number;
	/** Stroke width at the root, px. */
	width: number;
	segLen: number;
	x: Float64Array;
	y: Float64Array;
	px: Float64Array;
	py: Float64Array;
	/** Offset so neighbouring plants don't sway in step. */
	phase: number;
	/** How far in front of the seabed's far edge the root is, px: plants grow all over the sand. */
	ground: number;
	/** 0 = limp, 1 = springs back upright quickly (sea fans and soft coral). */
	stiff: number;
	/** Width of a seagrass bed, or of a sea fan, px. */
	span: number;
};

/** Upward pull on underwater plant segments, px/s². */
const BUOYANCY = 150;
const GRAVITY = 520;
/** How strongly moving water drags the plant along, 1/s: the push is this times the speed difference. */
const WATER_DRAG = 4;
/** Speed of the slow background current at sway 1, px/s. */
const CURRENT = 22;
const CONSTRAINT_PASSES = 6;

export function makePlant(
	kind: PlantKind,
	rootX: number,
	rootY: number,
	height: number,
	segments: number,
	color: number,
	width: number,
	phase: number,
	extra: { ground?: number; stiff?: number; span?: number } = {},
): Plant {
	const n = segments + 1;
	const p: Plant = {
		kind,
		color,
		width,
		segLen: height / segments,
		x: new Float64Array(n),
		y: new Float64Array(n),
		px: new Float64Array(n),
		py: new Float64Array(n),
		phase,
		ground: extra.ground ?? 2,
		stiff: extra.stiff ?? 0,
		span: extra.span ?? 0,
	};
	for (let i = 0; i < n; i++) {
		p.x[i] = p.px[i] = rootX;
		p.y[i] = p.py[i] = rootY - i * p.segLen;
	}
	return p;
}

/** The slow, gentle current that keeps plants moving even when the water is calm. */
export function currentAt(x: number, y: number, time: number, phase = 0): number {
	return CURRENT * (Math.sin(time * 0.55 + x * 0.013 + phase) * 0.7 + Math.sin(time * 1.3 + y * 0.04 + phase * 2) * 0.3);
}

export function stepPlant(p: Plant, env: Env, sway: number, dt: number): void {
	const n = p.x.length;
	const { water } = env;
	for (let i = 1; i < n; i++) {
		const vx = (p.x[i] - p.px[i]) * 0.97;
		const vy = (p.y[i] - p.py[i]) * 0.97;
		let ax = 0;
		let ay: number;
		if (water.isUnderwater(p.x[i], p.y[i])) {
			// Tips float harder than the base, which keeps the stem upright but bendy.
			const flow = water.flowAt(p.x[i], p.y[i]) + currentAt(p.x[i], p.y[i], env.time, p.phase) * sway;
			ax = WATER_DRAG * (flow - vx / dt);
			ay = -BUOYANCY * (0.5 + i / n) + WATER_DRAG * (water.liftAt(p.x[i], p.y[i]) - vy / dt);
		} else {
			ay = GRAVITY;
		}
		p.px[i] = p.x[i];
		p.py[i] = p.y[i];
		p.x[i] += vx + ax * dt * dt;
		p.y[i] += vy + ay * dt * dt;
	}

	// Stiff plants are pulled back toward standing straight up from the root.
	if (p.stiff > 0) {
		const pull = Math.min(1, p.stiff * 6 * dt);
		for (let i = 1; i < n; i++) {
			p.x[i] += (p.x[0] - p.x[i]) * pull;
			p.y[i] += (p.y[0] - i * p.segLen - p.y[i]) * pull;
		}
	}

	for (let pass = 0; pass < CONSTRAINT_PASSES; pass++) {
		for (let i = 1; i < n; i++) {
			const dx = p.x[i] - p.x[i - 1];
			const dy = p.y[i] - p.y[i - 1];
			const d = Math.hypot(dx, dy) || 1e-6;
			const diff = (d - p.segLen) / d;
			if (i === 1) {
				// The root is fixed, so its neighbour takes the whole correction.
				p.x[i] -= dx * diff;
				p.y[i] -= dy * diff;
			} else {
				p.x[i] -= dx * diff * 0.5;
				p.y[i] -= dy * diff * 0.5;
				p.x[i - 1] += dx * diff * 0.5;
				p.y[i - 1] += dy * diff * 0.5;
			}
		}
		for (let i = 1; i < n; i++) {
			p.x[i] = clamp(p.x[i], 1, env.width - 1);
			p.y[i] = Math.min(p.y[i], env.seabedY(p.x[i]) + p.ground - 2.5);
		}
	}
}
