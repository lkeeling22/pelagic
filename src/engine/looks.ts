/**
 * Realistic environments. Colours are sRGB hex as you'd pick them; the renderer converts
 * them to linear light. Water optics follow real seawater: red is absorbed within a few
 * metres, then green, leaving blue at depth (absorb is per world px, ~1 px ≈ 5 cm).
 */

export type Pattern = "plain" | "bands" | "bars" | "stripe" | "tang" | "spots" | "mottled";

/** A fish species: body colouring and shape. */
export type Species = {
	/** Back (dorsal) colour. */
	top: string;
	/** Belly (ventral) colour: fish are countershaded, dark above and pale below. */
	belly: string;
	fin: string;
	tail: string;
	pattern: Pattern;
	/** Colour of bands, bars, stripes or spots. */
	mark: string;
	/** Body height ÷ length: 0.25 a sleek mackerel, 0.65 a deep-bodied tang. */
	aspect: number;
	/** Forked tail (fast swimmers) or rounded. */
	forked: boolean;
	/** How mirror-like the scales are, 0..1. */
	metallic: number;
	/** Glowing photophores, for deep-sea fish. */
	glow?: string;
	/** Relative size. */
	size: number;
};

export type Look = {
	label: string;
	night: boolean;
	skyZenith: string;
	skyHorizon: string;
	sun: string;
	/** Fraction of the sky covered by cloud, 0..1. */
	clouds: number;
	cloudLight: string;
	cloudShade: string;
	/** The open sea surface between the waterline and the horizon. */
	farSea: string;
	/** Fog colour just under the surface. */
	waterTop: string;
	/** Fog colour in the depths. */
	waterDeep: string;
	/** Depth over which the fog darkens, world px. */
	fogDepth: number;
	/** Light absorbed per world px of depth, red/green/blue. */
	absorb: [number, number, number];
	/** Strength of sunlight entering the water. */
	sunlight: number;
	/** Light scattered in from all around, independent of depth. */
	ambient: string;
	/** How much the water veils things at normal distance, 0..1. Murky water is high. */
	turbidity: number;
	beams: number;
	caustics: number;
	exposure: number;
	sandA: string;
	sandB: string;
	rock: string;
	rockDark: string;
	/** Algae growing on top of rocks. */
	algae: string;
	/** Pink coralline crust on rocks. */
	encrust: string;
	coral: readonly string[];
	sponge: readonly string[];
	/** "kelp": tall plants are giant kelp. "seagrass": everything is grass and weed. */
	plantStyle: "kelp" | "seagrass";
	kelpStipe: string;
	kelpBlade: string;
	grass: readonly string[];
	species: readonly Species[];
	/** Scanned fish sprites that live here; the drawn species are the fallback when assets are missing. */
	fish: readonly string[];
	/** Scanned crab sprite. */
	crabScan: string;
	jelly: string;
	gonad: string;
	/** Jellyfish and particles give off their own light (bioluminescence). */
	glow: boolean;
	crab: string;
	starfish: readonly string[];
	snow: string;
	chestWood: string;
	chestIron: string;
};

const clownfish: Species = { top: "#e2581b", belly: "#f07a2c", fin: "#e8661f", tail: "#e8661f", pattern: "bands", mark: "#f6f3ee", aspect: 0.44, forked: false, metallic: 0.15, size: 0.85 };
const blueTang: Species = { top: "#1b45c4", belly: "#3a73df", fin: "#1b3c9c", tail: "#f0c419", pattern: "tang", mark: "#0b1020", aspect: 0.6, forked: false, metallic: 0.2, size: 1.05 };
const yellowTang: Species = { top: "#f0c81a", belly: "#f6d84a", fin: "#e8bc12", tail: "#e8bc12", pattern: "plain", mark: "#f0c81a", aspect: 0.66, forked: false, metallic: 0.15, size: 0.95 };
const sergeant: Species = { top: "#b9b86a", belly: "#e6eaec", fin: "#c9cbb0", tail: "#c9cbb0", pattern: "bars", mark: "#262a30", aspect: 0.5, forked: true, metallic: 0.35, size: 0.9 };
const damsel: Species = { top: "#1f8fb0", belly: "#5cc6d6", fin: "#2a9cbc", tail: "#2a9cbc", pattern: "plain", mark: "#1f8fb0", aspect: 0.48, forked: true, metallic: 0.3, size: 0.7 };
const wrasse: Species = { top: "#2e9e6a", belly: "#e7c64a", fin: "#c25a8a", tail: "#c25a8a", pattern: "stripe", mark: "#c2457c", aspect: 0.3, forked: false, metallic: 0.25, size: 0.95 };

const garibaldi: Species = { top: "#f05a14", belly: "#f47a2a", fin: "#e65210", tail: "#e65210", pattern: "plain", mark: "#f05a14", aspect: 0.55, forked: false, metallic: 0.15, size: 1.1 };
const kelpBass: Species = { top: "#55543a", belly: "#c8c1a0", fin: "#6a6545", tail: "#6a6545", pattern: "spots", mark: "#e8e2c8", aspect: 0.36, forked: false, metallic: 0.25, size: 1.15 };
const rockfish: Species = { top: "#a84d33", belly: "#d99a78", fin: "#b5593a", tail: "#b5593a", pattern: "mottled", mark: "#6b2a1c", aspect: 0.42, forked: false, metallic: 0.15, size: 1 };
const surfperch: Species = { top: "#6f7f88", belly: "#e3e9ec", fin: "#8a979e", tail: "#8a979e", pattern: "stripe", mark: "#9aa8b0", aspect: 0.5, forked: true, metallic: 0.7, size: 0.85 };

const lanternfish: Species = { top: "#151b27", belly: "#2c3546", fin: "#1c2331", tail: "#1c2331", pattern: "plain", mark: "#151b27", aspect: 0.3, forked: true, metallic: 0.5, glow: "#5cc8ff", size: 0.75 };
const hatchetfish: Species = { top: "#3c4654", belly: "#c7d0d8", fin: "#5a6472", tail: "#5a6472", pattern: "plain", mark: "#3c4654", aspect: 0.72, forked: true, metallic: 0.95, glow: "#7fb6ff", size: 0.7 };
const dragonfish: Species = { top: "#0e1116", belly: "#1b1f27", fin: "#14171d", tail: "#14171d", pattern: "plain", mark: "#0e1116", aspect: 0.2, forked: false, metallic: 0.3, glow: "#ff5a8a", size: 1.2 };

const sardine: Species = { top: "#244a69", belly: "#e6edf1", fin: "#9fb0bb", tail: "#9fb0bb", pattern: "spots", mark: "#1a2c3c", aspect: 0.27, forked: true, metallic: 0.95, size: 0.7 };
const mackerel: Species = { top: "#2c6458", belly: "#dfe6e8", fin: "#7d9590", tail: "#7d9590", pattern: "bars", mark: "#16302c", aspect: 0.24, forked: true, metallic: 0.85, size: 1.05 };
const tuna: Species = { top: "#1a2a48", belly: "#cdd4da", fin: "#e2b821", tail: "#30405e", pattern: "plain", mark: "#1a2a48", aspect: 0.32, forked: true, metallic: 0.8, size: 1.35 };

const mullet: Species = { top: "#5f665b", belly: "#c8cabd", fin: "#787d70", tail: "#787d70", pattern: "stripe", mark: "#4c5249", aspect: 0.27, forked: true, metallic: 0.55, size: 1.05 };
const perch: Species = { top: "#6b6c32", belly: "#d2c98e", fin: "#b36a2a", tail: "#7a7838", pattern: "bars", mark: "#33361c", aspect: 0.38, forked: false, metallic: 0.25, size: 0.95 };
const goby: Species = { top: "#8a7b5c", belly: "#c9bb98", fin: "#94866a", tail: "#94866a", pattern: "mottled", mark: "#4f4433", aspect: 0.24, forked: false, metallic: 0.1, size: 0.7 };

const tropical: Look = {
	label: "Tropical reef",
	night: false,
	skyZenith: "#1d5fb8",
	skyHorizon: "#d6e9f5",
	sun: "#fff4dc",
	clouds: 0.45,
	cloudLight: "#ffffff",
	cloudShade: "#a9b6c6",
	farSea: "#1f6fa3",
	waterTop: "#2ab4e4",
	waterDeep: "#06388a",
	fogDepth: 85,
	absorb: [0.0024, 0.0012, 0.0008],
	sunlight: 1.2,
	ambient: "#14404f",
	turbidity: 0.14,
	beams: 0.9,
	caustics: 0.9,
	exposure: 1.25,
	sandA: "#f7dc9c",
	sandB: "#e0bd80",
	rock: "#7d766a",
	rockDark: "#3e3a33",
	algae: "#6f7a3a",
	encrust: "#b5707a",
	coral: ["#c9a46a", "#a95f7a", "#d4925a", "#8f6aa8", "#c46a52", "#b8b070"],
	sponge: ["#c86a2a", "#8a4a8f", "#d8a030"],
	plantStyle: "seagrass",
	kelpStipe: "#5b6a2a",
	kelpBlade: "#6c8a2e",
	grass: ["#4f7d33", "#5f8f3a", "#6d8a2c"],
	species: [clownfish, blueTang, yellowTang, sergeant, damsel, wrasse],
	crabScan: "crab-manna",
	fish: ["fish-angel", "fish-parrot", "fish-sweetlips", "fish-wrasse", "fish-goatfish"],
	jelly: "#dfe9f2",
	gonad: "#c88ab0",
	glow: false,
	crab: "#c2492b",
	starfish: ["#d4562a", "#c23a3a", "#d98a2c"],
	snow: "#e8f4f6",
	chestWood: "#5a4632",
	chestIron: "#5d5249",
};

export const LOOKS = {
	tropical,
	kelp: {
		...tropical,
		label: "Kelp forest",
		skyZenith: "#5b8fbf",
		skyHorizon: "#dfe8ee",
		clouds: 0.6,
		cloudShade: "#9aa5b0",
		farSea: "#2d5f73",
		waterTop: "#4f9a8a",
		waterDeep: "#0a2a2e",
		fogDepth: 95,
		absorb: [0.034, 0.011, 0.012],
		ambient: "#0f3330",
		turbidity: 0.32,
		beams: 0.75,
		caustics: 0.6,
		sandA: "#b8a684",
		sandB: "#9a8a6a",
		rock: "#6a6660",
		rockDark: "#2f2c29",
		algae: "#5a5a2a",
		encrust: "#a8606a",
		coral: ["#c27a6a", "#d0a070", "#9a6a8a"],
		sponge: ["#d0803a", "#b0505a", "#c9a24a"],
		plantStyle: "kelp",
		kelpStipe: "#6a5a22",
		kelpBlade: "#8a7424",
		grass: ["#5a6a28", "#6a7230", "#4f5f22"],
		species: [garibaldi, kelpBass, rockfish, surfperch],
		crabScan: "crab-paddle",
		fish: ["fish-blackfish", "fish-knifejaw", "fish-seaperch", "fish-surfperch"],
		jelly: "#d8c8b0",
		gonad: "#a8705a",
		crab: "#a8452a",
		starfish: ["#b0402a", "#7a3a6a", "#c86a2a"],
		snow: "#dfe8d8",
	},
	deep: {
		...tropical,
		label: "Deep sea",
		night: true,
		skyZenith: "#03060f",
		skyHorizon: "#111a2c",
		sun: "#e8ecf4",
		clouds: 0.25,
		cloudLight: "#2a3346",
		cloudShade: "#0c1018",
		farSea: "#070d18",
		waterTop: "#123456",
		waterDeep: "#020c1c",
		fogDepth: 75,
		absorb: [0.03, 0.011, 0.006],
		sunlight: 0.4,
		ambient: "#0a1a30",
		turbidity: 0.22,
		beams: 0.35,
		caustics: 0.25,
		exposure: 2.3,
		sandA: "#4a4d55",
		sandB: "#34363d",
		rock: "#3a3a3e",
		rockDark: "#15161a",
		algae: "#2a2e2a",
		encrust: "#5a3a44",
		coral: ["#b8b0a0", "#9a5a50", "#d0c8b8"],
		sponge: ["#c8c0b0", "#8a7a6a", "#a05a4a"],
		plantStyle: "seagrass",
		kelpStipe: "#2a2a1a",
		kelpBlade: "#3a3a22",
		grass: ["#2e3626", "#363a2a", "#28301f"],
		species: [lanternfish, hatchetfish, dragonfish, lanternfish],
		crabScan: "crab-paddle",
		fish: ["fish-pinecone", "fish-cardinal", "fish-threadfin"],
		jelly: "#9fd8ff",
		gonad: "#7a6cff",
		glow: true,
		crab: "#b04a3a",
		starfish: ["#a04a3a", "#c06a5a", "#806a8a"],
		snow: "#9fdcff",
		chestWood: "#2e2620",
		chestIron: "#2a2826",
	},
	open: {
		...tropical,
		label: "Open ocean",
		skyZenith: "#1f6ccc",
		skyHorizon: "#d8ecfa",
		clouds: 0.25,
		farSea: "#13508a",
		waterTop: "#1f86c9",
		waterDeep: "#021c45",
		fogDepth: 150,
		absorb: [0.032, 0.0065, 0.0032],
		ambient: "#0a2a55",
		turbidity: 0.15,
		beams: 0.9,
		caustics: 0.7,
		sandA: "#d6cfbd",
		sandB: "#b9b09a",
		coral: ["#a8a090", "#9a7a6a"],
		species: [sardine, mackerel, tuna, sardine],
		crabScan: "crab-paddle",
		fish: ["fish-skipjack", "fish-mackerel", "fish-jack", "fish-scad"],
		jelly: "#e8eef6",
		gonad: "#b07ac0",
	},
	murky: {
		...tropical,
		label: "Murky coast",
		skyZenith: "#7a8a96",
		skyHorizon: "#d0d4d2",
		clouds: 0.85,
		cloudLight: "#e4e6e6",
		cloudShade: "#8a9094",
		farSea: "#4a5a52",
		waterTop: "#6f8a62",
		waterDeep: "#1a2418",
		fogDepth: 70,
		absorb: [0.04, 0.02, 0.032],
		sunlight: 0.9,
		ambient: "#1f2a1c",
		turbidity: 0.55,
		beams: 0.35,
		caustics: 0.3,
		sandA: "#8f846a",
		sandB: "#6f6650",
		rock: "#5f5c52",
		rockDark: "#2a2822",
		algae: "#4f5a2a",
		coral: ["#8a7a5a", "#7a6a5a"],
		sponge: ["#b07a3a", "#8a6a4a"],
		grass: ["#4a5a2a", "#56622e", "#3f4a22"],
		species: [mullet, perch, goby, perch],
		crabScan: "crab-paddle",
		fish: ["fish-mullet", "fish-seabream", "fish-grunt", "fish-blackfish"],
		jelly: "#d8d8c8",
		gonad: "#9a8a6a",
		crab: "#7a5a3a",
		starfish: ["#a0603a", "#8a4a3a"],
		snow: "#c8ccb0",
	},
} as const satisfies Record<string, Look>;

export type LookName = keyof typeof LOOKS | "custom";
export const LOOK_NAMES = [...(Object.keys(LOOKS) as (keyof typeof LOOKS)[]), "custom"] as const;

/** Tropical reef recoloured from picked water, sand and plant colours. */
export function lookFor(name: LookName, custom: { water: string; sand: string; plant: string }): Look {
	if (name !== "custom") return LOOKS[name];
	return {
		...tropical,
		label: "Custom",
		waterTop: custom.water,
		waterDeep: darken(custom.water, 0.88),
		farSea: darken(custom.water, 0.4),
		sandA: custom.sand,
		sandB: darken(custom.sand, 0.18),
		grass: [custom.plant, darken(custom.plant, 0.15), darken(custom.plant, -0.1)],
		kelpBlade: custom.plant,
	};
}

/** Darkens (amount > 0) or lightens (amount < 0) a #rrggbb colour. */
export function darken(hex: string, amount: number): string {
	const n = parseInt(hex.slice(1), 16);
	const ch = (c: number) => {
		const v = amount >= 0 ? c * (1 - amount) : c + (255 - c) * -amount;
		return Math.round(Math.max(0, Math.min(255, v)))
			.toString(16)
			.padStart(2, "0");
	};
	return `#${ch((n >> 16) & 255)}${ch((n >> 8) & 255)}${ch(n & 255)}`;
}
