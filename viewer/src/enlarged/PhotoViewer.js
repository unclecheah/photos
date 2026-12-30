import { PhotoGestures } from './PhotoGestures.js';
import { PhotoLoader } from './PhotoLoader.js';
import { neighbour } from './sequence.js';
import './photo-viewer.css';

export class PhotoViewer {
	#dialog = document.getElementById('photo-viewer');
	#stage = this.#dialog.querySelector('.photo-stage');
	#error = this.#dialog.querySelector('.photo-error');
	#zoomBar = this.#dialog.querySelector('.photo-zoom');
	#buttons = Object.fromEntries([...this.#dialog.querySelectorAll('button')].map(button => [button.dataset.action, button]));
	#gestures;
	#loader;
	#wrap;
	#photos;
	#index;
	#origin;
	#onChange;
	#idle;
	#fullscreen = false;
	#notice = this.#dialog.querySelector('.fullscreen-notice');
	#noticeTimer;

	constructor({ navigation, zoom }, wait, onChange, onClose) {
		this.#wrap = navigation.wraparound;
		this.#onChange = onChange;
		this.#loader = new PhotoLoader(wait);
		this.#gestures = new PhotoGestures(this.#stage, zoom, direction => this.#step(direction), scale => {
			this.#buttons.out.disabled = scale === 1;
			this.#buttons.in.disabled = scale >= zoom.max;
			this.#buttons.reset.querySelector('span').textContent = Math.round(scale * 100) + '%';
		});

		const actions = {
			previous: () => this.#step(-1),
			next: () => this.#step(1),
			in: () => this.#gestures.zoom(zoom.step),
			out: () => this.#gestures.zoom(1 / zoom.step),
			reset: () => this.#gestures.reset(),
			fullscreen: () => this.#toggleFullscreen(),
			retry: () => this.#display(),
			close: onClose
		};
		for (const [name, button] of Object.entries(this.#buttons)) button.addEventListener('click', actions[name]);
		this.#buttons.fullscreen.hidden = !document.fullscreenEnabled || !document.documentElement.requestFullscreen;
		document.addEventListener('fullscreenchange', () => this.#syncFullscreen());
		this.#dialog.addEventListener('cancel', event => {
			event.preventDefault();
			onClose();
		});

		const keys = { ArrowLeft: 'previous', ArrowRight: 'next', '+': 'in', '=': 'in', '-': 'out', '0': 'reset', Escape: 'close' };
		document.addEventListener('keydown', event => {
			if (!this.open || event.altKey || event.metaKey || event.ctrlKey) return;
			this.#reveal();
			const key = keys[event.key];
			if (!key) return;
			event.preventDefault();
			if (key !== 'close' || !event.repeat) actions[key]();
		});
		for (const event of ['pointermove', 'pointerdown', 'focusin', 'wheel']) {
			this.#dialog.addEventListener(event, () => this.#reveal());
		}
	}

	get open() {
		return this.#dialog.open;
	}

	show(photos, index, origin) {
		this.#photos = photos;
		this.#index = index;
		this.#origin = origin;
		if (!this.open) {
			const scrollbar = window.innerWidth - document.documentElement.clientWidth;
			document.documentElement.style.setProperty('--scrollbar-width', scrollbar + 'px');
			this.#dialog.showModal();
			this.#syncFullscreen();
		}
		void this.#display();
	}

	async close() {
		if (!this.open) return;
		clearTimeout(this.#idle);
		clearTimeout(this.#noticeTimer);
		this.#notice.hidden = true;
		this.#loader.clear();
		this.#gestures.setImage(null);
		if (this.#fullscreen && document.fullscreenElement) void this.#toggleFullscreen();
		this.#dialog.close();
		document.documentElement.style.removeProperty('--scrollbar-width');
		this.#origin?.focus({ preventScroll: true });
		this.#origin = this.#photos = null;
		await Promise.allSettled(this.#dialog.getAnimations().map(animation => animation.finished));
		if (!this.open) this.#stage.replaceChildren();
	}

	#reveal() {
		this.#dialog.classList.remove('idle');
		clearTimeout(this.#idle);
		this.#idle = setTimeout(() => {
			if (this.#error.hidden) this.#dialog.classList.add('idle');
		}, 3000);
	}

	#neighbour(direction) {
		return neighbour(this.#index, direction, this.#photos.length, this.#wrap);
	}

	#step(direction) {
		if (!this.open) return;
		const next = this.#neighbour(direction);
		if (next === null) return;
		this.#index = next;
		this.#onChange(this.#photos[next].name);
		void this.#display();
	}

	async #display() {
		this.#reveal();
		const photo = this.#photos[this.#index];
		const previous = this.#neighbour(-1);
		const next = this.#neighbour(1);
		this.#buttons.previous.hidden = this.#buttons.next.hidden = this.#photos.length === 1;
		this.#buttons.previous.disabled = previous === null;
		this.#buttons.next.disabled = next === null;
		this.#dialog.querySelector('.photo-position').textContent = (this.#index + 1) + ' / ' + this.#photos.length;
		const label = this.#dialog.querySelector('.photo-name');
		label.title = label.textContent = photo.name;
		this.#stage.replaceChildren();
		this.#gestures.setImage(null);
		this.#error.hidden = true;
		this.#zoomBar.hidden = true;

		const adjacent = [previous, next].filter(i => i !== null).map(i => this.#photos[i]);
		try {
			const image = await this.#loader.load(photo, adjacent);
			if (!image) return;
			this.#stage.replaceChildren(image);
			this.#gestures.setImage(image);
			this.#zoomBar.hidden = false;
		} catch {
			this.#error.hidden = false;
		}
		this.#reveal();
	}

	async #toggleFullscreen() {
		try {
			if (document.fullscreenElement) await document.exitFullscreen();
			else {
				this.#fullscreen = true;
				await document.documentElement.requestFullscreen();
			}
		} catch {
			this.#fullscreen = false;
			this.#notice.hidden = false;
			clearTimeout(this.#noticeTimer);
			this.#noticeTimer = setTimeout(() => { this.#notice.hidden = true; }, 3000);
		}
	}

	#syncFullscreen() {
		const active = Boolean(document.fullscreenElement);
		if (!active) this.#fullscreen = false;
		const button = this.#buttons.fullscreen;
		button.title = active ? 'Exit fullscreen' : 'Fullscreen';
		button.setAttribute('aria-label', button.title);
		button.firstElementChild.className = active ? 'bi bi-fullscreen-exit' : 'bi bi-fullscreen';
	}
}
