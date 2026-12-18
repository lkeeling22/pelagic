/**
 * Downloads every CC0 scan and texture in the catalog into the raw asset folder (see
 * RAW_DIR in paths.ts: outside OneDrive, since the scans total hundreds of MB). Already
 * downloaded assets are skipped. Run with `npm run assets:fetch`.
 *
 * Sketchfab needs an API token (free account → Settings → Password & API) in a git-ignored
 * .env file as SKETCHFAB_TOKEN=... Every Sketchfab model's licence is checked to be CC0
 * before it is downloaded; anything else stops the script.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { MODELS, TEXTURES } from "./catalog.ts";
import { RAW_DIR as RAW } from "./paths.ts";
const AGENT = { "User-Agent": "pelagic-asset-fetch" };

function token(): string {
	const env = existsSync(".env") ? readFileSync(".env", "utf8") : "";
	const match = /^SKETCHFAB_TOKEN=(.+)$/m.exec(env);
	const value = (process.env.SKETCHFAB_TOKEN ?? match?.[1] ?? "").trim().replace(/^"|"$/g, "");
	if (!value) throw new Error("Put SKETCHFAB_TOKEN=... in .env to download Sketchfab models.");
	return value;
}

async function json(url: string, headers: Record<string, string> = {}): Promise<any> {
	// Sketchfab rate-limits downloads: wait and retry when it says so.
	for (let attempt = 0; ; attempt++) {
		const res = await fetch(url, { headers: { ...AGENT, ...headers } });
		if (res.status === 429 && attempt < 8) {
			const wait = Number(res.headers.get("retry-after")) || 30 * (attempt + 1);
			console.log(`  rate limited, waiting ${wait} s`);
			await new Promise((resolve) => setTimeout(resolve, wait * 1000));
			continue;
		}
		if (!res.ok) throw new Error(`${res.status} for ${url}`);
		return res.json();
	}
}

async function save(url: string, file: string, headers: Record<string, string> = {}): Promise<number> {
	const res = await fetch(url, { headers: { ...AGENT, ...headers } });
	if (!res.ok) throw new Error(`${res.status} for ${url}`);
	const bytes = Buffer.from(await res.arrayBuffer());
	mkdirSync(dirname(file), { recursive: true });
	writeFileSync(file, bytes);
	return bytes.length;
}

/** Poly Haven glTF: the .gltf plus its buffers and textures, keeping their relative paths. */
async function polyHaven(slug: string, res: string, dir: string): Promise<number> {
	const info = await json(`https://api.polyhaven.com/info/${slug}`);
	if (!info?.name) throw new Error(`Unknown Poly Haven asset ${slug}`);
	const files = await json(`https://api.polyhaven.com/files/${slug}`);
	const gltf = files.gltf[res]?.gltf ?? files.gltf["1k"].gltf;
	let total = await save(gltf.url, join(dir, "model.gltf"));
	for (const [path, file] of Object.entries<any>(gltf.include ?? {})) total += await save(file.url, join(dir, path));
	return total;
}

async function sketchfab(uid: string, dir: string, auth: string): Promise<number> {
	const model = await json(`https://api.sketchfab.com/v3/models/${uid}`);
	const licence = model.license?.slug ?? model.license?.label ?? "";
	if (!/cc0/i.test(licence)) throw new Error(`${model.name} (${uid}) is licensed "${licence}", not CC0`);
	const links = await json(`https://api.sketchfab.com/v3/models/${uid}/download`, { Authorization: `Token ${auth}` });
	const glb = links.glb?.url;
	if (!glb) throw new Error(`${model.name} has no glb download`);
	writeFileSync(join(dir, "source.json"), JSON.stringify({ name: model.name, author: model.user?.displayName, licence: model.license?.label, url: model.viewerUrl }, null, "\t"));
	return save(glb, join(dir, "model.glb"));
}

/** Poly Haven texture: the colour (diffuse) map as JPG at 2k. */
async function texture(slug: string, dir: string): Promise<number> {
	const files = await json(`https://api.polyhaven.com/files/${slug}`);
	const diffuse = files.Diffuse?.["2k"]?.jpg ?? files.Diffuse?.["1k"]?.jpg;
	if (!diffuse) throw new Error(`No diffuse map for ${slug}`);
	let total = await save(diffuse.url, join(dir, "diffuse.jpg"));
	const normal = files.nor_gl?.["2k"]?.jpg;
	if (normal) total += await save(normal.url, join(dir, "normal.jpg"));
	return total;
}

const only = process.argv.slice(2);
let auth: string | undefined;
for (const asset of MODELS) {
	if (only.length && !only.includes(asset.id)) continue;
	const dir = join(RAW, asset.id);
	if (existsSync(join(dir, asset.source.site === "polyhaven" ? "model.gltf" : "model.glb"))) continue;
	mkdirSync(dir, { recursive: true });
	const bytes =
		asset.source.site === "polyhaven"
			? await polyHaven(asset.source.slug, asset.source.res, dir)
			: await sketchfab(asset.source.uid, dir, (auth ??= token()));
	console.log(`${asset.id.padEnd(18)} ${(bytes / 1e6).toFixed(1)} MB  ${asset.title}`);
}
for (const asset of TEXTURES) {
	if (only.length && !only.includes(asset.id)) continue;
	const dir = join(RAW, `tex-${asset.id}`);
	if (existsSync(join(dir, "diffuse.jpg"))) continue;
	const bytes = await texture(asset.slug, dir);
	console.log(`tex-${asset.id.padEnd(14)} ${(bytes / 1e6).toFixed(1)} MB  ${asset.title}`);
}
console.log("All assets present.");
