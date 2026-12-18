import type { AudioReactor } from "./audio-reactor.ts";
import type { OceanWorld } from "./ocean-world.ts";
import type { Random } from "./random.ts";

export type DriveOptions = {
	/** Multiplies the audio level before it is used. Raise it if loud music barely moves the water. */
	sensitivity?: number;
	/** Multiplies the size of beat splashes. */
	splash?: number;
	/** Whether steady loudness roughens the surface. */
	chop?: boolean;
};

/**
 * Makes one ocean react to the shared audio reactor: beats drop splashes onto the surface
 * (the biggest also rock the whole tank), and steady loudness keeps the surface choppy.
 */
export class AudioDrive {
	private readonly reactor: AudioReactor;
	private readonly rand: Random;
	private seenOnsets: number;
	/** Seconds until another beat may move the water: a fast drum roll is one heave, not a storm. */
	private rest = 0;
	enabled = true;
	sensitivity: number;
	splash: number;
	chop: boolean;

	constructor(reactor: AudioReactor, rand: Random, options: DriveOptions = {}) {
		this.reactor = reactor;
		this.rand = rand;
		this.seenOnsets = reactor.onsets;
		this.sensitivity = options.sensitivity ?? 1.3;
		this.splash = options.splash ?? 1;
		this.chop = options.chop ?? true;
	}

	/** Call before each physics step. */
	apply(world: OceanWorld, dt: number): void {
		this.rest = Math.max(0, this.rest - dt);
		if (this.reactor.onsets !== this.seenOnsets) {
			this.seenOnsets = this.reactor.onsets;
			if (!this.enabled || this.rest > 0) return;
			this.rest = 0.45;
			const level = Math.min(1, this.reactor.onsetLevel * this.sensitivity);
			const strength = this.splash * (0.15 + Math.pow(level, 1.4));
			// A beat heaves the sea in a broad swell, with no spray: splashes are for key presses.
			// The fish are used to the music: beats don't scare them.
			const x = (0.08 + 0.84 * this.rand()) * world.width;
			world.water.swell(x, strength);
			if (level > 0.9) world.water.slosh(0.3 * this.splash * level);
		}
		if (this.enabled && this.chop) world.water.chop(Math.min(1, this.reactor.level * this.sensitivity), dt);
	}
}
