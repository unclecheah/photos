import { PhotoTransform, gesture, swipeDirection } from './PhotoTransform.js';

export class PhotoGestures {
	#stage;
	#image;
	#transform;
	#zoom;
	#navigate;
	#update;
	#points = new Map();
	#start;
	#tap;

	constructor(stage, zoom, navigate, update) {
		this.#stage = stage;
		this.#zoom = zoom;
		this.#navigate = navigate;
		this.#update = update;
		new ResizeObserver(() => this.#resize()).observe(stage);
		stage.addEventListener('wheel', event => {
			event.preventDefault();
			const factor = event.deltaMode === 0 ? .002 : .08;
			this.zoom(Math.exp(-event.deltaY * factor), this.#point(event));
		}, { passive: false });
		stage.addEventListener('dblclick', event => {
			if (event.pointerType !== 'touch' && !event.sourceCapabilities?.firesTouchEvents) {
				this.#toggle(this.#point(event));
			}
		});
		stage.addEventListener('pointerdown', event => this.#down(event));
		stage.addEventListener('pointermove', event => this.#move(event));
		for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
			stage.addEventListener(name, event => this.#up(event));
		}
	}

	setImage(image) {
		this.#image = image;
		this.#points.clear();
		this.#start = this.#tap = null;
		this.#transform = new PhotoTransform(this.#zoom.max);
		this.#stage.classList.remove('zoomed');
		this.#resize();
	}

	#resize() {
		if (!this.#image) return;
		this.#transform.resize(this.#stage.clientWidth, this.#stage.clientHeight,
			this.#image.naturalWidth, this.#image.naturalHeight);
		this.#draw();
	}

	#draw() {
		const { x, y, scale } = this.#transform;
		this.#image.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
		this.#stage.classList.toggle('zoomed', scale > 1);
		this.#update(scale);
	}

	#point(event) {
		const rect = this.#stage.getBoundingClientRect();
		return { x: event.clientX - rect.left - rect.width / 2, y: event.clientY - rect.top - rect.height / 2 };
	}

	#down(event) {
		if (event.button !== 0 || this.#points.size >= 2) return;
		this.#stage.setPointerCapture(event.pointerId);
		const point = this.#point(event);
		this.#points.set(event.pointerId, point);
		this.#start = this.#points.size === 1 ? { ...point, fit: this.#transform.scale === 1 } : null;
		if (!this.#start) this.#tap = null;
	}

	#move(event) {
		if (!this.#points.has(event.pointerId)) return;
		const before = gesture(this.#points.values());
		this.#points.set(event.pointerId, this.#point(event));
		if (!this.#image || (this.#points.size === 1 && this.#transform.scale === 1)) return;
		const after = gesture(this.#points.values());
		const ratio = before.distance ? after.distance / before.distance : 1;
		this.#transform.move(this.#transform.scale * ratio, before.x, before.y, after.x, after.y);
		this.#draw();
	}

	#up(event) {
		if (!this.#points.delete(event.pointerId)) return;
		const start = this.#start;
		this.#start = null;
		if (!start || event.type !== 'pointerup') return;
		const point = this.#point(event);
		const dx = point.x - start.x;
		const dy = point.y - start.y;
		const direction = swipeDirection(dx, dy);
		if (start.fit && direction && this.#transform.scale === 1) this.#navigate(direction);
		if (event.pointerType !== 'touch' || Math.hypot(dx, dy) > 10) return;
		const last = this.#tap;
		if (last && event.timeStamp - last.time < 320 && Math.hypot(point.x - last.x, point.y - last.y) < 30) {
			this.#toggle(point);
			this.#tap = null;
		} else this.#tap = { ...point, time: event.timeStamp };
	}

	#toggle(point) {
		if (!this.#image) return;
		if (this.#transform.scale > 1) this.reset();
		else this.zoom(2, point);
	}

	zoom(factor, { x = 0, y = 0 } = {}) {
		if (!this.#image) return;
		this.#transform.move(this.#transform.scale * factor, x, y);
		this.#draw();
	}

	reset() {
		if (!this.#image) return;
		this.#transform.move(1);
		this.#draw();
	}
}
