import { lookFor } from "./looks.ts";
import type { Look } from "./looks.ts";
import { OceanWorld } from "./ocean-world.ts";
import { encodePngAsync } from "./png.ts";
import type { Random } from "./random.ts";
import { renderKey, TILE } from "./raster/render.ts";
import type { KeyCache } from "./raster/render.ts";
import type { OceanSettings } from "../settings.ts";
import { DEFAULT_SETTINGS } from "../settings.ts";

/** Something that can show an image: a Stream Deck key in the plugin, a stub in tests. */
export type TileTarget = {
	setImage(image: string): Promise<void>;
};

type Tile = {
	column: number;
	row: number;
	target: TileTarget;
	/** The last pixels sent, to skip keys whose picture hasn't changed. */
	last: Buffer | undefined;
	sending: boolean;
	/** Hold-to-exit progress shown over the ocean, 0..1. */
	overlay: number;
	cache: KeyCache;
};

/** Key image size in pixels for a Stream Deck device type; 72 unless known otherwise. */
export function keyResolution(deviceType: number | undefined): number {
	switch (deviceType) {
		case 1: // Mini
			return 80;
		case 2: // XL
			return 96;
		case 7: // Stream Deck +
			return 120;
		default:
			return 72;
	}
}

export type SceneOptions = {
	columns: number;
	rows: number;
	/** Key image size in pixels (see keyResolution). */
	resolution?: number;
	settings?: OceanSettings;
	rand?: Random;
	onError?: (error: unknown) => void;
	/** Called every STATS_INTERVAL_MS while images are being sent, for diagnosing lag. */
	onStats?: (stats: RenderStats) => void;
};

export type RenderStats = {
	/** Key images sent per second. */
	imagesPerSecond: number;
	/** Per second, keys whose new image was skipped because the previous one was still being sent. */
	skippedPerSecond: number;
	/** Average image size in bytes. */
	averageBytes: number;
	/** Average milliseconds to draw one frame of every key. */
	renderMs: number;
	/** Frames drawn per second. */
	fps: number;
};

const STATS_INTERVAL_MS = 10_000;
const PHYSICS_DT = 1 / 60;
/** After a stall (e.g. PC sleep), don't try to catch up more than this. */
const MAX_CATCH_UP = 0.25;
/**
 * Drawing may use at most this share of the time between frames. On a slow PC a big deck
 * then runs at a lower frame rate instead of taking over the processor.
 */
const RENDER_SHARE = 0.75;
/** Frame costs during the first moments after starting aren't counted (the code is warming up). */
const WARM_UP_MS = 1500;

/**
 * One deck's ocean: a world spanning every key, and the keys that show it. Runs its loop
 * only while at least one tile is visible.
 */
export class Scene {
	readonly world: OceanWorld;
	readonly columns: number;
	readonly rows: number;
	readonly resolution: number;

	private readonly tiles = new Map<string, Tile>();
	private look: Look;
	private lightRays: boolean;
	private caustics: boolean;
	private sky: boolean;
	private renderInterval: number;
	private readonly onError: (error: unknown) => void;

	private timer: ReturnType<typeof setInterval> | undefined;
	private lastTick = 0;
	private lastRender = 0;
	private accumulator = 0;

	private readonly onStats: ((stats: RenderStats) => void) | undefined;
	private statsStart = 0;
	private sent = 0;
	private skipped = 0;
	private bytes = 0;
	private renderTime = 0;
	private frames = 0;
	/** Smoothed time one frame takes to draw, ms. */
	private frameCost = 0;
	/** When the loop last started, ms (performance.now). */
	private startedAt = 0;
	private decorSeen = -1;
	private lookSeen: Look | undefined;
	/** Keys added since the last frame; their first frame builds scenery. */
	private tilesChanged = 0;

	/** Hook run before each physics step, used to apply audio-driven waves. */
	beforeStep: ((world: OceanWorld, dt: number) => void) | undefined;

	constructor(options: SceneOptions) {
		this.columns = options.columns;
		this.rows = options.rows;
		this.resolution = options.resolution ?? 72;
		const settings = options.settings ?? DEFAULT_SETTINGS;
		this.onError = options.onError ?? (() => {});
		this.onStats = options.onStats;
		this.world = new OceanWorld(this.columns * TILE, this.rows * TILE, settings, options.rand ?? Math.random);
		this.look = lookOf(settings);
		this.lightRays = settings.lightRays;
		this.caustics = settings.caustics;
		this.sky = settings.sky;
		this.renderInterval = 1000 / settings.fps;
	}

	get tileCount(): number {
		return this.tiles.size;
	}

	/** True while any key's image is still being encoded or sent. */
	get busy(): boolean {
		for (const tile of this.tiles.values()) if (tile.sending) return true;
		return false;
	}

	addTile(id: string, column: number, row: number, target: TileTarget): void {
		this.tiles.set(id, { column, row, target, last: undefined, sending: false, overlay: 0, cache: {} });
		this.tilesChanged++;
		this.start();
	}

	/** Shows hold-to-exit progress (0..1) on one key; 0 hides it. */
	setOverlay(id: string, progress: number): void {
		const tile = this.tiles.get(id);
		if (tile) tile.overlay = Math.round(Math.max(0, Math.min(1, progress)) * 20) / 20;
	}

	removeTile(id: string): void {
		this.tiles.delete(id);
		if (this.tiles.size === 0) this.stop();
	}

	/** Applies new settings. Only what changed is rebuilt; the water fills or drains smoothly. */
	configure(settings: OceanSettings): void {
		this.world.configure(settings);
		this.look = lookOf(settings);
		this.lightRays = settings.lightRays;
		this.caustics = settings.caustics;
		this.sky = settings.sky;
		this.renderInterval = 1000 / settings.fps;
	}

	/** Blasts the water at a pressed key: underwater it bursts right there, otherwise the surface below erupts. */
	poke(column: number, row: number): void {
		this.world.blast((column + 0.5) * TILE, (row + 0.5) * TILE, this.world.settings.pressSplash);
	}

	/** Advances physics by real elapsed time and pushes changed keys. Public for tests. */
	tick(now: number): void {
		const elapsed = Math.max(0, Math.min((now - this.lastTick) / 1000, MAX_CATCH_UP));
		this.lastTick = now;
		this.accumulator += elapsed;
		while (this.accumulator >= PHYSICS_DT) {
			this.beforeStep?.(this.world, PHYSICS_DT);
			this.world.step(PHYSICS_DT);
			this.accumulator -= PHYSICS_DT;
		}

		const interval = Math.max(this.renderInterval, this.frameCost / RENDER_SHARE);
		if (now - this.lastRender >= interval) {
			// Keep to a steady schedule rather than restarting it from now: the loop ticks
			// every 16.7 ms, so restarting would round 25 fps down to 20.
			this.lastRender = Math.max(this.lastRender + interval, now - interval);
			const started = performance.now();
			this.render();
			const cost = performance.now() - started;
			// Frames that rebuilt scenery (first frame, new settings) are one-offs: don't let
			// them slow the frame rate down afterwards.
			const rebuilt = this.decorSeen !== this.world.decorVersion || this.lookSeen !== this.look;
			this.decorSeen = this.world.decorVersion;
			this.lookSeen = this.look;
			// Nor the first moments after starting, while the code warms up. After that, a
			// slower frame counts a little and a faster one a lot, so one slow frame can't hold
			// the frame rate down for seconds.
			const warm = now - this.startedAt > WARM_UP_MS;
			if (!rebuilt && this.tilesChanged === 0 && warm) {
				if (this.frameCost === 0) this.frameCost = cost;
				else this.frameCost = cost < this.frameCost ? this.frameCost * 0.4 + cost * 0.6 : this.frameCost * 0.85 + cost * 0.15;
			}
			this.tilesChanged = 0;
			this.renderTime += cost;
			this.frames++;
		}

		if (now - this.statsStart >= STATS_INTERVAL_MS) {
			const seconds = (now - this.statsStart) / 1000;
			if (this.sent > 0 && this.statsStart > 0) {
				this.onStats?.({
					imagesPerSecond: Math.round((this.sent / seconds) * 10) / 10,
					skippedPerSecond: Math.round((this.skipped / seconds) * 10) / 10,
					averageBytes: Math.round(this.bytes / this.sent),
					renderMs: Math.round((this.renderTime / Math.max(1, this.frames)) * 10) / 10,
					fps: Math.round((this.frames / seconds) * 10) / 10,
				});
			}
			this.statsStart = now;
			this.sent = this.skipped = this.bytes = this.renderTime = this.frames = 0;
		}
	}

	stop(): void {
		if (this.timer) clearInterval(this.timer);
		this.timer = undefined;
	}

	private start(): void {
		if (this.timer) return;
		this.lastTick = performance.now();
		this.startedAt = this.lastTick;
		this.lastRender = 0;
		this.accumulator = 0;
		this.timer = setInterval(() => this.tick(performance.now()), 1000 / 60);
	}

	private render(): void {
		for (const tile of this.tiles.values()) {
			// If the previous image for this key hasn't been accepted yet, skip a frame
			// rather than queueing up a backlog.
			if (tile.sending) {
				this.skipped++;
				continue;
			}
			const res = this.resolution;
			const options = { lightRays: this.lightRays, caustics: this.caustics, sky: this.sky, overlay: tile.overlay };
			const pixels = renderKey(this.world, tile.column, tile.row, res, this.look, options, tile.cache);
			if (tile.cache.unchanged && tile.last) continue;
			if (tile.last && tile.last.equals(pixels)) continue;
			tile.last = Buffer.from(pixels);
			tile.sending = true;
			// Compression runs on the threadpool; the next frame can be drawn meanwhile.
			encodePngAsync(res, res, tile.last)
				.then((png) => {
					const image = `data:image/png;base64,${png.toString("base64")}`;
					this.sent++;
					this.bytes += image.length;
					return tile.target.setImage(image);
				})
				.catch(this.onError)
				.finally(() => (tile.sending = false));
		}
	}
}

function lookOf(s: OceanSettings): Look {
	return lookFor(s.theme, { water: s.customWater, sand: s.customSand, plant: s.customPlant });
}
