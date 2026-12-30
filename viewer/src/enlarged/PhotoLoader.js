export class PhotoLoader {
	#wait;
	#cache = new Map();
	#cancel;

	constructor(wait) {
		this.#wait = wait;
	}

	#image(item, priority) {
		let image = this.#cache.get(item.url);
		if (!image) {
			image = new Image();
			image.alt = item.name;
			image.fetchPriority = priority;
			image.src = item.url;
			this.#cache.set(item.url, image);
		}
		return image;
	}

	async load(item, adjacent) {
		this.#cancel?.();
		const keep = new Set([item, ...adjacent].map(entry => entry.url));
		for (const [url, image] of this.#cache) {
			if (!keep.has(url)) {
				image.removeAttribute('src');
				this.#cache.delete(url);
			}
		}
		const image = this.#image(item, 'high');
		image.alt = item.name;
		for (const neighbour of adjacent) this.#image(neighbour, 'low');

		let finish;
		const delay = setTimeout(() => { finish = this.#wait.begin(); }, 200);
		const timeout = setTimeout(() => image.removeAttribute('src'), 30000);
		const cancel = () => {
			clearTimeout(delay);
			clearTimeout(timeout);
			finish?.();
		};
		this.#cancel = cancel;
		try {
			await image.decode();
			return this.#cancel === cancel ? image : null;
		} catch (error) {
			if (this.#cancel !== cancel) return null;
			this.#cache.delete(item.url);
			throw error;
		} finally {
			cancel();
			if (this.#cancel === cancel) this.#cancel = null;
		}
	}

	clear() {
		this.#cancel?.();
		this.#cancel = null;
		for (const image of this.#cache.values()) {
			if (!image.complete) image.removeAttribute('src');
		}
		this.#cache.clear();
	}
}
