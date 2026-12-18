/**
 * Renders the plugin icon and Marketplace artwork with the plugin's own world and renderer,
 * so the images show exactly what the keys draw. Run with `npm run art`.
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

/** A simulated tank after `seconds`, optionally mid-splash. */
function tank(columns: number, rows: number, settings: Partial<OceanSettings>, seconds: number, seed: number, splashAt?: number, guest?: Parameters<OceanWorld["spawnGuest"]>[0]): OceanWorld {
	const world = new OceanWorld(columns * TILE, rows * TILE, { ...DEFAULT_SETTINGS, timeOfDay: "day", ...settings }, mulberry32(seed));
	const dt = 1 / 60;
	// Guests would otherwise take minutes to turn up.
	world.visitorWait = 1e9;
	if (guest) world.spawnGuest(guest);
	for (let i = 0; i < seconds * 60; i++) world.step(dt);
	if (splashAt !== undefined) {
		world.splash(splashAt * world.width, 1.3);
		for (let i = 0; i < 9; i++) world.step(dt);
	}
	return world;
}

/** One key as a PNG data URL, rendered at the pixel size it will be shown. */
function keyImage(world: OceanWorld, c: number, r: number, size: number): string {
	const s = world.settings;
	const look = lookFor(s.theme, { water: s.customWater, sand: s.customSand, plant: s.customPlant });
	const res = Math.ceil(size);
	const pixels = renderKey(world, c, r, res, look, { lightRays: s.lightRays, caustics: s.caustics, sky: s.sky });
	return `data:image/png;base64,${encodePng(res, res, pixels).toString("base64")}`;
}

/** A Stream Deck mock-up: dark body, rounded keys with gaps, at `key` px per key. */
function deckHtml(world: OceanWorld, key: number, x: number, y: number): string {
	const columns = world.width / TILE;
	const rows = world.height / TILE;
	const gap = Math.round(key * 0.22);
	const pad = Math.round(key * 0.38);
	const w = columns * key + (columns - 1) * gap + pad * 2;
	const h = rows * key + (rows - 1) * gap + pad * 2;
	let keys = "";
	for (let r = 0; r < rows; r++)
		for (let c = 0; c < columns; c++)
			keys += `<img src="${keyImage(world, c, r, key)}" style="position:absolute;left:${pad + c * (key + gap)}px;top:${pad + r * (key + gap)}px;width:${key}px;height:${key}px;border-radius:${Math.round(key * 0.14)}px">`;
	return `<div style="position:absolute;left:${x - w / 2}px;top:${y - h / 2}px;width:${w}px;height:${h}px;background:#1f1f24;border-radius:${pad * 1.4}px;box-shadow:0 24px 60px rgba(0,0,0,.45)">${keys}</div>`;
}

/** The whole world as one picture, no gaps: used for the square icon. */
function seamlessHtml(world: OceanWorld, size: number, radius: number): string {
	const columns = world.width / TILE;
	const rows = world.height / TILE;
	const key = size / columns;
	let keys = "";
	for (let r = 0; r < rows; r++)
		for (let c = 0; c < columns; c++) keys += `<img src="${keyImage(world, c, r, key + 0.5)}" style="position:absolute;left:${c * key}px;top:${r * key}px;width:${key + 0.5}px;height:${key + 0.5}px">`;
	return `<div style="position:relative;width:${size}px;height:${size}px;overflow:hidden;border-radius:${radius}px">${keys}</div>`;
}

const background = (top: string, bottom: string) => `<div style="position:absolute;inset:0;background:linear-gradient(${top},${bottom})"></div>`;
const caption = (text: string, x: number, y: number, size: number, align = "left") =>
	`<div style="position:absolute;left:${x}px;top:${y}px;transform:translateX(${align === "center" ? "-50%" : "0"});font:700 ${size}px 'Segoe UI',Arial,sans-serif;color:#fff;letter-spacing:.01em;text-shadow:0 3px 18px rgba(0,0,0,.35);white-space:nowrap">${text}</div>`;

// ---------------------------------------------------------------- Icon

const iconWorld = tank(2, 2, { waterLevel: 70, plantCount: 6, fishCount: 3, crab: false, starCount: 1, coralAmount: "lots" }, 9, 21);
for (const [size, out] of [
	[256, "com.reform.pelagic.sdPlugin/imgs/plugin/marketplace.png"],
	[512, "com.reform.pelagic.sdPlugin/imgs/plugin/marketplace@2x.png"],
	[288, "marketplace/app-icon.png"],
] as const) {
	shoot(seamlessHtml(iconWorld, size, 0), size, size, out);
}

// ---------------------------------------------------------------- Key images

// The tile's default image (shown before the plugin starts drawing): one key of reef.
const keyWorld = tank(3, 2, { waterLevel: 75, fishCount: 4, coralAmount: "lots" }, 10, 8);
for (const [res, name] of [[72, "key.png"], [144, "key@2x.png"]] as const) {
	const look = lookFor(keyWorld.settings.theme, {});
	const out = `com.reform.pelagic.sdPlugin/imgs/actions/tile/${name}`;
	writeFileSync(out, encodePng(res, res, renderKey(keyWorld, 1, 1, res, look, { lightRays: true, caustics: true })));
	console.log(`Wrote ${out}`);
}
// The launcher: the icon scene with the plugin's name.
for (const [size, name] of [[72, "key.png"], [144, "key@2x.png"]] as const) {
	const label = `<div style="position:absolute;left:0;right:0;top:${size * 0.6}px;text-align:center;font:700 ${size * 0.19}px 'Segoe UI',Arial,sans-serif;color:#fff;text-shadow:0 1px ${size * 0.05}px rgba(0,20,40,.8)">Pelagic</div>`;
	shoot(`<div style="position:relative">${seamlessHtml(iconWorld, size, 0)}${label}</div>`, size, size, `com.reform.pelagic.sdPlugin/imgs/actions/open/${name}`);
}

// ---------------------------------------------------------------- Thumbnail and gallery

const W = 1920;
const H = 960;

shoot(
	background("#0d3b66", "#04162b") +
		deckHtml(tank(5, 3, { waterLevel: 62 }, 12, 4, 0.42), 150, 1230, 480) +
		caption("Pelagic", 120, 330, 120) +
		`<div style="position:absolute;left:126px;top:490px;width:520px;font:400 34px 'Segoe UI',Arial,sans-serif;color:#cfeaff;line-height:1.35">A lifelike ocean that lives across your whole Stream Deck.</div>`,
	W,
	H,
	"marketplace/thumbnail.png",
);

shoot(
	background("#0d3b66", "#04162b") +
		deckHtml(tank(5, 3, { waterLevel: 60, fishCount: 8 }, 14, 9, 0.3), 170, W / 2, 500) +
		caption("Tap a key to make a splash", W / 2, 50, 54, "center"),
	W,
	H,
	"marketplace/gallery-1.png",
);

shoot(
	background("#0b1030", "#010409") +
		deckHtml(tank(8, 4, { theme: "deep", waterLevel: 75, jellyCount: 3, fishCount: 8 }, 16, 12), 128, W / 2, 510) +
		caption("Bioluminescent deep sea at night, on the XL too", W / 2, 40, 50, "center"),
	W,
	H,
	"marketplace/gallery-2.png",
);

const themes: [Partial<OceanSettings>, string][] = [
	[{ theme: "kelp", waterLevel: 70 }, "Kelp forest"],
	[{ theme: "open", waterLevel: 55 }, "Open ocean"],
	[{ theme: "murky", waterLevel: 45, tide: true }, "Murky coast"],
	[{ theme: "tropical", waterLevel: 35 }, "Low tide on the reef"],
];
let grid = background("#22303f", "#0c1219") + caption("Five environments, water level, tide, and a setting for every creature", W / 2, 28, 46, "center");
themes.forEach(([settings, label], i) => {
	const x = i % 2 === 0 ? 540 : 1380;
	const y = i < 2 ? 305 : 712;
	grid += deckHtml(tank(5, 3, settings, 12, 30 + i), 86, x, y) + caption(label, x, y + 180, 26, "center");
});
shoot(grid, W, H, "marketplace/gallery-3.png");

shoot(
	background("#1b4f7a", "#071a2e") +
		deckHtml(tank(5, 3, { viewDistance: "near", fishCount: 3 }, 12, 6), 92, 520, 520) +
		deckHtml(tank(5, 3, { viewDistance: "far", fishCount: 4 }, 12, 6), 92, 1400, 520) +
		caption("Up close: about 1.5 m across", 520, 730, 30, "center") +
		caption("Wider: about 3 m across", 1400, 730, 30, "center") +
		caption("Real 3D-scanned fish, coral, sponges and crabs", W / 2, 60, 52, "center"),
	W,
	H,
	"marketplace/gallery-4.png",
);

shoot(
	background("#0e4266", "#03172a") +
		deckHtml(tank(5, 3, { theme: "tropical", waterLevel: 85, fishCount: 3, plantCount: 4 }, 6.6, 3, undefined, "mermaid"), 170, W / 2, 500) +
		caption("Now and then, a visitor (optional)", W / 2, 50, 54, "center"),
	W,
	H,
	"marketplace/gallery-5.png",
);

rmSync(work, { recursive: true, force: true });
