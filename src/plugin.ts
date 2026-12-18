import { preloadSprites } from "./engine/raster/pixel-sprites.ts";
import streamDeck from "@elgato/streamdeck";

import { OpenPelagic } from "./actions/launcher.ts";
import { OceanTile } from "./actions/ocean-tile.ts";
import { AudioDrive } from "./engine/audio-drive.ts";
import { AudioMeter } from "./engine/audio-meter.ts";
import { AUDIO_METER_SCRIPT } from "./engine/audio-meter-script.ts";
import { AudioReactor } from "./engine/audio-reactor.ts";
import { parseSettings, upgradeSettings } from "./settings.ts";
import type { OceanSettings } from "./settings.ts";

streamDeck.logger.setLevel("info");

// One audio reactor feeds every deck's ocean.
const reactor = new AudioReactor();
const meter = new AudioMeter(AUDIO_METER_SCRIPT, (peak, dt) => reactor.update(peak, dt), streamDeck.logger);

const tiles = new OceanTile();

// Load the sprite art before any deck connects, so its first frames aren't slowed by it.
setTimeout(() => {
	try {
		preloadSprites();
	} catch (error) {
		streamDeck.logger.warn(`Preloading art failed: ${error}`);
	}
}, 0);
const drives: AudioDrive[] = [];

function configureDrive(drive: AudioDrive, s: OceanSettings): void {
	drive.enabled = s.audio;
	drive.sensitivity = s.sensitivity;
	drive.splash = s.audioSplash;
	drive.chop = s.chop;
}

tiles.onSceneCreated = (scene) => {
	const drive = new AudioDrive(reactor, Math.random);
	configureDrive(drive, tiles.settings);
	drives.push(drive);
	scene.beforeStep = (world, dt) => drive.apply(world, dt);
};

let meterOn = false;

/** Only listen to audio while some ocean is on screen and audio reaction is on. */
function updateMeter(): void {
	const want = tiles.settings.audio && [...tiles.scenes.values()].some((s) => s.tileCount > 0);
	if (want === meterOn) return;
	meterOn = want;
	if (want) {
		reactor.reset();
		meter.start();
	}
	else meter.stop();
	streamDeck.logger.info(`Audio meter ${want ? "started" : "stopped"}`);
}

/** Applies global settings from the settings panel to every ocean. */
function applySettings(raw: unknown): void {
	const settings = parseSettings(raw);
	tiles.applySettings(settings);
	for (const drive of drives) configureDrive(drive, settings);
	updateMeter();
	streamDeck.logger.info(`Settings: ${JSON.stringify(settings)}`);
}
streamDeck.settings.onDidReceiveGlobalSettings((ev) => applySettings(ev.settings));
tiles.onActiveChanged = () => updateMeter();

process.on("exit", () => meter.stop());

streamDeck.actions.registerAction(tiles);
streamDeck.actions.registerAction(new OpenPelagic());
streamDeck
	.connect()
	.then(async () => {
		const saved = await streamDeck.settings.getGlobalSettings();
		// Saved from an older version: take on the new defaults once, and save that.
		const upgraded = upgradeSettings(saved);
		if (upgraded) {
			await streamDeck.settings.setGlobalSettings(upgraded as Parameters<typeof streamDeck.settings.setGlobalSettings>[0]);
			streamDeck.logger.info(`Settings upgraded to version ${upgraded.settingsVersion}`);
		}
		applySettings(upgraded ?? saved);
	})
	.catch((error) => streamDeck.logger.error(`Startup failed: ${error}`));
