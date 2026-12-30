import { Gallery } from '../gallery/Gallery.js';
import { Breadcrumbs } from './Breadcrumbs.js';
import { PhotoViewer } from '../enlarged/PhotoViewer.js';
import { readRoute, routeUrl } from './routes.js';

export class FolderBrowser {
	#root = document.getElementById('gallery');
	#crumbs = new Breadcrumbs();
	#gallery;
	#layout;
	#navigation;
	#photos = [];
	#viewer;
	#notice = document.getElementById('media-message');
	#wait;
	#request;
	#positions = new Map();
	#shown;

	constructor(settings, wait) {
		this.#layout = settings.layout;
		this.#navigation = settings.navigation;
		this.#wait = wait;
		this.#viewer = new PhotoViewer(settings, wait, media => {
			history.replaceState({ ...history.state, media }, '', this.#url(this.#shown, media));
		}, () => {
			// Embedded previews share history with their siblings. Close only this frame.
			if (window === window.top) history.back();
			else {
				history.replaceState({ folder: this.#shown }, '', this.#url(this.#shown));
				void this.#viewer.close();
			}
		});
	}

	async start() {
		history.scrollRestoration = 'manual';
		const { folder, media } = readRoute(location, this.#navigation);
		const resumed = media && history.state?.media === media && history.state.folder === folder;
		if (!resumed) history.replaceState({ folder }, '', this.#url(folder));
		window.addEventListener('popstate', event => this.#restore(event.state ?? { folder: '' }));
		document.getElementById('viewer').addEventListener('click', event => {
			const link = event.target.closest('[data-folder], [data-photo]');
			if (!link || event.defaultPrevented) return;
			if (link.href && (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0)) return;
			event.preventDefault();
			if (link.dataset.photo) {
				if (!this.#root.hasAttribute('aria-busy')) this.#open(link.dataset.photo);
				return;
			}
			const path = link.dataset.folder;
			if (path !== history.state?.folder) history.pushState({ folder: path }, '', this.#url(path));
			void this.#show(path);
		});
		await this.#show(folder, true, media, resumed);
	}

	#url(folder, media) {
		return routeUrl(location, this.#navigation, folder, media);
	}

	#restore({ folder, media }) {
		if (folder === this.#shown && !this.#root.hasAttribute('aria-busy')) {
			if (media) this.#open(media, true);
			else void this.#viewer.close();
			return;
		}
		void this.#viewer.close();
		void this.#show(folder, false, media, true);
	}

	#open(media, resumed = false, direct = false) {
		const folder = this.#shown;
		const index = this.#photos.findIndex(photo => photo.name === media);
		if (index < 0) {
			this.#notice.hidden = false;
			history.replaceState({ folder }, '', this.#url(folder));
			return;
		}
		const origin = resumed ? history.state.origin : media;
		const button = this.#gallery.photoButton(origin) ?? this.#gallery.photoButton(media);
		if (direct) {
			const rect = button.getBoundingClientRect();
			window.scrollBy({ top: rect.top + (rect.height - innerHeight) / 2, behavior: 'instant' });
		}
		// Browsing photos replaces this single entry so Back always returns to the grid.
		if (!resumed) {
			const state = { folder, media, origin };
			if (window === window.top) history.pushState(state, '', this.#url(folder, media));
			else history.replaceState(state, '', this.#url(folder, media));
		}
		this.#viewer.show(this.#photos, index, button);
	}

	async #show(folder, initial = false, media, resumed = false) {
		this.#request?.abort();
		const request = new AbortController();
		this.#request = request;
		this.#root.setAttribute('aria-busy', 'true');
		let finish;
		const delay = initial ? null : setTimeout(() => { finish = this.#wait.begin(); }, 200);
		const timeout = setTimeout(() => request.abort(), 30000);
		try {
			const query = new URLSearchParams({ folder });
			const response = await fetch('/api/list.php?' + query, { cache: 'no-store', signal: request.signal });
			if (this.#request !== request) return;
			if (!response.ok) {
				this.#error(folder, response.status === 404);
				return;
			}
			const listing = await response.json();
			if (import.meta.env.DEV && location.search.includes('sample=')) {
				const { scenario } = await import('../sample/scenarios.js');
				scenario(listing, new URLSearchParams(location.search).get('sample'));
			}
			if (this.#request !== request) return;
			this.#clear();
			if (this.#navigation.directFolderLinks) {
				for (const entry of [...listing.breadcrumbs, ...listing.albums]) entry.href = this.#url(entry.path);
			}
			this.#photos = listing.media.filter(item => item.type === 'photo');
			if (this.#navigation.directMediaLinks) {
				for (const item of this.#photos) item.href = this.#url(folder, item.name);
			}
			this.#crumbs.render(listing.breadcrumbs);
			document.title = [...listing.breadcrumbs.map(item => item.name).reverse(), 'Photos', 'unclecheah'].join(' · ');
			if (listing.albums.length || listing.media.length) {
				this.#gallery = new Gallery(this.#root, listing, this.#layout);
			} else {
				this.#root.innerHTML = '<h1>No photos or videos yet</h1>';
			}
			this.#shown = folder;
			window.scrollTo({ top: this.#positions.get(folder) ?? 0, behavior: 'instant' });
			if (media) this.#open(media, resumed, true);
		} catch {
			if (this.#request === request) this.#error(folder, false);
		} finally {
			clearTimeout(delay);
			clearTimeout(timeout);
			await finish?.();
			if (this.#request === request) {
				this.#root.removeAttribute('aria-busy');
				if (!initial && !this.#viewer.open) this.#root.focus({ preventScroll: true });
			}
		}
	}

	#clear() {
		this.#notice.hidden = true;
		this.#photos = [];
		if (this.#shown !== undefined) this.#positions.set(this.#shown, window.scrollY);
		this.#shown = undefined;
		this.#gallery?.dispose();
		this.#gallery = undefined;
		this.#root.replaceChildren();
	}

	#error(folder, missing) {
		this.#clear();
		this.#crumbs.render([]);
		document.title = 'Gallery unavailable · unclecheah';
		this.#root.innerHTML = `
			<section role="alert">
				<h1></h1>
				<button class="btn btn-sm btn-secondary" type="button">Try again</button>
				<a class="ms-3 text-decoration-underline" href="/" data-folder="">Gallery home</a>
			</section>`;
		this.#root.querySelector('h1').textContent = missing
			? 'This folder is unavailable' : 'Unable to load the gallery';
		this.#root.querySelector('button').addEventListener('click', () => this.#show(folder));
		window.scrollTo({ top: 0, behavior: 'instant' });
	}
}
