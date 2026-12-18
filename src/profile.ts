/**
 * Profiles bundled with the plugin, one per supported deck. Each has two pages: the ocean
 * (every key a tile) and an exit menu with a "Back to Pelagic" key and Stream Deck's built-in
 * Switch Profile key. Used at runtime and by scripts/make-profile.ts, so it has no SDK imports.
 */
export type BundledProfile = {
	/** Name as in the manifest's `Profiles`: the file path without extension. */
	name: string;
	/** Profile name shown in Stream Deck. */
	displayName: string;
	/** Stream Deck SDK `DeviceType`. */
	deviceType: number;
	/** Hardware model string stored in the profile. */
	deviceModel: string;
	columns: number;
	rows: number;
	/** Exit menu key positions, "column,row". */
	backKey: string;
	switchKey: string;
};

export const BUNDLED_PROFILES: readonly BundledProfile[] = [
	{
		name: "profiles/Pelagic",
		displayName: "Pelagic",
		deviceType: 0, // Stream Deck (MK.2 / original), 5 × 3
		deviceModel: "20GBA9901",
		columns: 5,
		rows: 3,
		backKey: "0,0",
		switchKey: "2,1",
	},
	{
		name: "profiles/Pelagic XL",
		displayName: "Pelagic XL",
		deviceType: 2, // Stream Deck XL, 8 × 4
		deviceModel: "20GAT9902", // XL revision 2; a "9901" profile isn't matched to it
		columns: 8,
		rows: 4,
		backKey: "0,0",
		switchKey: "3,1",
	},
];

/** The bundled profile for a device type, if there is one. */
export function profileFor(deviceType: number): BundledProfile | undefined {
	return BUNDLED_PROFILES.find((p) => p.deviceType === deviceType);
}

/** Page index (from 0) of the ocean itself. */
export const OCEAN_PAGE = 0;

/** Page index of the exit menu that holding a tile opens. */
export const EXIT_PAGE = 1;
