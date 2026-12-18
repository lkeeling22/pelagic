import { homedir } from "node:os";
import { join } from "node:path";

/**
 * Where raw downloaded scans live. They're large, so they stay out of git and out of the
 * OneDrive-synced project folder: %LOCALAPPDATA%/pelagic-assets unless PELAGIC_RAW is set.
 */
export const RAW_DIR = process.env.PELAGIC_RAW ?? join(process.env.LOCALAPPDATA ?? join(homedir(), ".cache"), "pelagic-assets", "raw");

/** Baked images that ship with the plugin. */
export const BAKED_DIR = "com.reform.pelagic.sdPlugin/assets";
