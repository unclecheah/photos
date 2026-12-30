import { albumColumns, albumCounts, justifiedLayout, mediaHeading } from './layout.js';
import { ThumbnailLoader } from './ThumbnailLoader.js';
import './gallery.css';

function element(tag, className, text) {
	const node = document.createElement(tag);
	if (className) node.className = className;
	if (text) node.textContent = text;
	return node;
}

function icon(name) {
	const symbol = element('i', 'bi bi-' + name);
	symbol.setAttribute('aria-hidden', 'true');
	return symbol;
}

function albumCard(item) {
	const tile = element('div', 'thumbnail cover');
	const image = new Image();
	image.alt = '';
	const caption = element(item.href ? 'a' : 'button', 'caption');
	caption.dataset.folder = item.path;
	if (item.href) caption.href = item.href;
	const title = element('strong');
	const label = element('span', '', item.name);
	label.title = item.name;
	title.append(icon('folder2'), label);
	caption.append(title, element('small', '', albumCounts(item)));
	tile.append(image, caption);
	return tile;
}

function mediaCard(item) {
	const tile = element('div', 'thumbnail media');
	const image = new Image(item.width, item.height);
	image.alt = item.type === 'photo' ? '' : item.name;
	tile.append(image);
	if (item.type === 'photo') {
		const open = element(item.href ? 'a' : 'button', 'open-photo');
		if (item.href) open.href = item.href;
		open.dataset.photo = item.name;
		open.setAttribute('aria-label', 'Open ' + item.name);
		open.setAttribute('aria-haspopup', 'dialog');
		tile.append(open);
	} else {
		tile.tabIndex = 0;
		const badge = element('span', 'video-badge');
		badge.append(icon('play-fill'), element('span', 'visually-hidden', 'Video'));
		tile.append(badge);
	}
	tile.append(element('span', 'filename', item.name));
	return tile;
}

export class Gallery {
	#loader = new ThumbnailLoader();
	#observer;
	#layout;
	#albums;
	#grid;
	#items;
	#width = 0;
	#boxes = [];
	#gridStart = 0;
	#headerHeight = 0;

	constructor(root, { albums, media }, layout) {
		this.#layout = layout;
		this.#items = media;
		root.replaceChildren();
		if (albums.length) {
			this.#albums = this.#section(root, 'Albums', 'albums', albums, albumCard);
		}
		if (media.length) {
			this.#grid = this.#section(root, mediaHeading(media), 'media-grid', media, mediaCard);
			this.#grid.style.setProperty('--row-height', layout.rowHeight + 'px');
		}
		this.#resize(root.getBoundingClientRect().width);
		this.#observer = new ResizeObserver(([entry]) => this.#resize(entry.contentRect.width));
		this.#observer.observe(root);
	}

	#section(root, title, className, items, makeCard) {
		const list = element('div', className);
		for (const item of items) {
			const card = makeCard(item);
			list.append(card);
			this.#loader.watch(card, item);
		}
		root.append(element(root.childElementCount ? 'h2' : 'h1', '', title), list);
		return list;
	}

	#resize(width) {
		if (width <= 0 || width === this.#width) return;
		this.#width = width;
		// Read the old positions before changing column counts. The header can
		// obscure a row and the album section itself changes height on resize.
		const visibleY = window.scrollY + this.#headerHeight - this.#gridStart;
		const anchor = visibleY > 0
			? this.#boxes.findIndex(box => box.y + this.#layout.rowHeight > visibleY)
			: -1;
		const offset = anchor >= 0 ? visibleY - this.#boxes[anchor].y : 0;

		if (this.#albums) {
			this.#albums.style.setProperty('--columns', albumColumns(width, this.#layout, this.#albums.childElementCount));
		}
		if (!this.#grid) return;
		const { boxes, height } = justifiedLayout(this.#items, width, this.#layout);
		this.#boxes = boxes;
		this.#grid.style.height = height + 'px';
		for (const [index, box] of boxes.entries()) {
			const style = this.#grid.children[index].style;
			style.left = box.x + 'px';
			style.top = box.y + 'px';
			style.width = box.width + 'px';
		}
		this.#gridStart = this.#grid.getBoundingClientRect().top + window.scrollY;
		this.#headerHeight = document.querySelector('header').getBoundingClientRect().height;
		if (anchor >= 0) {
			const top = this.#gridStart + boxes[anchor].y + offset - this.#headerHeight;
			window.scrollTo({ top, behavior: 'instant' });
		}
	}

	dispose() {
		this.#observer.disconnect();
		this.#loader.dispose();
	}

	photoButton(name) {
		const index = this.#items.findIndex(item => item.name === name);
		return this.#grid?.children[index]?.querySelector('.open-photo');
	}
}
