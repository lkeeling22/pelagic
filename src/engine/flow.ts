/**
 * The water's own motion below the surface: a coarse 2D grid of velocities, solved as an
 * incompressible fluid (stable fluids: advect, swirl, project). Above the surface is air,
 * where the pressure is zero, so water pushed by an underwater burst has nowhere to go but
 * up and out through the surface; the walls and the sand are solid. Bursts, rising bubbles
 * and swimming animals stir it, and it carries plants, bubbles and fish along, leaving
 * swirls that turn slowly and fade.
 */
/** Seconds a burst's gas pocket keeps swelling, roughly. */
const BURST_TIME = 0.12;

export class Flow {
	readonly width: number;
	readonly height: number;
	/** World px per cell. */
	readonly cell: number;
	readonly nx: number;
	readonly ny: number;
	/** Velocity at each cell centre, px/s (y grows downward). */
	readonly u: Float32Array;
	readonly v: Float32Array;
	/** 0 water, 1 air, 2 solid. */
	readonly kind: Uint8Array;
	private readonly u0: Float32Array;
	private readonly v0: Float32Array;
	private readonly p: Float32Array;
	private readonly div: Float32Array;
	private readonly curl: Float32Array;
	/** Water appearing per second per px² (a swelling gas pocket), fading away. */
	private readonly src: Float32Array;
	/** True while anything is moving; a still grid skips its solve. */
	private active = false;

	/** Fraction of motion lost per second. */
	damping = 0.8;
	/** How strongly small swirls are kept spinning (vorticity confinement). */
	swirl = 9;

	constructor(width: number, height: number, cell = 6) {
		this.width = width;
		this.height = height;
		this.cell = cell;
		this.nx = Math.ceil(width / cell);
		this.ny = Math.ceil(height / cell);
		const n = this.nx * this.ny;
		this.u = new Float32Array(n);
		this.v = new Float32Array(n);
		this.u0 = new Float32Array(n);
		this.v0 = new Float32Array(n);
		this.p = new Float32Array(n + 1);
		this.div = new Float32Array(n);
		this.curl = new Float32Array(n);
		this.src = new Float32Array(n);
		this.kind = new Uint8Array(n);
	}

	/** Water velocity at (x, y), bilinear between cell centres. */
	velocity(x: number, y: number): [number, number] {
		if (!this.active) return [0, 0];
		return [this.sample(this.u, x, y), this.sample(this.v, x, y)];
	}

	/** Adds velocity (vx, vy) px/s around (x, y), fading out over `radius`. */
	push(x: number, y: number, vx: number, vy: number, radius: number): void {
		this.splat(x, y, radius, (dx, dy, w, i) => {
			this.u[i] += vx * w;
			this.v[i] += vy * w;
			void dx;
			void dy;
		});
	}

	/**
	 * An explosion at (x, y): a pocket of gas swells there for a moment, shoving `area` px²
	 * of water out of its way. Water can't be squeezed, so it moves outward and, finding
	 * the sand and the walls solid, up through the surface.
	 */
	burst(x: number, y: number, area: number, radius: number): void {
		const core = Math.max(this.cell * 1.5, radius * 0.35);
		let total = 0;
		this.splat(x, y, core, (_dx, _dy, w) => (total += w));
		if (total === 0) return;
		// Spread over the cells of the core, released over about BURST_TIME seconds.
		const rate = area / (total * this.cell * this.cell * BURST_TIME);
		this.splat(x, y, core, (_dx, _dy, w, i) => (this.src[i] += rate * w));
	}

	/**
	 * Advances the flow by dt. surfaceY and floorY give the water's top and the sand's top
	 * at any x, which set which cells are water.
	 */
	step(dt: number, surfaceY: (x: number) => number, floorY: (x: number) => number): void {
		if (!this.active) return;
		const { nx, ny, cell, kind } = this;
		for (let i = 0; i < nx; i++) {
			const x = (i + 0.5) * cell;
			const top = surfaceY(x);
			const floor = floorY(x);
			for (let j = 0; j < ny; j++) {
				const y = (j + 0.5) * cell;
				kind[j * nx + i] = y < top ? 1 : y > floor + cell ? 2 : 0;
			}
		}
		this.advect(dt);
		this.confine(dt);
		const keep = Math.exp(-this.damping * dt);
		let peak = 0;
		for (let k = 0; k < this.u.length; k++) {
			if (kind[k] !== 0) {
				// Air carries no water motion; solid cells hold none.
				this.u[k] = this.v[k] = 0;
				continue;
			}
			this.u[k] *= keep;
			this.v[k] *= keep;
			peak = Math.max(peak, Math.abs(this.u[k]) + Math.abs(this.v[k]));
		}
		this.project();
		const fade = Math.exp(-dt / BURST_TIME);
		let swelling = false;
		for (let k = 0; k < this.src.length; k++) {
			if (this.src[k] === 0) continue;
			this.src[k] = this.src[k] < 0.05 ? 0 : this.src[k] * fade;
			swelling = true;
		}
		if (peak < 1.5 && !swelling) {
			this.u.fill(0);
			this.v.fill(0);
			this.active = false;
		}
	}

	/**
	 * Vertical speed of the water just under the surface at x, px/s, positive downward.
	 * Upward water lifts the surface there.
	 */
	surfaceSpeed(x: number, surfaceY: number): number {
		if (!this.active) return 0;
		return this.sample(this.v, x, surfaceY + this.cell * 0.75);
	}

	/**
	 * Hands a share of the vertical motion just under the surface at x over to the surface
	 * itself (which then rises and falls back under gravity), and returns that speed, px/s,
	 * positive downward.
	 */
	takeSurface(x: number, surfaceY: number, share: number): number {
		if (!this.active) return 0;
		const { nx, ny, cell } = this;
		const i = Math.max(0, Math.min(nx - 1, Math.floor(x / cell)));
		let j = Math.max(0, Math.floor(surfaceY / cell));
		while (j < ny && this.kind[j * nx + i] !== 0) j++;
		if (j >= ny) return 0;
		const k = j * nx + i;
		const w = this.v[k] * share;
		this.v[k] -= w;
		if (j + 1 < ny && this.kind[k + nx] === 0) {
			const w2 = this.v[k + nx] * share * 0.5;
			this.v[k + nx] -= w2;
			return w + w2;
		}
		return w;
	}

	/** True while the water is moving at all. */
	get moving(): boolean {
		return this.active;
	}

	private splat(x: number, y: number, radius: number, fn: (dx: number, dy: number, w: number, i: number) => void): void {
		const { nx, ny, cell } = this;
		const i0 = Math.max(0, Math.floor((x - radius) / cell));
		const i1 = Math.min(nx - 1, Math.floor((x + radius) / cell));
		const j0 = Math.max(0, Math.floor((y - radius) / cell));
		const j1 = Math.min(ny - 1, Math.floor((y + radius) / cell));
		for (let j = j0; j <= j1; j++) {
			for (let i = i0; i <= i1; i++) {
				const dx = (i + 0.5) * cell - x;
				const dy = (j + 0.5) * cell - y;
				const q = (dx * dx + dy * dy) / (radius * radius);
				if (q >= 1) continue;
				const w = (1 - q) * (1 - q);
				fn(dx, dy, w, j * nx + i);
				this.active = true;
			}
		}
	}

	private sample(field: Float32Array, x: number, y: number): number {
		const { nx, ny, cell } = this;
		const fx = Math.max(0, Math.min(nx - 1.001, x / cell - 0.5));
		const fy = Math.max(0, Math.min(ny - 1.001, y / cell - 0.5));
		const i = fx | 0;
		const j = fy | 0;
		const tx = fx - i;
		const ty = fy - j;
		const k = j * nx + i;
		const a = field[k] + (field[k + 1] - field[k]) * tx;
		const b = field[k + nx] + (field[k + nx + 1] - field[k + nx]) * tx;
		return a + (b - a) * ty;
	}

	/** Semi-Lagrangian advection: each cell takes the velocity from where its water came from. */
	private advect(dt: number): void {
		const { nx, ny, cell, u, v, u0, v0 } = this;
		u0.set(u);
		v0.set(v);
		for (let j = 0; j < ny; j++) {
			for (let i = 0; i < nx; i++) {
				const k = j * nx + i;
				if (this.kind[k] !== 0) continue;
				const x = (i + 0.5) * cell - u0[k] * dt;
				const y = (j + 0.5) * cell - v0[k] * dt;
				u[k] = this.sample(u0, x, y);
				v[k] = this.sample(v0, x, y);
			}
		}
	}

	/** Vorticity confinement: puts back the small swirls that a coarse grid smears out. */
	private confine(dt: number): void {
		const { nx, ny, cell, u, v, curl } = this;
		for (let j = 1; j < ny - 1; j++) {
			for (let i = 1; i < nx - 1; i++) {
				const k = j * nx + i;
				curl[k] = (v[k + 1] - v[k - 1] - (u[k + nx] - u[k - nx])) / (2 * cell);
			}
		}
		const eps = this.swirl * cell;
		for (let j = 2; j < ny - 2; j++) {
			for (let i = 2; i < nx - 2; i++) {
				const k = j * nx + i;
				if (this.kind[k] !== 0) continue;
				const gx = (Math.abs(curl[k + 1]) - Math.abs(curl[k - 1])) / (2 * cell);
				const gy = (Math.abs(curl[k + nx]) - Math.abs(curl[k - nx])) / (2 * cell);
				const len = Math.hypot(gx, gy) + 1e-5;
				// Only real swirls are kept spinning, so the water can come to rest.
				if (Math.abs(curl[k]) < 0.6) continue;
				u[k] += eps * (gy / len) * curl[k] * dt;
				v[k] -= eps * (gx / len) * curl[k] * dt;
			}
		}
	}

	/**
	 * Makes the flow incompressible: solves for the pressure that removes all divergence
	 * (zero in air, mirrored at walls and sand) by over-relaxed Gauss-Seidel, then subtracts
	 * its gradient.
	 */
	private project(): void {
		const { nx, ny, cell, u, v, p, div, kind } = this;
		const n = nx * ny;
		// The four neighbours of each water cell, as indices into p: air points at a slot
		// that is always zero, a wall or the sand at the cell itself.
		const nb = (this.nbr ??= new Int32Array(n * 4));
		const cells = (this.wet ??= new Int32Array(n));
		let count = 0;
		const ZERO = n;
		const link = (i: number, j: number, k: number) => {
			if (i < 0 || j < 0 || i >= nx || j >= ny) return k;
			const kk = j * nx + i;
			return kind[kk] === 1 ? ZERO : kind[kk] === 2 ? k : kk;
		};
		for (let j = 0; j < ny; j++) {
			for (let i = 0; i < nx; i++) {
				const k = j * nx + i;
				p[k] = 0;
				if (kind[k] !== 0) continue;
				cells[count++] = k;
				const l = link(i - 1, j, k);
				const r = link(i + 1, j, k);
				const t = link(i, j - 1, k);
				const b = link(i, j + 1, k);
				nb[k * 4] = l;
				nb[k * 4 + 1] = r;
				nb[k * 4 + 2] = t;
				nb[k * 4 + 3] = b;
				const ul = l === ZERO ? u[k] : l === k ? 0 : u[l];
				const ur = r === ZERO ? u[k] : r === k ? 0 : u[r];
				const vt = t === ZERO ? v[k] : t === k ? 0 : v[t];
				const vb = b === ZERO ? v[k] : b === k ? 0 : v[b];
				div[k] = (ur - ul + vb - vt) * 0.5 * cell - this.src[k] * cell * cell;
			}
		}
		p[ZERO] = 0;
		const omega = 1.7;
		for (let iter = 0; iter < 16; iter++) {
			for (let c = 0; c < count; c++) {
				const k = cells[c];
				const o = k * 4;
				const next = (p[nb[o]] + p[nb[o + 1]] + p[nb[o + 2]] + p[nb[o + 3]] - div[k]) * 0.25;
				p[k] += (next - p[k]) * omega;
			}
		}
		const g = 1 / (2 * cell);
		for (let c = 0; c < count; c++) {
			const k = cells[c];
			const o = k * 4;
			u[k] -= (p[nb[o + 1]] - p[nb[o]]) * g;
			v[k] -= (p[nb[o + 3]] - p[nb[o + 2]]) * g;
		}
	}

	private nbr: Int32Array | undefined;
	private wet: Int32Array | undefined;
}
