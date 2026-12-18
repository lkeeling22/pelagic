/**
 * The pixel-art sea life and where its art comes from. Each species is one colouring of
 * one animal (no recolours), drawn from a free or licensed pack (see CREDITS.md), and sized
 * by how long it really is, so a reef shark is several times a clownfish's length.
 *
 * This file holds what the simulation needs to know; raster/pixel-sprites.ts loads and
 * draws the art.
 */

export type Action = "swim" | "rest" | "feed";

/** Frames of one action: [column, row] cells of the sheet, played in order and looped. */
type Cells = readonly (readonly [number, number])[];

export type Art = {
	/** The sheet, under the plugin's assets folder. */
	file: string;
	/** Size of one cell of the sheet, pixels. */
	cell: readonly [number, number];
	/** True if the art faces right (it is turned to face left when loaded). */
	facesRight: boolean;
	swim: Cells;
	rest?: Cells;
	feed?: Cells;
	/** Loops per second of the swim cycle. */
	cycle?: number;
};

/**
 * How a species behaves:
 * - resident: lives in the tank for a while, then swims off and another comes in;
 * - passer: a rare big visitor that swims across the deck once and leaves;
 * - crawler: a rare visitor that creeps along the sand;
 * - jelly: drifts and pulses (Peach).
 */
export type Role = "resident" | "passer" | "crawler" | "jelly";

export type Species = {
	name: string;
	/** Real length, centimetres (a ray: across the wings). */
	length: number;
	/** Swimming pace relative to an ordinary fish. */
	speed: number;
	role: Role;
	/** Only comes out at night. */
	night?: boolean;
	/** How tall its art is for its length (checked against the art by a test). */
	aspect: number;
	/** The depth it keeps to, as a share of the water from the surface (0) to the sand (1). */
	zone?: readonly [number, number];
	art: Art;
};

const row = (r: number, n: number): Cells => Array.from({ length: n }, (_, i) => [i, r] as const);
const column = (c: number, n: number): Cells => Array.from({ length: n }, (_, i) => [c, i] as const);
const still: Cells = [[0, 0]];

/** Pocket Shoal by Night Bell & Field Notes. */
const shoal = (file: string): Art => ({ file: `pocket-shoal/${file}.png`, cell: [64, 48], facesRight: false, swim: row(0, 12), rest: row(1, 12), feed: row(2, 12), cycle: 10 / 12 });
/** Wild Fish by Kelano Studio: single 32 px frames facing left (the swimming is animated in code). */
const kelano = (n: string): Art => ({ file: `kelano/fish_${n}.png`, cell: [32, 32], facesRight: false, swim: still });
/** Pixel Underwater Sprites by reodesuxz: single 32 px frames facing right. */
const reo = (name: string): Art => ({ file: `reodesuxz/${name}.png`, cell: [32, 32], facesRight: true, swim: still });
/** CraftPix's free sea creatures: 48 px swimming strips facing right. */
const craftpix = (name: string, frames: number): Art => ({ file: `craftpix/${name}.png`, cell: [48, 48], facesRight: true, swim: row(0, frames), cycle: 1.2 });

export const SPECIES = {
	clownfish: { name: "Clownfish", length: 10, aspect: 0.58, speed: 0.9, role: "resident", zone: [0.4, 0.95], art: shoal("ember") },
	bream: { name: "Sea bream", length: 35, aspect: 0.75, speed: 1, role: "resident", art: kelano("06") },
	grouper: { name: "Spotted grouper", length: 60, aspect: 0.75, speed: 0.7, role: "resident", zone: [0.55, 1], art: kelano("09") },
	snapperBlue: { name: "Blue-lined snapper", length: 30, aspect: 0.75, speed: 1, role: "resident", art: kelano("10") },
	parrotfish: { name: "Parrotfish", length: 45, aspect: 0.82, speed: 0.8, role: "resident", zone: [0.35, 0.95], art: kelano("12") },
	snapperRed: { name: "Red snapper", length: 55, aspect: 0.68, speed: 0.9, role: "resident", zone: [0.3, 0.9], art: kelano("13") },
	scorpionfish: { name: "Scorpionfish", length: 30, aspect: 0.79, speed: 0.5, role: "resident", zone: [0.75, 1], art: kelano("14") },
	sergeant: { name: "Sergeant major", length: 18, aspect: 0.79, speed: 1, role: "resident", zone: [0.15, 0.8], art: kelano("16") },
	surgeonfish: { name: "Surgeonfish", length: 30, aspect: 0.75, speed: 1, role: "resident", zone: [0.15, 0.8], art: kelano("22") },
	flameAngel: { name: "Flame angelfish", length: 12, aspect: 0.96, speed: 0.8, role: "resident", zone: [0.45, 1], art: kelano("28") },
	moorishIdol: { name: "Moorish idol", length: 20, aspect: 1, speed: 0.9, role: "resident", zone: [0.2, 0.85], art: kelano("29") },
	blueTang: { name: "Blue tang", length: 25, aspect: 0.74, speed: 1, role: "resident", zone: [0.15, 0.8], art: reo("blue_tang") },
	puffer: { name: "Pufferfish", length: 30, aspect: 0.89, speed: 0.55, role: "resident", zone: [0.35, 0.95], art: reo("puffer") },
	seahorse: { name: "Seahorse", length: 15, aspect: 1.35, speed: 0.35, role: "resident", zone: [0.5, 1], art: reo("seahorse") },
	jack: { name: "Silver jack", length: 60, aspect: 0.74, speed: 1.25, role: "resident", zone: [0.05, 0.6], art: reo("silver_fish") },
	// Rare visitors.
	shark: { name: "Reef shark", length: 160, aspect: 0.87, speed: 1.1, role: "passer", art: reo("shark") },
	ray: { name: "Eagle ray", length: 150, aspect: 0.87, speed: 0.8, role: "passer", art: reo("ray") },
	swordfish: { name: "Swordfish", length: 250, aspect: 0.5, speed: 1.5, role: "passer", art: craftpix("swordfish", 4) },
	eel: { name: "Moray eel", length: 150, aspect: 0.31, speed: 0.6, role: "passer", art: craftpix("eel", 6) },
	angler: { name: "Anglerfish", length: 40, aspect: 0.67, speed: 0.4, role: "passer", night: true, art: craftpix("angler", 4) },
	blobfish: {
		name: "Blobfish",
		length: 30, aspect: 0.62,
		speed: 0.25,
		role: "crawler",
		art: { file: "popshop/blobfish.png", cell: [32, 32], facesRight: false, swim: column(4, 4), rest: column(0, 8), cycle: 0.9 },
	},
	peach: { name: "Peach", length: 12, aspect: 0.87, speed: 1, role: "jelly", art: shoal("peach") },
} as const satisfies Record<string, Species>;

export type SpeciesId = keyof typeof SPECIES;

export const RESIDENTS = (Object.keys(SPECIES) as SpeciesId[]).filter((id) => SPECIES[id].role === "resident");

/** No more than this many of one species in the tank at once. */
export const MAX_OF_A_KIND = 2;

/**
 * Drawn length in world px (at the default size) for a real length in cm. Lengths are
 * compressed (a power below one) so small reef fish stay big enough to see while a reef
 * shark is still about three and a half times a clownfish.
 */
export function drawnLength(cm: number): number {
	return 30 * Math.pow(cm / 10, 0.45);
}

/** Half a species' drawn length, world px, at a size setting. */
export function halfLength(id: SpeciesId, sizeSetting = 1): number {
	return (drawnLength(SPECIES[id].length) / 2) * sizeSetting;
}
