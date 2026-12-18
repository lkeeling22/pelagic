import { TIMES_OF_DAY } from "./engine/daylight.ts";
import type { TimeOfDay } from "./engine/daylight.ts";
import { LOOK_NAMES } from "./engine/looks.ts";
import type { LookName } from "./engine/looks.ts";

export type Size = "small" | "medium" | "large";
export type Amount = "few" | "some" | "lots";
/** What shows above the water: open sky, a far-off coast, or hardly any (the water stays high). */
export type Above = "sky" | "coast" | "underwater";
export const ABOVES: readonly Above[] = ["sky", "coast", "underwater"];
/** How far the window is from the reef: about 1.5, 2 or 3 m of sea across a 15-key deck. */
export type ViewDistance = "near" | "medium" | "far";
export const VIEW_DISTANCES: readonly ViewDistance[] = ["near", "medium", "far"];
/** World px per metre for each view distance (a 15-key deck is 360 world px across). */
export const PX_PER_METRE: Record<ViewDistance, number> = { near: 240, medium: 180, far: 120 };

/**
 * Plugin-wide settings, shared by every tile and edited in the tile's settings panel. Each
 * feature can be switched off and tuned on its own; the defaults give a lively tank with no
 * setup.
 */
export type OceanSettings = {
	// Water
	/** Percent of the deck height that is water, on a 15-key deck. */
	waterLevel: number;
	/** The same on an XL (4 rows of keys), which can go lower. */
	waterLevelXL: number;
	/** Multiplies every splash, wave and slosh. */
	waveStrength: number;
	/** 0 = waves ring on for a long time, 1 = they settle quickly. */
	waveCalm: number;
	droplets: boolean;
	// Tide
	tide: boolean;
	/** Percent of the deck height the tide rises and falls either side of the water level. */
	tideHeight: number;
	/** Seconds for one full tide. */
	tidePeriod: number;
	// Audio
	audio: boolean;
	sensitivity: number;
	audioSplash: number;
	chop: boolean;
	// Key press
	pressSplash: number;
	// Plants
	plants: boolean;
	plantCount: number;
	plantHeight: Size;
	plantSway: number;
	// Coral and rocks
	coral: boolean;
	coralAmount: Amount;
	// Scenery
	above: Above;
	viewDistance: ViewDistance;
	/** Conch and other shells on the sand. */
	shells: boolean;
	// Fish
	fish: boolean;
	fishCount: number;
	/** Size of all the sea life, 0.5–2× (each keeps its real-life size relative to the others). */
	fishScale: number;
	/** The pixel-art look: key pixels per pixel of the scene (1 = smooth, not pixelated). */
	scenePixel: number;
	fishSpeed: number;
	// Bubbles
	bubbles: boolean;
	bubbleRate: number;
	chest: boolean;
	// Particles
	/** Marine snow: specks of drifting matter that catch the light. */
	particles: boolean;
	particleAmount: number;
	// Other creatures
	crab: boolean;
	/** A little fishing boat floats on the waves, its line cast. */
	boat: boolean;
	/** Jellyfish that live in the tank all the time (Peach also drops by as a visitor). */
	residentJelly: boolean;
	jellyCount: number;
	starfish: boolean;
	starCount: number;
	/** Now and then a guest swims in from off the deck: */
	visitors: boolean;
	/** a jellyfish drifting through, */
	visitJelly: boolean;
	/** a sea turtle, */
	visitTurtle: boolean;
	/** the octopus, which settles on its rock for a while (rarer), */
	visitOctopus: boolean;
	/** or, rarest of all, a mermaid. */
	visitMermaid: boolean;
	/** Big fish swim through now and then: reef shark, eagle ray, swordfish, moray, anglerfish at night, and a blobfish on the sand. */
	visitBig: boolean;
	/** Average minutes between visits. */
	visitorEvery: number;
	// Look
	theme: LookName;
	/** Follow the PC clock, run through a day every few minutes, or hold one moment. */
	timeOfDay: TimeOfDay;
	/** Minutes for a whole day in the cycle mode. */
	cycleMinutes: number;
	customWater: string;
	customSand: string;
	customPlant: string;
	lightRays: boolean;
	/** Rippling caustic light on the sand and rocks. */
	caustics: boolean;
	/** Sun and clouds, or moon and stars, in the sky above the water. */
	sky: boolean;
	fps: number;
};

export const DEFAULT_SETTINGS: Readonly<OceanSettings> = {
	waterLevel: 75,
	waterLevelXL: 55,
	waveStrength: 1,
	waveCalm: 0.5,
	droplets: true,
	tide: false,
	tideHeight: 15,
	tidePeriod: 60,
	// Off: the plugin doesn't listen to the PC's sound at all.
	audio: false,
	sensitivity: 1.3,
	audioSplash: 1,
	chop: true,
	pressSplash: 1,
	plants: true,
	plantCount: 4,
	plantHeight: "medium",
	plantSway: 1,
	coral: true,
	coralAmount: "some",
	above: "sky",
	viewDistance: "medium",
	shells: true,
	fish: true,
	fishCount: 6,
	fishScale: 1,
	scenePixel: 2,
	fishSpeed: 1,
	bubbles: true,
	bubbleRate: 1,
	chest: false,
	particles: true,
	particleAmount: 1,
	crab: true,
	boat: true,
	residentJelly: false,
	jellyCount: 1,
	starfish: true,
	starCount: 2,
	visitors: true,
	visitJelly: true,
	visitTurtle: true,
	visitOctopus: true,
	visitMermaid: true,
	visitBig: true,
	visitorEvery: 1.5,
	theme: "tropical",
	timeOfDay: "clock",
	cycleMinutes: 10,
	customWater: "#2ec4e6",
	customSand: "#f3d38b",
	customPlant: "#2fbf71",
	lightRays: true,
	caustics: true,
	sky: true,
	// Elgato's guidelines: update keys at most 10 times a second. Users can raise it to 30.
	fps: 10,
};

/**
 * Settings the panel doesn't offer: they always take their default, whatever an older
 * version may have saved, so nothing is left stuck on a value the user can no longer change.
 */
export const FIXED_SETTINGS: readonly (keyof OceanSettings)[] = [
	"waveStrength",
	"waveCalm",
	"droplets",
	"scenePixel",
	"lightRays",
	"caustics",
	"sky",
	"viewDistance",
	"above",
	"shells",
	"audio",
	"sensitivity",
	"audioSplash",
	"chop",
	"coral",
	"coralAmount",
	"chest",
	"fishScale",
	"fishSpeed",
	"bubbles",
	"bubbleRate",
	"particles",
	"particleAmount",
];

/** Allowed range of every numeric setting. The settings panel uses the same ranges. */
export const LIMITS = {
	waterLevel: { min: 50, max: 100 },
	waterLevelXL: { min: 30, max: 100 },
	waveStrength: { min: 0.2, max: 2 },
	waveCalm: { min: 0, max: 1 },
	tideHeight: { min: 5, max: 40 },
	tidePeriod: { min: 10, max: 300 },
	sensitivity: { min: 0.5, max: 3 },
	audioSplash: { min: 0, max: 2 },
	pressSplash: { min: 0, max: 2 },
	plantCount: { min: 0, max: 20 },
	plantSway: { min: 0, max: 2 },
	fishCount: { min: 0, max: 15 },
	fishScale: { min: 0.5, max: 2 },
	scenePixel: { min: 1, max: 4 },
	fishSpeed: { min: 0.3, max: 2 },
	bubbleRate: { min: 0, max: 3 },
	particleAmount: { min: 0, max: 3 },
	jellyCount: { min: 0, max: 4 },
	starCount: { min: 0, max: 5 },
	visitorEvery: { min: 0.5, max: 10 },
	cycleMinutes: { min: 2, max: 60 },
	fps: { min: 10, max: 30 },
} as const satisfies Partial<Record<keyof OceanSettings, { min: number; max: number }>>;

/** Settings that are whole numbers. */
const INTEGERS = new Set<keyof typeof LIMITS>(["waterLevel", "waterLevelXL", "tideHeight", "tidePeriod", "plantCount", "fishCount", "scenePixel", "jellyCount", "starCount", "cycleMinutes", "fps"]);

const SIZES: readonly Size[] = ["small", "medium", "large"];
const AMOUNTS: readonly Amount[] = ["few", "some", "lots"];

function color(value: unknown, fallback: string): string {
	return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : fallback;
}

function number(value: unknown, fallback: number, min: number, max: number): number {
	const n = typeof value === "string" ? parseFloat(value) : typeof value === "number" ? value : NaN;
	return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

function bool(value: unknown, fallback: boolean): boolean {
	if (typeof value === "boolean") return value;
	if (value === "true") return true;
	if (value === "false") return false;
	return fallback;
}

function oneOf<T extends string>(value: unknown, options: readonly T[], fallback: T): T {
	return options.includes(value as T) ? (value as T) : fallback;
}

/** Reads stored global settings, filling gaps with defaults and clamping to valid ranges. */
/**
 * The version of the saved settings. When a new version changes defaults the user should
 * see, upgradeSettings() clears those saved values once, so decks pick up the new defaults;
 * anything set after that is kept.
 */
/** The water level for a deck with this many rows of keys: an XL has its own. */
export function waterLevelFor(settings: OceanSettings, rows: number): number {
	return rows >= 4 ? settings.waterLevelXL : settings.waterLevel;
}

export const SETTINGS_VERSION = 4;
const RESET_IN_VERSION: Record<number, readonly string[]> = {
	// Iteration 05: fuller tank, smaller fish, more of them.
	2: ["waterLevel", "fishScale", "fishCount"],
	// Iteration 06: a lighter default frame rate.
	3: ["fps"],
	// Release: 10 fps, three-quarters full.
	4: ["fps", "waterLevel"],
};

/** Saved settings brought up to the current version, or undefined if they already are. */
export function upgradeSettings(raw: unknown): Record<string, unknown> | undefined {
	const s = raw && typeof raw === "object" ? { ...(raw as Record<string, unknown>) } : {};
	const from = typeof s.settingsVersion === "number" ? s.settingsVersion : 1;
	if (from >= SETTINGS_VERSION) return undefined;
	for (let v = from + 1; v <= SETTINGS_VERSION; v++) for (const key of RESET_IN_VERSION[v] ?? []) delete s[key];
	s.settingsVersion = SETTINGS_VERSION;
	return s;
}

export function parseSettings(raw: unknown): OceanSettings {
	const s = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
	const out = { ...DEFAULT_SETTINGS } as Record<string, unknown>;
	for (const [key, fallback] of Object.entries(DEFAULT_SETTINGS)) {
		const value = s[key];
		if (key in LIMITS) {
			const { min, max } = LIMITS[key as keyof typeof LIMITS];
			const n = number(value, fallback as number, min, max);
			out[key] = INTEGERS.has(key as keyof typeof LIMITS) ? Math.round(n) : n;
		} else if (typeof fallback === "boolean") {
			out[key] = bool(value, fallback);
		} else if (key.startsWith("custom")) {
			out[key] = color(value, fallback as string);
		}
	}
	out.plantHeight = oneOf(s.plantHeight, SIZES, DEFAULT_SETTINGS.plantHeight);
	out.coralAmount = oneOf(s.coralAmount, AMOUNTS, DEFAULT_SETTINGS.coralAmount);
	out.above = oneOf(s.above, ABOVES, DEFAULT_SETTINGS.above);
	out.viewDistance = oneOf(s.viewDistance, VIEW_DISTANCES, DEFAULT_SETTINGS.viewDistance);
	out.theme = oneOf(s.theme, LOOK_NAMES, DEFAULT_SETTINGS.theme);
	out.timeOfDay = oneOf(s.timeOfDay, TIMES_OF_DAY, DEFAULT_SETTINGS.timeOfDay);
	for (const key of FIXED_SETTINGS) out[key] = DEFAULT_SETTINGS[key];
	return out as OceanSettings;
}
