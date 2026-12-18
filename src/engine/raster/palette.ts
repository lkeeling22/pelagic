import { daylight } from "../daylight.ts";
import type { Look, Pattern } from "../looks.ts";
import { lin } from "./color.ts";
import type { RGB } from "./color.ts";

export type LinSpecies = {
	top: RGB;
	belly: RGB;
	fin: RGB;
	tail: RGB;
	mark: RGB;
	pattern: Pattern;
	aspect: number;
	forked: boolean;
	metallic: number;
	glow: RGB | undefined;
	size: number;
};

/** A Look with every colour converted to linear light, ready for shading. */
export type LinLook = {
	source: Look;
	/** True once it is dark enough for the moon and stars. */
	night: boolean;
	/** 0 full day .. 1 deep night. */
	nightness: number;
	/** 0 .. 1: how golden the low sun's light is. */
	golden: number;
	/** Sun (or, at night, moon) across the sky, 0 left .. 1 right, and its height, -1..1. */
	sunAcross: number;
	sunUp: number;
	skyZenith: RGB;
	skyHorizon: RGB;
	sun: RGB;
	clouds: number;
	cloudLight: RGB;
	cloudShade: RGB;
	farSea: RGB;
	waterTop: RGB;
	waterDeep: RGB;
	fogDepth: number;
	absorb: [number, number, number];
	sunlight: number;
	ambient: RGB;
	turbidity: number;
	beams: number;
	caustics: number;
	exposure: number;
	sandA: RGB;
	sandB: RGB;
	rock: RGB;
	rockDark: RGB;
	algae: RGB;
	encrust: RGB;
	coral: RGB[];
	sponge: RGB[];
	plantStyle: "kelp" | "seagrass";
	kelpStipe: RGB;
	kelpBlade: RGB;
	grass: RGB[];
	species: LinSpecies[];
	jelly: RGB;
	gonad: RGB;
	glow: boolean;
	crab: RGB;
	starfish: RGB[];
	snow: RGB;
	chestWood: RGB;
	chestIron: RGB;
};

const cache = new WeakMap<Look, LinLook>();

export function linLook(look: Look): LinLook {
	let out = cache.get(look);
	if (out) return out;
	out = {
		source: look,
		night: look.night,
		nightness: look.night ? 1 : 0,
		golden: 0,
		sunAcross: 0.8,
		sunUp: 0.35,
		skyZenith: lin(look.skyZenith),
		skyHorizon: lin(look.skyHorizon),
		sun: lin(look.sun),
		clouds: look.clouds,
		cloudLight: lin(look.cloudLight),
		cloudShade: lin(look.cloudShade),
		farSea: lin(look.farSea),
		waterTop: lin(look.waterTop),
		waterDeep: lin(look.waterDeep),
		fogDepth: look.fogDepth,
		absorb: look.absorb,
		sunlight: look.sunlight,
		ambient: lin(look.ambient),
		turbidity: look.turbidity,
		beams: look.beams,
		caustics: look.caustics,
		exposure: look.exposure,
		sandA: lin(look.sandA),
		sandB: lin(look.sandB),
		rock: lin(look.rock),
		rockDark: lin(look.rockDark),
		algae: lin(look.algae),
		encrust: lin(look.encrust),
		coral: look.coral.map(lin),
		sponge: look.sponge.map(lin),
		plantStyle: look.plantStyle,
		kelpStipe: lin(look.kelpStipe),
		kelpBlade: lin(look.kelpBlade),
		grass: look.grass.map(lin),
		species: look.species.map((s) => ({
			top: lin(s.top),
			belly: lin(s.belly),
			fin: lin(s.fin),
			tail: lin(s.tail),
			mark: lin(s.mark),
			pattern: s.pattern,
			aspect: s.aspect,
			forked: s.forked,
			metallic: s.metallic,
			glow: s.glow ? lin(s.glow) : undefined,
			size: s.size,
		})),
		jelly: lin(look.jelly),
		gonad: lin(look.gonad),
		glow: look.glow,
		crab: lin(look.crab),
		starfish: look.starfish.map(lin),
		snow: lin(look.snow),
		chestWood: lin(look.chestWood),
		chestIron: lin(look.chestIron),
	};
	cache.set(look, out);
	return out;
}

/** Sky and light colours at dawn or dusk, and at night, blended over each look's own daytime colours. */
const DAWN = { zenith: lin("#4a6cb0"), horizon: lin("#ffb08a"), sun: lin("#ffc890"), cloudLight: lin("#ffd8c4"), cloudShade: lin("#9a7890"), farSea: lin("#3b5f8f") };
const DUSK = { zenith: lin("#34407e"), horizon: lin("#ff8048"), sun: lin("#ffaa66"), cloudLight: lin("#ffc092"), cloudShade: lin("#7a5070"), farSea: lin("#3a4a78") };
const NIGHT = {
	zenith: lin("#03081a"),
	horizon: lin("#14233f"),
	moon: lin("#c4d2ff"),
	cloudLight: lin("#56627a"),
	cloudShade: lin("#1c2232"),
	farSea: lin("#0a1a33"),
	waterTop: lin("#0f3a58"),
	waterDeep: lin("#010612"),
	ambient: lin("#04121e"),
};

const lit = new WeakMap<Look, { key: number; out: LinLook }>();

/**
 * The look at a moment of the day (phase: fraction of a day from midnight). Night-only
 * looks stay dark. Cached per look while the moment hasn't moved a visible amount.
 */
export function daylitLook(look: Look, phase: number): LinLook {
	const base = linLook(look);
	const key = Math.round(phase * 2880);
	const hit = lit.get(look);
	if (hit && hit.key === key) return hit.out;
	const d = daylight(key / 2880);
	const n = look.night ? 1 : d.night;
	const g = look.night ? 0 : d.golden;
	const gold = d.morning ? DAWN : DUSK;
	const blend = (day: RGB, golden: RGB | undefined, night: RGB): RGB => {
		const c = golden ? mixRGB(day, golden, g) : day;
		return mixRGB(c, night, n);
	};
	// Low sun is dimmer; under the moon the sea is lit faintly and coolly.
	const sunPower = Math.max(0.15, Math.min(1, 0.35 + d.sun * 1.4));
	const moonUp = d.moon > -0.05;
	const out: LinLook = {
		...base,
		night: n > 0.55,
		nightness: n,
		golden: g,
		sunAcross: n > 0.55 ? d.moonAcross : d.sunAcross,
		sunUp: n > 0.55 ? d.moon : d.sun,
		skyZenith: blend(base.skyZenith, gold.zenith, NIGHT.zenith),
		skyHorizon: blend(base.skyHorizon, gold.horizon, NIGHT.horizon),
		sun: look.night ? base.sun : blend(base.sun, gold.sun, NIGHT.moon),
		sunlight: look.night ? base.sunlight : (base.sunlight * sunPower) * (1 - n) + (moonUp ? 0.32 : 0.12) * n,
		cloudLight: blend(base.cloudLight, gold.cloudLight, NIGHT.cloudLight),
		cloudShade: blend(base.cloudShade, gold.cloudShade, NIGHT.cloudShade),
		farSea: blend(base.farSea, gold.farSea, NIGHT.farSea),
		waterTop: look.night ? base.waterTop : mixRGB(scaleRGB(base.waterTop, 1 - 0.2 * g), NIGHT.waterTop, n),
		waterDeep: look.night ? base.waterDeep : mixRGB(base.waterDeep, NIGHT.waterDeep, n),
		ambient: look.night ? base.ambient : mixRGB(base.ambient, NIGHT.ambient, n),
		beams: base.beams * (1 - 0.7 * n),
		caustics: base.caustics * (1 - 0.6 * n),
		// Jellyfish and plankton glow once it is dark.
		glow: base.glow || n > 0.55,
	};
	lit.set(look, { key, out });
	return out;
}

function mixRGB(a: RGB, b: RGB, t: number): RGB {
	return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function scaleRGB(a: RGB, k: number): RGB {
	return [a[0] * k, a[1] * k, a[2] * k];
}
