import type { Random } from "./random.ts";
import type { Water } from "./water.ts";

/** What plants and creatures can see of the tank around them. */
export type Env = {
	readonly width: number;
	readonly height: number;
	readonly water: Water;
	/** Seconds since the tank was created. */
	readonly time: number;
	readonly rand: Random;
	/** World y of the top of the sand at x. */
	seabedY(x: number): number;
};
