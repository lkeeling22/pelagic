import type { Role } from "./catalog.ts";

/** How one scan (or generated model, or photo texture) is turned into a sprite. */
export type Bake = {
	/** Output name; also the catalog id unless source says otherwise. */
	id: string;
	/** Catalog id to render, when one scan gives several sprites (different crops or angles). */
	source?: string;
	kind?: "model" | "palm" | "texture";
	role?: Role | "palm" | "texture";
	/** Rotation applied before the side view, degrees [x, y, z] (y first, then x, then z). */
	rotation?: [number, number, number];
	/** Output width in pixels. */
	width: number;
	/** How wide the sprite is in the scene, in metres. The deck shows 4.5 m across a 15-key deck. */
	metres?: number;
	/** True for bleached museum specimens that the renderer tints to living colours. */
	tint?: boolean;
	/** Only show / never show meshes or materials with these names. */
	keep?: string[];
	hide?: string[];
	/** Part of the model to frame, [x0, x1, y0, y1] as fractions (y measured from the bottom). */
	crop?: [number, number, number, number];
	/** Cut away the bottom part (museum display stands), as a fraction of the height. */
	clipBottom?: number;
	/** Trim the empty margin off the sprite, so it is framed by what is visible. */
	trim?: boolean;
	/** Palm parameters. */
	seed?: number;
	height?: number;
	lean?: number;
	bark?: string;
};

/** The colour calibration card ffish.asia includes in every scan. */
const CARD = ["Material.001"];
/** Sprites are baked at about this many pixels per scene metre: sharp at the closer views too. */
const PX_PER_METRE = 170;

const px = (metres: number) => Math.max(64, Math.min(1024, Math.round(metres * PX_PER_METRE)));
const sprite = (b: Omit<Bake, "width"> & { metres: number }): Bake => ({ kind: "model", ...b, width: px(b.metres) });

/** A fish scan in side view, its colour card hidden. */
const fish = (id: string): Bake => ({ id, kind: "model", role: "fish", width: 256, hide: CARD, trim: true });

export const BAKES: Bake[] = [
	// Reef rocks and boulders.
	sprite({ id: "rock-slab", source: "rock-a", role: "rock", metres: 2.2 }),
	sprite({ id: "boulder-1", source: "rock-d", role: "rock", metres: 1.0 }),
	sprite({ id: "boulder-2", source: "rock-d", role: "rock", metres: 1.1, rotation: [0, -90, 0] }),

	// Coral (bleached museum specimens, tinted at runtime), sized as living colonies.
	sprite({ id: "coral-brain", role: "coral", metres: 0.6, tint: true, clipBottom: 0.18 }),
	sprite({ id: "coral-honeycomb", role: "coral", metres: 0.5, tint: true }),
	sprite({ id: "coral-cauliflower", role: "coral", metres: 0.62, tint: true }),
	sprite({ id: "coral-birdsnest", role: "coral", metres: 0.7, tint: true, clipBottom: 0.2 }),
	sprite({ id: "coral-staghorn", role: "coral", metres: 0.55, tint: true }),
	sprite({ id: "coral-bushy", role: "coral", metres: 0.5, tint: true }),
	sprite({ id: "coral-cabbage", role: "coral", metres: 0.6, tint: true, clipBottom: 0.14 }),
	sprite({ id: "coral-finger", role: "coral", metres: 0.32, tint: true, clipBottom: 0.36 }),
	sprite({ id: "coral-lettuce", role: "coral", metres: 0.6, tint: true }),
	sprite({ id: "coral-lace", role: "coral", metres: 0.45 }),

	// Sponges (bleached specimens, tinted at runtime).
	sprite({ id: "sponge-basket", role: "sponge", metres: 0.32, tint: true }),
	sprite({ id: "sponge-bath", role: "sponge", metres: 0.26, tint: true }),
	sprite({ id: "sponge-demo", role: "sponge", metres: 0.28, tint: true }),

	// Other reef life.
	sprite({ id: "clam-giant", role: "clam", metres: 0.5 }),
	sprite({ id: "clam-boring", role: "clam", metres: 0.24, hide: CARD }),
	sprite({ id: "star-orange", source: "star-bat", role: "starfish", metres: 0.24, hide: CARD, rotation: [-70, 0, 0] }),
	sprite({ id: "star-sand", role: "starfish", metres: 0.26, hide: CARD, rotation: [-70, 0, 0] }),
	sprite({ id: "star-blue", role: "starfish", metres: 0.28, tint: true, rotation: [-70, 0, 0] }),
	sprite({ id: "urchin-purple", role: "urchin", metres: 0.18, hide: CARD }),
	sprite({ id: "urchin-slate", role: "urchin", metres: 0.2 }),
	sprite({ id: "cucumber", role: "cucumber", metres: 0.3, hide: CARD }),
	sprite({ id: "conch", role: "shell", metres: 0.2 }),
	sprite({ id: "shell-murex", role: "shell", metres: 0.12 }),
	sprite({ id: "shell-scallop", role: "shell", metres: 0.12, rotation: [-50, 0, 0] }),
	sprite({ id: "moray-head", source: "moray", role: "moray", metres: 0.55, hide: CARD, crop: [0, 0.38, 0.36, 0.64] }),

	// Swimming fish: side views (head left), sharp enough for the closest view. Animated in code.
	fish("fish-angel"),
	fish("fish-parrot"),
	fish("fish-sweetlips"),
	fish("fish-wrasse"),
	fish("fish-goatfish"),
	fish("fish-blackfish"),
	fish("fish-knifejaw"),
	fish("fish-seaperch"),
	fish("fish-surfperch"),
	fish("fish-pinecone"),
	fish("fish-cardinal"),
	fish("fish-threadfin"),
	fish("fish-skipjack"),
	fish("fish-mackerel"),
	fish("fish-jack"),
	fish("fish-scad"),
	fish("fish-mullet"),
	fish("fish-seabream"),
	fish("fish-grunt"),

	// Crabs, seen from the front and a little above, as they scuttle sideways.
	{ id: "crab-paddle", kind: "model", role: "crab", width: 256, hide: CARD, trim: true, rotation: [-20, 0, 0] },
	{ id: "crab-manna", kind: "model", role: "crab", width: 256, hide: CARD, trim: true, rotation: [-20, 0, 0] },

	// Photo textures.
	{ id: "tex-sand", source: "sand", kind: "texture", role: "texture", width: 256 },
];
