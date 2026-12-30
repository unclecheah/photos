export class Breadcrumbs {
	#path = document.getElementById('path');
	#more = document.createElement('li');
	#toggle = document.createElement('button');
	#panel = document.createElement('div');
	#items = [];

	constructor() {
		this.#more.className = 'overflow-path';
		this.#toggle.type = 'button';
		this.#toggle.innerHTML = '<i class="bi bi-three-dots" aria-hidden="true"></i>';
		this.#toggle.setAttribute('aria-label', 'Show folder path');
		this.#toggle.setAttribute('aria-controls', 'folder-path');
		this.#panel.id = 'folder-path';
		this.#more.append(this.#toggle, this.#panel);
		this.#toggle.addEventListener('click', () => this.#expand(this.#panel.inert));
		this.#more.addEventListener('keydown', event => {
			if (event.key === 'Escape') {
				this.#expand(false);
				this.#toggle.focus();
			}
		});
		for (const name of ['pointerdown', 'focusin']) {
			document.addEventListener(name, event => {
				if (!this.#more.contains(event.target)) this.#expand(false);
			});
		}
		new ResizeObserver(() => this.#fit()).observe(this.#path);
		document.fonts.addEventListener('loadingdone', () => this.#fit());
	}

	#expand(open) {
		this.#panel.inert = !open;
		this.#toggle.setAttribute('aria-expanded', String(open));
	}

	render(crumbs) {
		this.#expand(false);
		this.#path.replaceChildren(this.#more);
		this.#panel.replaceChildren();
		this.#items = crumbs.map(({ name, path, href }, index) => {
			const item = document.createElement('li');
			const current = index === crumbs.length - 1;
			const label = document.createElement(current ? 'span' : href ? 'a' : 'button');
			label.textContent = name;
			label.title = name;
			if (current) label.setAttribute('aria-current', 'page');
			else {
				label.dataset.folder = path;
				if (href) label.href = href;
			}
			if (index) item.innerHTML = '<i class="bi bi-chevron-right" aria-hidden="true"></i>';
			item.append(label);
			this.#path.append(item);
			this.#panel.append(label.cloneNode(true));
			return item;
		});
		this.#fit();
	}

	#fit() {
		this.#more.hidden = true;
		for (const item of this.#items) item.hidden = false;
		const current = this.#items.at(-1);
		const fits = () => !current || (current.scrollWidth <= current.clientWidth
			&& this.#path.scrollWidth <= this.#path.clientWidth);
		if (fits()) {
			this.#expand(false);
			return;
		}
		this.#more.hidden = false;
		for (const item of this.#items.slice(0, -1)) {
			item.hidden = true;
			if (fits()) break;
		}
	}
}
