const clamp = (value, limit) => Math.max(-limit, Math.min(limit, value));

// Viewport coordinates relative to the centre of the fitted image.
export class PhotoTransform {
	scale = 1;
	x = 0;
	y = 0;
	#max;
	#width;
	#height;
	#photoWidth;
	#photoHeight;

	constructor(max) {
		this.#max = max;
	}

	resize(width, height, photoWidth, photoHeight) {
		if (!width || !height || !photoWidth || !photoHeight) return;
		// Match the stage's scale-down fit. Only manual zoom can enlarge a small photo.
		const fit = Math.min(1, width / photoWidth, height / photoHeight);
		const change = this.#photoWidth ? photoWidth * fit / this.#photoWidth : 1;
		this.#width = width;
		this.#height = height;
		this.#photoWidth = photoWidth * fit;
		this.#photoHeight = photoHeight * fit;
		this.#position(this.x * change, this.y * change);
	}

	move(scale, fromX = 0, fromY = 0, toX = fromX, toY = fromY) {
		scale = Math.max(1, Math.min(this.#max, scale));
		const ratio = scale / this.scale;
		this.scale = scale;
		this.#position(toX + (this.x - fromX) * ratio, toY + (this.y - fromY) * ratio);
	}

	#position(x, y) {
		this.x = clamp(x, Math.max(0, (this.#photoWidth * this.scale - this.#width) / 2));
		this.y = clamp(y, Math.max(0, (this.#photoHeight * this.scale - this.#height) / 2));
	}
}

export function swipeDirection(dx, dy) {
	if (Math.abs(dx) < 44 || Math.abs(dx) < Math.abs(dy) * 1.5) return 0;
	return dx < 0 ? 1 : -1;
}

export function gesture(points) {
	const [a, b] = points;
	if (!b) return { x: a.x, y: a.y, distance: 0 };
	return {
		x: (a.x + b.x) / 2,
		y: (a.y + b.y) / 2,
		distance: Math.hypot(a.x - b.x, a.y - b.y)
	};
}
