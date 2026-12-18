export type ReactorOptions = {
	/** Peaks below this are treated as silence (hiss, idle system noise). */
	gate?: number;
	/** Envelope rise time constant, seconds. */
	attack?: number;
	/** Envelope fall time constant, seconds. */
	release?: number;
	/** Time constant of the slow running average that onsets are measured against, seconds. */
	averageTime?: number;
	/** An onset needs the envelope above average × ratio + margin. */
	onsetRatio?: number;
	onsetMargin?: number;
	/** Minimum seconds between onsets. */
	cooldown?: number;
};

/**
 * Turns raw peak-meter samples into a smooth loudness `level` plus discrete onsets
 * (sudden jumps in loudness, such as beats), which trigger explosions.
 */
/** How long the reactor listens after starting before it reports beats, seconds. */
const SETTLE_TIME = 1.5;

export class AudioReactor {
	/** Smoothed loudness, 0..1. */
	level = 0;
	/** Slow running average of `level`. */
	average = 0;
	/** Increments on every onset; consumers compare it with the last value they saw. */
	onsets = 0;
	/** `level` at the most recent onset. */
	onsetLevel = 0;

	private readonly gate: number;
	private readonly attack: number;
	private readonly release: number;
	private readonly averageTime: number;
	private readonly onsetRatio: number;
	private readonly onsetMargin: number;
	private readonly cooldown: number;
	private cooldownLeft = 0;
	/** Seconds left of listening before beats count, after the meter (re)starts. */
	private settleLeft = SETTLE_TIME;

	constructor(options: ReactorOptions = {}) {
		this.gate = options.gate ?? 0.02;
		this.attack = options.attack ?? 0.03;
		this.release = options.release ?? 0.3;
		this.averageTime = options.averageTime ?? 0.6;
		this.onsetRatio = options.onsetRatio ?? 1.25;
		this.onsetMargin = options.onsetMargin ?? 0.04;
		this.cooldown = options.cooldown ?? 0.15;
	}

	/** Feeds one peak sample (0..1) taken `dt` seconds after the previous one. */
	/**
	 * Starts listening afresh (the meter has just started): levels are followed at once,
	 * and no beats are reported until the average has caught up. Otherwise music that is
	 * already playing reads as one huge beat the moment a deck connects.
	 */
	reset(): void {
		this.level = 0;
		this.average = 0;
		this.cooldownLeft = 0;
		this.settleLeft = SETTLE_TIME;
	}

	update(peak: number, dt: number): void {
		// The first readings after a pause (or a stall) are taken as a fresh start.
		dt = Math.min(Math.max(0, dt), 0.25);
		const x = Number.isFinite(peak) && peak >= this.gate ? Math.min(peak, 1) : 0;
		if (this.settleLeft > 0) {
			this.settleLeft -= dt;
			// Follow the music quickly and quietly while settling.
			const k = 1 - Math.exp(-dt / 0.15);
			this.level += (x - this.level) * k;
			this.average += (this.level - this.average) * k;
			return;
		}
		const tau = x > this.level ? this.attack : this.release;
		this.level += (x - this.level) * (1 - Math.exp(-dt / tau));
		this.average += (this.level - this.average) * (1 - Math.exp(-dt / this.averageTime));

		this.cooldownLeft -= dt;
		if (this.cooldownLeft <= 0 && this.level >= this.gate && this.level > this.average * this.onsetRatio + this.onsetMargin) {
			this.onsets++;
			this.onsetLevel = this.level;
			this.cooldownLeft = this.cooldown;
		}
	}
}
