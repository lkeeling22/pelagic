/**
 * Generates the bundled profiles in com.reform.pelagic.sdPlugin/profiles/, one per entry in
 * src/profile.ts (Stream Deck MK.2 and XL). Run with `npm run profile`.
 *
 * Page 1 (index 0) is the ocean: a Pelagic Tile on every key.
 * Page 2 (index 1) is the exit menu that holding a tile opens: a "Back to Pelagic" key and
 * Stream Deck's built-in Switch Profile key, which the user points at one of their own
 * profiles. Plugins can't switch to user profiles (and Stream Deck 7.5 rejects "previous
 * profile" with "Profile not found"), so a built-in key on a page of our own profile is the
 * way out.
 *
 * Each file is a zip in Stream Deck's profile format 3.0, as found in its own backups:
 *   <UUID>.sdProfile/manifest.json                 profile: device model, name, pages
 *   <UUID>.sdProfile/Profiles/<PAGE>/manifest.json  one per page: the keys' actions
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { crc32 } from "node:zlib";

import { BUNDLED_PROFILES, EXIT_PAGE, OCEAN_PAGE } from "../src/profile.ts";
import type { BundledProfile } from "../src/profile.ts";

const OUT_ROOT = "com.reform.pelagic.sdPlugin";
const { Version } = JSON.parse(readFileSync(`${OUT_ROOT}/manifest.json`, "utf8")) as { Version: string };
const PLUGIN = { Name: "Pelagic", UUID: "com.reform.pelagic", Version };
const HIDDEN_TITLE = {
	FontFamily: "",
	FontSize: 12,
	FontStyle: "",
	FontUnderline: false,
	OutlineThickness: 2,
	ShowTitle: false,
	TitleAlignment: "bottom",
	TitleColor: "#ffffff",
};

/** Builds one profile's files. IDs are fixed per profile so regenerating gives identical output. */
function buildProfile(profile: BundledProfile, index: number): Buffer {
	const id = (suffix: string) => `9D4A7E21-5C3B-4F6A-8E2${index + 1}-${suffix}`;
	const profileUuid = id("7B1C3E5F9A20");
	const oceanPage = id("000000000001");
	const exitPage = id("000000000002");
	const startPage = id("000000000003");

	let actionCount = 0;
	const actionId = () => id((++actionCount).toString(16).padStart(12, "0")).toLowerCase();

	const ownAction = (name: string, uuid: string) => ({
		ActionID: actionId(),
		LinkedTitle: false,
		Name: name,
		Plugin: PLUGIN,
		Resources: null,
		Settings: {},
		State: 0,
		States: [HIDDEN_TITLE],
		UUID: uuid,
	});

	/** Stream Deck's own Switch Profile key, with no target yet; the user picks one. */
	const switchProfile = () => ({
		ActionID: actionId(),
		LinkedTitle: true,
		Name: "Switch Profile",
		Plugin: { Name: "Switch Profile", UUID: "com.elgato.streamdeck.profile.rotate", Version: "1.0" },
		Resources: null,
		Settings: { DeviceUUID: "", PageIndex: 1, ProfileUUID: "" },
		State: 0,
		States: [{}],
		UUID: "com.elgato.streamdeck.profile.rotate",
	});

	const page = (actions: Record<string, unknown> | null) => ({
		Controllers: [{ Actions: actions, Type: "Keypad" }],
		Icon: "",
		Name: "",
	});

	const oceanActions: Record<string, unknown> = {};
	for (let c = 0; c < profile.columns; c++) {
		for (let r = 0; r < profile.rows; r++) oceanActions[`${c},${r}`] = ownAction("Pelagic Tile", "com.reform.pelagic.tile");
	}
	const exitActions = {
		[profile.backKey]: ownAction("Open Pelagic", "com.reform.pelagic.open"),
		[profile.switchKey]: switchProfile(),
	};

	const pages = [oceanPage, exitPage];
	if (pages[OCEAN_PAGE] !== oceanPage || pages[EXIT_PAGE] !== exitPage) throw new Error("Page order doesn't match src/profile.ts");

	const manifest = {
		Device: { Model: profile.deviceModel, UUID: "" },
		Name: profile.displayName,
		Pages: { Current: oceanPage.toLowerCase(), Default: startPage.toLowerCase(), Pages: pages.map((p) => p.toLowerCase()) },
		Version: "3.0",
	};

	const json = (value: unknown) => Buffer.from(JSON.stringify(value), "utf8");
	const root = `${profileUuid}.sdProfile/`;
	const pageEntries = (uuid: string, actions: Record<string, unknown> | null) => [
		{ name: `${root}Profiles/${uuid}/` },
		{ name: `${root}Profiles/${uuid}/manifest.json`, data: json(page(actions)) },
	];
	return zip([
		{ name: root },
		{ name: `${root}manifest.json`, data: json(manifest) },
		{ name: `${root}Profiles/` },
		...pageEntries(oceanPage, oceanActions),
		...pageEntries(exitPage, exitActions),
		...pageEntries(startPage, null),
	]);
}

/** Builds an uncompressed ("stored") zip from directory and file entries. */
function zip(entries: { name: string; data?: Buffer }[]): Buffer {
	// 2025-01-01 00:00 in DOS time/date, for reproducible output.
	const dosTime = 0;
	const dosDate = ((2025 - 1980) << 9) | (1 << 5) | 1;
	const locals: Buffer[] = [];
	const centrals: Buffer[] = [];
	let offset = 0;

	for (const { name, data = Buffer.alloc(0) } of entries) {
		const nameBuf = Buffer.from(name, "utf8");
		const crc = crc32(data);
		const isDir = name.endsWith("/");

		const local = Buffer.alloc(30);
		local.writeUInt32LE(0x04034b50, 0);
		local.writeUInt16LE(20, 4); // version needed
		local.writeUInt16LE(0x0800, 6); // UTF-8 names
		local.writeUInt16LE(0, 8); // stored
		local.writeUInt16LE(dosTime, 10);
		local.writeUInt16LE(dosDate, 12);
		local.writeUInt32LE(crc, 14);
		local.writeUInt32LE(data.length, 18);
		local.writeUInt32LE(data.length, 22);
		local.writeUInt16LE(nameBuf.length, 26);
		locals.push(local, nameBuf, data);

		const central = Buffer.alloc(46);
		central.writeUInt32LE(0x02014b50, 0);
		central.writeUInt16LE(20, 4); // version made by
		central.writeUInt16LE(20, 6); // version needed
		central.writeUInt16LE(0x0800, 8);
		central.writeUInt16LE(0, 10);
		central.writeUInt16LE(dosTime, 12);
		central.writeUInt16LE(dosDate, 14);
		central.writeUInt32LE(crc, 16);
		central.writeUInt32LE(data.length, 20);
		central.writeUInt32LE(data.length, 24);
		central.writeUInt16LE(nameBuf.length, 28);
		central.writeUInt32LE(isDir ? 0x10 : 0, 38); // MS-DOS directory attribute
		central.writeUInt32LE(offset, 42);
		centrals.push(central, nameBuf);

		offset += local.length + nameBuf.length + data.length;
	}

	const centralDir = Buffer.concat(centrals);
	const end = Buffer.alloc(22);
	end.writeUInt32LE(0x06054b50, 0);
	end.writeUInt16LE(entries.length, 8);
	end.writeUInt16LE(entries.length, 10);
	end.writeUInt32LE(centralDir.length, 12);
	end.writeUInt32LE(offset, 16);
	return Buffer.concat([...locals, centralDir, end]);
}

BUNDLED_PROFILES.forEach((profile, index) => {
	const file = `${OUT_ROOT}/${profile.name}.streamDeckProfile`;
	mkdirSync(file.slice(0, file.lastIndexOf("/")), { recursive: true });
	const archive = buildProfile(profile, index);
	writeFileSync(file, archive);
	console.log(`Wrote ${file} (${archive.length} bytes): ${profile.columns}×${profile.rows} ocean page, exit menu page`);
});
