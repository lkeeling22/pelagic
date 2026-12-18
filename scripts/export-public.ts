/**
 * Copies the public version of Pelagic into ../pelagic (its own public git repo): the code,
 * settings panel, icons, profiles and the listing's pages. Never the licensed art in
 * assets/ (the packs forbid redistributing it), the style references, the iteration
 * history or the internal publishing notes.
 *
 *   node scripts/export-public.ts [target folder]
 */
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const target = resolve(process.argv[2] ?? join(root, "..", "pelagic"));

/** Files and folders copied as they are. */
const KEEP = [
	"src",
	"scripts",
	"CREDITS.md",
	"package.json",
	"package-lock.json",
	"rollup.config.mjs",
	"tsconfig.json",
	"com.reform.pelagic.sdPlugin/manifest.json",
	"com.reform.pelagic.sdPlugin/imgs",
	"com.reform.pelagic.sdPlugin/profiles",
	"com.reform.pelagic.sdPlugin/ui",
];
/** The listing's pages, moved to the top of the public repo. */
const PAGES = ["privacy-policy.md", "legal.md", "setup-guide.md"];

mkdirSync(target, { recursive: true });
// Start clean, but keep the public repo's own git folder and README.
for (const name of readdirSync(target)) if (name !== ".git" && name !== "README.md") rmSync(join(target, name), { recursive: true, force: true });
for (const path of KEEP) cpSync(join(root, path), join(target, path), { recursive: true });
for (const page of PAGES) cpSync(join(root, "marketplace", "pages", page), join(target, page));

writeFileSync(
	join(target, ".gitignore"),
	`node_modules/
*.sdPlugin/bin
*.sdPlugin/logs
*.streamDeckPlugin
dist/
.env
.env.*
# The art is licensed and may not be redistributed: never commit it here.
com.reform.pelagic.sdPlugin/assets/
`,
);
const pkg = JSON.parse(readFileSync(join(target, "package.json"), "utf8"));
pkg.name = "pelagic";
writeFileSync(join(target, "package.json"), JSON.stringify(pkg, null, 4) + "\n");
if (!existsSync(join(target, "README.md"))) console.warn("No README.md in the public folder yet.");
console.log(`Exported to ${target}`);
