import streamDeck, { action, SingletonAction } from "@elgato/streamdeck";
import type { KeyDownEvent } from "@elgato/streamdeck";

import { OCEAN_PAGE, profileFor } from "../profile.ts";

/**
 * Opens the ocean page of the bundled Pelagic profile for this deck. Put it on a normal
 * profile to get into the ocean; the exit menu page also has one to get back in.
 */
@action({ UUID: "com.reform.pelagic.open" })
export class OpenPelagic extends SingletonAction {
	override async onKeyDown(ev: KeyDownEvent): Promise<void> {
		const profile = profileFor(ev.action.device.type);
		if (!profile) {
			streamDeck.logger.warn(`No bundled Pelagic profile for device type ${ev.action.device.type}`);
			await ev.action.showAlert();
			return;
		}
		try {
			await streamDeck.profiles.switchToProfile(ev.action.device.id, profile.name, OCEAN_PAGE);
		} catch (error) {
			streamDeck.logger.warn(`Couldn't open ${profile.name}: ${error}`);
			await ev.action.showAlert();
		}
	}
}
