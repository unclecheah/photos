const imageUrl = item => item.type === 'video' ? item.thumbnail : item.url;

export class PhotoLoader {
	#wait;
	#cache = new Map();
	#cancel;

	constructor(wait) {
		this.#wait = wait;
	}

	#image(item, priority) {
		const url = imageUrl(item);
		let image = this.#cache.get(url);
		if (!image) {
			image = new Image();
			image.alt = item.name;
			image.fetchPriority = priority;
			image.src = url;
			this.#cache.set(url, image);
		}
		return image;
	}

	async load(item, adjacent) {
		this.#cancel?.();
		this.#cancel = null;
		const keep = new Set([item, ...adjacent].map(imageUrl));
		for (const [url, image] of this.#cache) {
			if (!keep.has(url)) {
				image.removeAttribute('src');
				this.#cache.delete(url);
			}
		}
		// Only the active video element requests a stream. Its poster is already
		// assigned by the player, so it doesn't need a blocking image decode.
		const image = item.type === 'video' ? null : this.#image(item, 'high');
		for (const neighbour of adjacent) this.#image(neighbour, 'low');
		if (!image) return null;
		image.alt = item.name;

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
