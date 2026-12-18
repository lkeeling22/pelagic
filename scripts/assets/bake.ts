/**
 * Bakes the downloaded CC0 scans (see fetch.ts) into the images the plugin composites:
 * for each model an albedo PNG (colour + coverage) and a normal PNG (surface direction),
 * rendered as an orthographic side view with three.js in headless Edge. Writes them to
 * com.reform.pelagic.sdPlugin/assets with an index, assets.json.
 *
 *   node scripts/assets/bake.ts              bake everything in BAKES
 *   node scripts/assets/bake.ts coral-brain  bake only these ids
 *   node scripts/assets/bake.ts --preview [out-dir] [ids]
 *                                            contact sheets (front / side / top) for choosing
 *                                            each model's orientation
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { extname, join, normalize, resolve } from "node:path";

import { MODELS, TEXTURES } from "./catalog.ts";
import { BAKES } from "./bakes.ts";
import type { Bake } from "./bakes.ts";
import { BAKED_DIR, RAW_DIR } from "./paths.ts";

if (process.argv.includes("--credits")) {
	writeCredits();
	process.exit(0);
}

const BROWSERS = [
	process.env.BROWSER,
	"C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
	"C:/Program Files/Microsoft/Edge/Application/msedge.exe",
	"C:/Program Files/Google/Chrome/Application/chrome.exe",
].filter((p): p is string => !!p);
const browser = BROWSERS.find((p) => existsSync(p));
if (!browser) throw new Error("No Edge or Chrome found; set BROWSER to a Chromium-based browser.");

const args = process.argv.slice(2);
const names = args[0] === "--names";
const preview = args[0] === "--preview" || names;
const previewDir = preview ? resolve(args[1] ?? "bake-preview") : "";
const only = preview ? args.slice(2) : args;

type Job = Bake & { url: string; pass?: string };

function rawUrl(id: string): string {
	const dir = join(RAW_DIR, id);
	if (existsSync(join(dir, "model.glb"))) return `/raw/${id}/model.glb`;
	if (existsSync(join(dir, "model.gltf"))) return `/raw/${id}/model.gltf`;
	throw new Error(`${id} isn't downloaded yet: run npm run assets:fetch`);
}

const jobs: Job[] = preview
	? MODELS.filter((m) => !only.length || only.includes(m.id)).map((m) => ({ id: m.id, width: 0, url: rawUrl(m.id), pass: names ? "names" : "preview" }))
	: BAKES.filter((b) => !only.length || only.includes(b.id)).map((b) => ({
			...b,
			url: b.kind === "palm" ? "" : b.kind === "texture" ? `/raw/tex-${b.source}/diffuse.jpg` : rawUrl(b.source ?? b.id),
			bark: b.kind === "palm" ? "/raw/tex-palm-bark/diffuse.jpg" : undefined,
		}));

const MIME: Record<string, string> = {
	".html": "text/html",
	".js": "text/javascript",
	".wasm": "application/wasm",
	".json": "application/json",
	".gltf": "model/gltf+json",
	".glb": "model/gltf-binary",
	".bin": "application/octet-stream",
	".png": "image/png",
	".jpg": "image/jpeg",
	".jpeg": "image/jpeg",
	".webp": "image/webp",
	".ktx2": "image/ktx2",
};

const outDir = preview ? previewDir : BAKED_DIR;
mkdirSync(outDir, { recursive: true });
const indexFile = join(BAKED_DIR, "assets.json");
const index: Record<string, unknown> = !preview && existsSync(indexFile) ? JSON.parse(readFileSync(indexFile, "utf8")) : {};

/** Serves a file from under root, refusing paths that climb out of it. */
function serveFrom(root: string, rel: string): Buffer | undefined {
	const file = normalize(join(root, decodeURIComponent(rel)));
	if (!file.startsWith(normalize(root)) || !existsSync(file)) return undefined;
	return readFileSync(file);
}

let finish: () => void;
const finished = new Promise<void>((r) => (finish = r));
let failures = 0;

const server = createServer((req, res) => {
	const url = new URL(req.url ?? "/", "http://localhost");
	const path = url.pathname;
	if (req.method === "POST") {
		const chunks: Buffer[] = [];
		req.on("data", (c) => chunks.push(c));
		req.on("end", () => {
			const body = Buffer.concat(chunks).toString("utf8");
			const id = url.searchParams.get("id") ?? "";
			if (path === "/result") {
				const pass = url.searchParams.get("pass");
				const png = Buffer.from(body.slice(body.indexOf(",") + 1), "base64");
				const file = join(outDir, `${id}.${pass}.png`);
				writeFileSync(file, png);
				console.log(`  ${file} (${(png.length / 1024).toFixed(0)} KB)`);
			} else if (path === "/info") {
				if (!preview) {
					const bake = BAKES.find((b) => b.id === id)!;
					const info = JSON.parse(body);
					index[id] = { ...info, role: bake.role, metres: bake.metres, tint: bake.tint ?? false };
				}
			} else if (path === "/log") {
				if (body.startsWith("error")) failures++;
				console.log(`  page: ${body}`);
			} else if (path === "/done") finish();
			res.end("ok");
		});
		return;
	}
	let data: Buffer | undefined;
	if (path === "/" || path === "/page.html") data = readFileSync("scripts/assets/bake-page.html");
	else if (path === "/jobs") data = Buffer.from(JSON.stringify(jobs));
	else if (path.startsWith("/three/")) data = serveFrom(resolve("node_modules/three"), path.slice(7));
	else if (path.startsWith("/raw/")) data = serveFrom(RAW_DIR, path.slice(5));
	if (!data) {
		res.statusCode = 404;
		res.end();
		return;
	}
	res.setHeader("Content-Type", MIME[extname(path)] ?? "application/octet-stream");
	res.end(data);
});
await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
const port = (server.address() as AddressInfo).port;

const profile = mkdtempSync(join(tmpdir(), "pelagic-bake-"));
console.log(`Baking ${jobs.length} job(s)${preview ? " (preview)" : ""}...`);
const edge = spawn(browser, [
	"--headless=new",
	"--no-first-run",
	"--disable-extensions",
	"--use-angle=swiftshader",
	"--enable-unsafe-swiftshader",
	"--ignore-gpu-blocklist",
	`--user-data-dir=${profile}`,
	"--window-size=1024,1024",
	`http://127.0.0.1:${port}/page.html`,
], { stdio: "ignore" });

await finished;
edge.kill();
server.close();
// Edge may still hold its profile for a moment after being killed; leftovers are harmless.
setTimeout(() => {
	try {
		rmSync(profile, { recursive: true, force: true });
	} catch {}
}, 1500);

if (!preview) {
	writeFileSync(indexFile, JSON.stringify(index, null, "\t") + "\n");
	writeCredits();
}

/** credits.json and a readable CREDITS.md, listing only the scans and textures that ship. */
function writeCredits(): void {
	const usedModels = new Set(BAKES.filter((b) => (b.kind ?? "model") === "model").map((b) => b.source ?? b.id));
	const usedTextures = new Set(BAKES.filter((b) => b.kind === "texture").map((b) => b.source));
	if (BAKES.some((b) => b.kind === "palm")) usedTextures.add("palm-bark");
	const models = MODELS.filter((m) => usedModels.has(m.id)).map(({ id, title, author, source }) => ({ id, title, author, source }));
	const textures = TEXTURES.filter((t) => usedTextures.has(t.id));
	writeFileSync(join(BAKED_DIR, "credits.json"), JSON.stringify({ models, textures }, null, "\t") + "\n");

	const link = (m: (typeof models)[number]) =>
		m.source.site === "polyhaven" ? `https://polyhaven.com/a/${m.source.slug}` : `https://sketchfab.com/3d-models/${m.source.uid}`;
	const lines = [
		"# Credits",
		"",
		"Pelagic's scenery is rendered from real 3D scans and photo textures. Every one of them is",
		"released under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) (public domain),",
		"so no credit is required, but these people and institutions made it possible. Thank you.",
		"",
		"The palm trees are generated in code, using the bark texture below.",
		"",
		"## 3D scans",
		"",
		"| Model | By | Source |",
		"| --- | --- | --- |",
		...models.map((m) => `| ${m.title} | ${m.author} | ${link(m)} |`),
		"",
		"## Textures",
		"",
		"| Texture | By | Source |",
		"| --- | --- | --- |",
		...textures.map((t) => `| ${t.title} | ${t.author} | https://polyhaven.com/a/${t.slug} |`),
		"",
	];
	writeFileSync("CREDITS.md", lines.join("\n"));
}
console.log(failures ? `Done with ${failures} error(s).` : "Done.");
if (failures) process.exitCode = 1;
