export class ThumbnailLoader {
	#observer;
	#pending = new Map();
	#nearby = new Set();
	#active = 0;
	#closed = false;
	#viewportHeight = 0;

	constructor() {
		this.#watchViewport();
		window.addEventListener('resize', this.#watchViewport);
	}

	#watchViewport = () => {
		if (this.#viewportHeight === innerHeight && this.#observer) return;
		this.#viewportHeight = innerHeight;
		this.#observer?.disconnect();
		for (const tile of this.#nearby) tile.dataset.state = 'idle';
		this.#nearby.clear();
		this.#observer = new IntersectionObserver(entries => {
			for (const { target, isIntersecting } of entries) {
				if (!this.#pending.has(target)) continue;
				target.dataset.state = isIntersecting ? 'pending' : 'idle';
				if (isIntersecting) this.#nearby.add(target);
				else this.#nearby.delete(target);
			}
			this.#drain();
		}, { rootMargin: innerHeight + 'px 0px' });
		for (const tile of this.#pending.keys()) this.#observer.observe(tile);
	};

	watch(tile, item) {
		tile.dataset.state = 'idle';
		this.#pending.set(tile, item);
		this.#observer.observe(tile);
	}

	#drain() {
		while (!this.#closed && this.#active < 6 && this.#nearby.size) {
			let next;
			let distance = Infinity;
			for (const tile of this.#nearby) {
				const { top, bottom } = tile.getBoundingClientRect();
				const offset = Math.max(0, top - innerHeight, -bottom);
				if (offset < distance) {
					next = tile;
					distance = offset;
				}
				if (offset === 0) break;
			}
			this.#nearby.delete(next);
			this.#observer.unobserve(next);
			const item = this.#pending.get(next);
			this.#pending.delete(next);
			this.#active++;
			void this.#load(next, item);
		}
	}

	async #load(tile, item) {
		const image = tile.querySelector('img');
		try {
			// Test fixtures can supply a delayed or failing first response.
			const url = item.previewSource ? await item.previewSource() : item.thumbnail;
			if (this.#closed) return;
			image.src = url;
			await image.decode();
			if (!this.#closed) tile.dataset.state = 'ready';
		} catch {
			if (this.#closed) return;
			image.removeAttribute('src');
			tile.dataset.state = 'failed';
			const retry = document.createElement('button');
			retry.type = 'button';
			retry.className = 'retry';
			retry.textContent = 'Retry';
			retry.setAttribute('aria-label', 'Retry thumbnail for ' + item.name);
			retry.addEventListener('click', event => {
				event.preventDefault();
				event.stopPropagation();
				retry.remove();
				tile.focus({ preventScroll: true });
				this.watch(tile, item);
			});
			tile.append(retry);
		} finally {
			this.#active--;
			this.#drain();
		}
	}

	dispose() {
		this.#closed = true;
		window.removeEventListener('resize', this.#watchViewport);
		this.#observer.disconnect();
		this.#pending.clear();
		this.#nearby.clear();
	}
}
