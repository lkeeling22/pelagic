/**
 * Renders the plugin icon and Marketplace artwork with the plugin's own world and renderer,
 * so the images show exactly what the keys draw, in the pixel-art look. Run with `npm run art`.
 *
 * Keys are rendered as PNGs at the size they're shown, then each picture is laid out as an
 * HTML page and screenshotted with headless Microsoft Edge (or Chrome), which ships with
 * Windows. Set BROWSER to use another one.
 *
 * Outputs:
 *   com.reform.pelagic.sdPlugin/imgs/plugin/marketplace.png      256 × 256  (plugin icon)
 *   com.reform.pelagic.sdPlugin/imgs/plugin/marketplace@2x.png   512 × 512
 *   marketplace/app-icon.png                                     288 × 288  (Maker Console app icon)
 *   com.reform.pelagic.sdPlugin/imgs/actions/tile/key(@2x).png   72 / 144   (tile's default key image)
 *   com.reform.pelagic.sdPlugin/imgs/actions/open/key(@2x).png   72 / 144   (launcher key)
 *   marketplace/thumbnail.png                                    1920 × 960
 *   marketplace/gallery-1.png … gallery-5.png                    1920 × 960
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { makeFish } from "../src/engine/creatures.ts";
import { OceanWorld } from "../src/engine/ocean-world.ts";
import { lookFor } from "../src/engine/looks.ts";
import { encodePng } from "../src/engine/png.ts";
import { mulberry32 } from "../src/engine/random.ts";
import { renderKey, TILE } from "../src/engine/raster/render.ts";
import { DEFAULT_SETTINGS } from "../src/settings.ts";
import type { OceanSettings } from "../src/settings.ts";

const BROWSERS = [
	process.env.BROWSER,
	"C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
	"C:/Program Files/Microsoft/Edge/Application/msedge.exe",
	"C:/Program Files/Google/Chrome/Application/chrome.exe",
].filter((p): p is string => !!p);
const browser = BROWSERS.find((p) => existsSync(p));
if (!browser) throw new Error("No Edge or Chrome found; set BROWSER to a Chromium-based browser.");

const work = mkdtempSync(join(tmpdir(), "pelagic-art-"));

/** Screenshots `html` at exactly width × height into `out`. */
function shoot(html: string, width: number, height: number, out: string): void {
	const page = join(work, "page.html");
	writeFileSync(page, `<!DOCTYPE html><html><head><meta charset="utf-8"><style>html,body{margin:0;width:${width}px;height:${height}px;overflow:hidden}</style></head><body>${html}</body></html>`);
	mkdirSync(resolve(out, ".."), { recursive: true });
	execFileSync(browser!, [
		"--headless",
		"--disable-gpu",
		"--hide-scrollbars",
		"--force-device-scale-factor=1",
		`--user-data-dir=${join(work, "profile")}`,
		`--window-size=${width},${height}`,
		`--screenshot=${resolve(out)}`,
		pathToFileURL(page).href,
	], { stdio: "ignore" });
	console.log(`Wrote ${out}`);
}

/** A simulated tank after `seconds`: optionally a guest sent in, a key pressed near the end, or fish placed by hand. */
type TankOptions = {
	guest?: Parameters<OceanWorld["spawnGuest"]>[0];
	/** When the guest is sent in, seconds from the start. */
	guestAt?: number;
	/** A key press at (column, row), this many seconds before the end. */
	press?: [number, number];
	pressAgo?: number;
};
function tank(columns: number, rows: number, settings: Partial<OceanSettings>, seconds: number, seed: number, options: TankOptions = {}): OceanWorld {
	const world = new OceanWorld(columns * TILE, rows * TILE, { ...DEFAULT_SETTINGS, timeOfDay: "day", ...settings }, mulberry32(seed));
	const dt = 1 / 60;
	// Guests would otherwise take minutes to turn up.
	world.visitorWait = 1e9;
	const steps = Math.round(seconds * 60);
	const pressStep = options.press ? steps - Math.round((options.pressAgo ?? 0.35) * 60) : -1;
	for (let i = 0; i < steps; i++) {
		if (options.guest && i === Math.round((options.guestAt ?? 0) * 60)) world.spawnGuest(options.guest);
		if (i === pressStep) world.blast((options.press![0] + 0.5) * TILE, (options.press![1] + 0.5) * TILE, 1);
		world.step(dt);
	}
	return world;
}

/** Keys are drawn at twice the device's size, then enlarged with crisp pixels. */
const KEY_RES = 144;

/** One key as a PNG data URL. */
function keyImage(world: OceanWorld, c: number, r: number, res = KEY_RES): string {
	const s = world.settings;
	const look = lookFor(s.theme, { water: s.customWater, sand: s.customSand, plant: s.customPlant });
	const pixels = renderKey(world, c, r, res, look, { lightRays: s.lightRays, caustics: s.caustics, sky: s.sky });
	return `data:image/png;base64,${encodePng(res, res, pixels).toString("base64")}`;
}

const crisp = "image-rendering:pixelated";

/** A Stream Deck mock-up: dark body, rounded keys with gaps, at `key` px per key, centred on (x, y). */
function deckHtml(world: OceanWorld, key: number, x: number, y: number): string {
	const columns = world.width / TILE;
	const rows = world.height / TILE;
	const gap = Math.round(key * 0.2);
	const pad = Math.round(key * 0.32);
	const w = columns * key + (columns - 1) * gap + pad * 2;
	const h = rows * key + (rows - 1) * gap + pad * 2;
	let keys = "";
	for (let r = 0; r < rows; r++)
		for (let c = 0; c < columns; c++)
			keys += `<img src="${keyImage(world, c, r)}" style="position:absolute;left:${pad + c * (key + gap)}px;top:${pad + r * (key + gap)}px;width:${key}px;height:${key}px;border-radius:${Math.round(key * 0.16)}px;${crisp}">`;
	return `<div style="position:absolute;left:${x - w / 2}px;top:${y - h / 2}px;width:${w}px;height:${h}px;background:#1d1d22;border-radius:${Math.round(pad * 1.3)}px;box-shadow:0 24px 70px rgba(0,0,0,.5),inset 0 1px 0 rgba(255,255,255,.06)">${keys}</div>`;
}

/** The whole world as one seamless picture, `size` px square. */
function seamlessHtml(world: OceanWorld, size: number, radius = 0): string {
	const columns = world.width / TILE;
	const key = size / columns;
	let keys = "";
	for (let r = 0; r < world.height / TILE; r++)
		for (let c = 0; c < columns; c++) keys += `<img src="${keyImage(world, c, r)}" style="position:absolute;left:${c * key}px;top:${r * key}px;width:${key + 0.5}px;height:${key + 0.5}px;${crisp}">`;
	return `<div style="position:relative;width:${size}px;height:${size}px;overflow:hidden;border-radius:${radius}px">${keys}</div>`;
}

const background = (top: string, bottom: string) => `<div style="position:absolute;inset:0;background:linear-gradient(${top},${bottom})"></div>`;
const font = "'Segoe UI',Arial,sans-serif";
const caption = (text: string, x: number, y: number, size: number, align = "left", weight = 700) =>
	`<div style="position:absolute;left:${x}px;top:${y}px;transform:translateX(${align === "center" ? "-50%" : "0"});font:${weight} ${size}px ${font};color:#fff;letter-spacing:.01em;text-shadow:0 3px 18px rgba(0,0,0,.4);white-space:nowrap">${text}</div>`;

// ---------------------------------------------------------------- Icon

/** Two keys square of reef with a clownfish and a blue tang up close, under the waves. */
function iconWorld(): OceanWorld {
	const w = tank(2, 2, { waterLevel: 80, fishScale: 1.15, fish: false, plants: false, crab: false, starfish: false, boat: false, visitors: false }, 8, 21);
	const clown = makeFish(w, w.fishSize("clownfish"), "clownfish");
	const tang = makeFish(w, w.fishSize("blueTang"), "blueTang");
	const place = () => {
		Object.assign(clown, { x: 54, y: 86, vx: 12, vy: 0, facing: 1, turn: 1, heading: 0, stay: 1e9, resting: 0 });
		Object.assign(tang, { x: 98, y: 58, vx: -12, vy: 0, facing: -1, turn: -1, heading: Math.PI, stay: 1e9, resting: 0 });
	};
	w.fish = [clown, tang];
	// Let them settle into their swim, held in place.
	for (let i = 0; i < 20; i++) {
		w.step(1 / 60);
		place();
	}
	return w;
}
const icon = iconWorld();
for (const [size, out] of [
	[256, "com.reform.pelagic.sdPlugin/imgs/plugin/marketplace.png"],
	[512, "com.reform.pelagic.sdPlugin/imgs/plugin/marketplace@2x.png"],
	[288, "marketplace/app-icon.png"],
] as const) {
	shoot(seamlessHtml(icon, size), size, size, out);
}

// ---------------------------------------------------------------- Key images

// The tile's default image (shown before the plugin starts drawing): one key of reef.
const keyWorld = tank(3, 3, { fishCount: 5 }, 14, 8);
for (const [res, name] of [[72, "key.png"], [144, "key@2x.png"]] as const) {
	const look = lookFor(keyWorld.settings.theme, {});
	const out = `com.reform.pelagic.sdPlugin/imgs/actions/tile/${name}`;
	writeFileSync(out, encodePng(res, res, renderKey(keyWorld, 1, 1, res, look, { lightRays: true, caustics: true, sky: true })));
	console.log(`Wrote ${out}`);
}
// The launcher: the icon with the plugin's name.
for (const [size, name] of [[72, "key.png"], [144, "key@2x.png"]] as const) {
	const label = `<div style="position:absolute;left:0;right:0;top:${size * 0.04}px;text-align:center;font:700 ${size * 0.19}px ${font};color:#fff;text-shadow:0 1px ${size * 0.05}px rgba(0,20,40,.9)">Pelagic</div>`;
	shoot(`<div style="position:relative">${seamlessHtml(icon, size)}${label}</div>`, size, size, `com.reform.pelagic.sdPlugin/imgs/actions/open/${name}`);
}

// ---------------------------------------------------------------- Thumbnail and gallery

const W = 1920;
const H = 960;
const sea = background("#123f63", "#04162b");

// Thumbnail: the reef at sunset, as on a real deck.
shoot(
	background("#3b2a4f", "#0a1426") +
		deckHtml(tank(5, 3, { timeOfDay: "sunset", fishCount: 6 }, 30, 4), 170, 1240, 480) +
		caption("Pelagic", 110, 300, 132) +
		`<div style="position:absolute;left:116px;top:478px;width:560px;font:400 38px ${font};color:#ffe3cf;line-height:1.35">A pixel-art aquarium across your whole Stream Deck.</div>`,
	W,
	H,
	"marketplace/thumbnail.png",
);

shoot(
	sea + deckHtml(tank(5, 3, { fishCount: 6 }, 20, 9, { press: [3, 0], pressAgo: 0.16 }), 190, W / 2, 520) + caption("Tap any key to make a splash", W / 2, 44, 58, "center"),
	W,
	H,
	"marketplace/gallery-1.png",
);

shoot(
	sea +
		deckHtml(tank(5, 3, { fishCount: 9 }, 45, 13), 190, W / 2, 520) +
		caption("Reef fish at true-to-life sizes, roaming the whole tank", W / 2, 44, 54, "center"),
	W,
	H,
	"marketplace/gallery-2.png",
);

const quad = (title: string, panels: [OceanWorld, string][], top: string, bottom: string, out: string) => {
	let html = background(top, bottom) + caption(title, W / 2, 26, 50, "center");
	// Each deck is about 540 × 340 px; its label sits just under it.
	panels.forEach(([world, label], i) => {
		const x = i % 2 === 0 ? 590 : 1330;
		const y = i < 2 ? 292 : 698;
		html += deckHtml(world, 84, x, y) + caption(label, x, y + 176, 28, "center", 600);
	});
	shoot(html, W, H, out);
};

quad(
	"Sunrise to starry night, following your PC's clock",
	[
		[tank(5, 3, { timeOfDay: "sunrise" }, 30, 31), "Sunrise"],
		[tank(5, 3, { timeOfDay: "day" }, 30, 32), "Day"],
		[tank(5, 3, { timeOfDay: "sunset" }, 30, 33), "Sunset"],
		[tank(5, 3, { timeOfDay: "night" }, 30, 34), "Night"],
	],
	"#2a2f4a",
	"#0a0e1a",
	"marketplace/gallery-3.png",
);

quad(
	"Rare visitors drop by",
	[
		[tank(5, 3, { fishCount: 3 }, 9, 41, { guest: "turtle" }), "A sea turtle"],
		[tank(5, 3, { fishCount: 3 }, 14, 42, { guest: "octopus" }), "An octopus"],
		[tank(5, 3, { fishCount: 3 }, 7.5, 43, { guest: "mermaid" }), "Now and then, a mermaid"],
		[tank(5, 3, { fishCount: 3 }, 6, 44, { guest: "shark" }), "Big fish passing through"],
	],
	"#123f63",
	"#04162b",
	"marketplace/gallery-4.png",
);

quad(
	"Five environments, or your own colours",
	[
		[tank(5, 3, { theme: "kelp" }, 30, 51), "Kelp forest"],
		[tank(5, 3, { theme: "open" }, 30, 52), "Open ocean"],
		[tank(5, 3, { theme: "murky" }, 30, 53), "Murky coast"],
		[tank(5, 3, { theme: "deep", timeOfDay: "night" }, 30, 54), "Deep sea at night"],
	],
	"#22303f",
	"#0c1219",
	"marketplace/gallery-5.png",
);

rmSync(work, { recursive: true, force: true });
