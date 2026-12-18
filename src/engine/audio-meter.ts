import { spawn, type ChildProcess } from "node:child_process";

export type MeterLogger = {
	info(message: string): void;
	warn(message: string): void;
};

/** Restart delay grows from 1 s to this, so a broken helper doesn't respawn in a hot loop. */
const MAX_BACKOFF_MS = 30_000;
/** If the helper goes quiet this long, report silence so the balls don't stay airborne. */
const STALL_MS = 250;

/**
 * Runs the audio-meter PowerShell script and reports each peak sample. Restarts the script
 * if it exits, and reports silence while it isn't sending anything.
 */
export class AudioMeter {
	private readonly script: string;
	private readonly onSample: (peak: number, dt: number) => void;
	private readonly log: MeterLogger;

	private child: ChildProcess | undefined;
	private running = false;
	private backoffMs = 1000;
	private restartTimer: ReturnType<typeof setTimeout> | undefined;
	private watchdog: ReturnType<typeof setInterval> | undefined;
	private lastSample = 0;
	private startedAt = 0;

	/** @param script PowerShell source of the meter (see audio-meter-script.ts). */
	constructor(script: string, onSample: (peak: number, dt: number) => void, log: MeterLogger) {
		this.script = script;
		this.onSample = onSample;
		this.log = log;
	}

	start(): void {
		if (this.running) return;
		this.running = true;
		this.lastSample = performance.now();
		this.watchdog = setInterval(() => this.checkStall(), 100);
		this.spawnChild();
	}

	stop(): void {
		this.running = false;
		clearTimeout(this.restartTimer);
		clearInterval(this.watchdog);
		this.child?.kill();
		this.child = undefined;
		this.onSample(0, 1);
	}

	private spawnChild(): void {
		this.startedAt = performance.now();
		// -EncodedCommand takes the script as base64 UTF-16LE; execution policy only applies to
		// script files, so no override is needed.
		const encoded = Buffer.from(this.script, "utf16le").toString("base64");
		const child = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-EncodedCommand", encoded], {
			windowsHide: true,
			stdio: ["ignore", "pipe", "pipe"],
		});
		this.child = child;

		let buffer = "";
		child.stdout!.setEncoding("utf8");
		child.stdout!.on("data", (chunk: string) => {
			buffer += chunk;
			let newline: number;
			while ((newline = buffer.indexOf("\n")) >= 0) {
				const peak = parseFloat(buffer.slice(0, newline));
				buffer = buffer.slice(newline + 1);
				if (!Number.isNaN(peak)) this.sample(peak);
			}
		});

		let errors = "";
		child.stderr!.setEncoding("utf8");
		child.stderr!.on("data", (chunk: string) => {
			if (errors.length < 2000) errors += chunk;
		});

		child.on("error", (error) => this.log.warn(`Audio meter failed to start: ${error.message}`));
		child.on("exit", (code) => {
			if (this.child !== child) return;
			this.child = undefined;
			if (!this.running) return;

			// Reset the backoff if it had been running fine for a while.
			if (performance.now() - this.startedAt > 10_000) this.backoffMs = 1000;
			this.log.warn(`Audio meter exited (code ${code}); restarting in ${this.backoffMs / 1000}s. ${errors.trim()}`);
			this.restartTimer = setTimeout(() => this.spawnChild(), this.backoffMs);
			this.backoffMs = Math.min(this.backoffMs * 2, MAX_BACKOFF_MS);
		});
	}

	private sample(peak: number): void {
		const now = performance.now();
		const dt = Math.min(Math.max((now - this.lastSample) / 1000, 0.001), 0.1);
		this.lastSample = now;
		this.onSample(peak, dt);
	}

	private checkStall(): void {
		if (performance.now() - this.lastSample > STALL_MS) this.sample(0);
	}
}
