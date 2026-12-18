import streamDeck, { action, SingletonAction } from "@elgato/streamdeck";
import type { KeyDownEvent, KeyUpEvent, WillAppearEvent, WillDisappearEvent } from "@elgato/streamdeck";

import { HoldTracker } from "../engine/hold.ts";
import { keyResolution, Scene } from "../engine/scene.ts";
import { EXIT_PAGE, profileFor } from "../profile.ts";
import { DEFAULT_SETTINGS } from "../settings.ts";
import type { OceanSettings } from "../settings.ts";

/** Used when the device doesn't report its size. Stream Deck MK.2 is 5 × 3. */
const FALLBACK_SIZE = { columns: 5, rows: 3 };

/** Holding any tile this long (ms) leaves the ocean. */
const HOLD_MS = 500;

/**
 * One key-sized tile of the ocean. Every tile on a device shares one world, so filling a
 * whole page with this action turns the deck into a single tank.
 */
@action({ UUID: "com.reform.pelagic.tile" })
export class OceanTile extends SingletonAction {
	/** One scene per Stream Deck device. */
	readonly scenes = new Map<string, Scene>();

	/** Runs for every new scene; used to hook up audio. */
	onSceneCreated: ((scene: Scene) => void) | undefined;

	/** Runs with true when the first tile appears on any device, and false when the last one goes. */
	onActiveChanged: ((active: boolean) => void) | undefined;

	private active = false;

	/** Current global settings; new scenes are created with these. */
	settings: OceanSettings = DEFAULT_SETTINGS;

	private readonly hold = new HoldTracker(HOLD_MS, 150);
	/** Device of each held key. */
	private readonly heldDevice = new Map<string, string>();
	/** Device type (SDK DeviceType) of each held key. */
	private readonly heldDeviceType = new Map<string, number>();
	private holdTimer: ReturnType<typeof setInterval> | undefined;

	override onWillAppear(ev: WillAppearEvent): void {
		if (!ev.action.isKey()) return;
		const coordinates = ev.action.coordinates;
		if (!coordinates) return; // Inside a multi-action; there is no key to draw on.

		const scene = this.sceneFor(ev.action.device.id, ev.action.device.size, ev.action.device.type);
		const key = ev.action;
		scene.addTile(key.id, coordinates.column, coordinates.row, {
			setImage: (image) => key.setImage(image),
		});
		this.updateActive();
	}

	override onWillDisappear(ev: WillDisappearEvent): void {
		this.releaseKey(ev.action.id);
		this.scenes.get(ev.action.device.id)?.removeTile(ev.action.id);
		this.updateActive();
	}

	private updateActive(): void {
		const active = [...this.scenes.values()].some((scene) => scene.tileCount > 0);
		if (active === this.active) return;
		this.active = active;
		this.onActiveChanged?.(active);
	}

	/** A tap splashes right away; keeping the key held for HOLD_MS opens the exit menu. */
	override onKeyDown(ev: KeyDownEvent): void {
		const coordinates = ev.action.coordinates;
		if (!coordinates) return;
		const deviceId = ev.action.device.id;
		this.scenes.get(deviceId)?.poke(coordinates.column, coordinates.row);

		this.hold.press(ev.action.id, performance.now());
		this.heldDevice.set(ev.action.id, deviceId);
		this.heldDeviceType.set(ev.action.id, ev.action.device.type);
		this.holdTimer ??= setInterval(() => this.checkHolds(), 30);
	}

	override onKeyUp(ev: KeyUpEvent): void {
		this.releaseKey(ev.action.id);
	}

	private checkHolds(): void {
		const now = performance.now();
		for (const key of this.hold.keys()) {
			this.scenes.get(this.heldDevice.get(key)!)?.setOverlay(key, this.hold.progress(key, now));
		}
		for (const key of this.hold.takeCompleted(now)) {
			const deviceId = this.heldDevice.get(key)!;
			const profile = profileFor(this.heldDeviceType.get(key) ?? -1);
			if (!profile) {
				streamDeck.logger.warn(`Hold on key ${key}: no bundled Pelagic profile for this deck`);
				continue;
			}
			streamDeck.logger.info(`Hold on key ${key}: opening the exit menu of ${profile.name}`);
			// Plugins can't open the user's own profiles, and Stream Deck rejects "previous
			// profile", so open the exit menu page of our profile. Its built-in Switch Profile
			// key goes wherever the user points it.
			streamDeck.profiles
				.switchToProfile(deviceId, profile.name, EXIT_PAGE)
				.catch((error) => streamDeck.logger.warn(`Profile switch failed: ${error}`));
		}
	}

	private releaseKey(key: string): void {
		this.hold.release(key);
		const deviceId = this.heldDevice.get(key);
		if (deviceId) this.scenes.get(deviceId)?.setOverlay(key, 0);
		this.heldDevice.delete(key);
		this.heldDeviceType.delete(key);
		if (!this.hold.anyHeld && this.holdTimer) {
			clearInterval(this.holdTimer);
			this.holdTimer = undefined;
		}
	}

	/** Applies new global settings to every ocean. */
	applySettings(next: OceanSettings): void {
		this.settings = next;
		for (const scene of this.scenes.values()) scene.configure(next);
	}

	private sceneFor(deviceId: string, size: { columns: number; rows: number } | undefined, deviceType: number | undefined): Scene {
		let scene = this.scenes.get(deviceId);
		if (!scene) {
			const { columns, rows } = size && size.columns > 0 && size.rows > 0 ? size : FALLBACK_SIZE;
			scene = new Scene({
				columns,
				rows,
				resolution: keyResolution(deviceType),
				settings: this.settings,
				onError: (error) => streamDeck.logger.warn(`setImage failed: ${error}`),
				onStats: (s) =>
					streamDeck.logger.info(
						`Render: ${s.imagesPerSecond} images/s, ${s.skippedPerSecond} skipped/s (key still busy), ${s.averageBytes} bytes each, ${s.renderMs} ms per frame at ${s.fps} fps`,
					),
			});
			this.scenes.set(deviceId, scene);
			streamDeck.logger.info(`Created ${columns}×${rows} ocean at ${keyResolution(deviceType)} px per key for device ${deviceId}`);
			this.onSceneCreated?.(scene);
		}
		return scene;
	}
}
