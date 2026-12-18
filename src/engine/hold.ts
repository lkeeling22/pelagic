type Press = { downAt: number; fired: boolean };

/**
 * Tracks held keys so a quick tap and a long hold can do different things. Time is passed
 * in (ms), so it can be tested without real timers.
 */
export class HoldTracker {
	readonly holdMs: number;
	readonly feedbackDelayMs: number;
	private readonly presses = new Map<string, Press>();

	/**
	 * @param holdMs How long a key must be held to count as a hold.
	 * @param feedbackDelayMs How long before hold progress starts showing, so taps don't flash it.
	 */
	constructor(holdMs = 500, feedbackDelayMs = 150) {
		this.holdMs = holdMs;
		this.feedbackDelayMs = feedbackDelayMs;
	}

	get anyHeld(): boolean {
		return this.presses.size > 0;
	}

	press(key: string, now: number): void {
		this.presses.set(key, { downAt: now, fired: false });
	}

	/** Forgets the key. Returns true if it had been held long enough to fire. */
	release(key: string): boolean {
		const press = this.presses.get(key);
		this.presses.delete(key);
		return press?.fired ?? false;
	}

	/** 0 until the feedback delay has passed, then rises to 1 when the hold completes. */
	progress(key: string, now: number): number {
		const press = this.presses.get(key);
		if (!press) return 0;
		const held = now - press.downAt;
		if (held < this.feedbackDelayMs) return 0;
		return Math.min(1, (held - this.feedbackDelayMs) / (this.holdMs - this.feedbackDelayMs));
	}

	/** Keys whose hold has just completed. Each key is returned once per press. */
	takeCompleted(now: number): string[] {
		const done: string[] = [];
		for (const [key, press] of this.presses) {
			if (!press.fired && now - press.downAt >= this.holdMs) {
				press.fired = true;
				done.push(key);
			}
		}
		return done;
	}

	/** Keys currently held. */
	keys(): string[] {
		return [...this.presses.keys()];
	}
}
