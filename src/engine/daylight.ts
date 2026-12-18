/**
 * Time of day: where the sun or moon is and how the sky, light and water look. The clock
 * mode follows the PC's own time; the cycle mode runs through a whole day in a few minutes;
 * the others hold one moment.
 */
export type TimeOfDay = "clock" | "cycle" | "sunrise" | "day" | "sunset" | "night";
export const TIMES_OF_DAY: readonly TimeOfDay[] = ["clock", "cycle", "sunrise", "day", "sunset", "night"];

/** Fixed moments, as a fraction of the day from midnight. */
const FIXED: Record<Exclude<TimeOfDay, "clock" | "cycle">, number> = {
	sunrise: 0.272,
	day: 0.46,
	sunset: 0.728,
	night: 0.96,
};

/**
 * The moment shown, as a fraction of a day from midnight (0.25 sunrise, 0.5 noon, 0.75
 * sunset). seconds: time since the ocean started, for the cycle. now: the PC clock.
 */
export function dayPhase(mode: TimeOfDay, cycleMinutes: number, seconds: number, now: Date = new Date()): number {
	if (mode === "clock") return (now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds()) / 86400;
	// Start the cycle mid-morning so the first look is a sunny one.
	if (mode === "cycle") return (0.36 + seconds / (cycleMinutes * 60)) % 1;
	return FIXED[mode];
}

export type Daylight = {
	/** Sun height above the horizon, -1..1 (sine of its elevation). */
	sun: number;
	/** Sun across the sky, 0 (rising, left) .. 1 (setting, right). */
	sunAcross: number;
	/** Moon height and position, the same way. */
	moon: number;
	moonAcross: number;
	/** 0 full day .. 1 deep night. */
	night: number;
	/** 0 .. 1: how golden the light is (low sun at dawn or dusk). */
	golden: number;
	/** Dawn (true) or dusk colours while golden. */
	morning: boolean;
};

export function daylight(phase: number): Daylight {
	const sun = Math.sin(2 * Math.PI * (phase - 0.25));
	const sunAcross = (((phase - 0.25) % 1) + 1) % 1 / 0.5;
	const moonPhase = (phase + 0.5) % 1;
	const moon = Math.sin(2 * Math.PI * (moonPhase - 0.25));
	const moonAcross = (((moonPhase - 0.25) % 1) + 1) % 1 / 0.5;
	// Night falls as the sun sinks a little below the horizon (civil twilight).
	const night = smooth(0.12, -0.2, sun);
	const golden = Math.max(0, 1 - Math.abs(sun - 0.06) / 0.3) * (1 - night * 0.6);
	return { sun, sunAcross, moon, moonAcross, night, golden, morning: phase < 0.5 };
}

function smooth(edge0: number, edge1: number, x: number): number {
	const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
	return t * t * (3 - 2 * t);
}
