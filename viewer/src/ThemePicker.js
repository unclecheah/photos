import $ from 'jquery';
import { paletteKeys } from './settings.js';

const storageKey = 'unclecheah.photos.theme';

export class ThemePicker {
	#button = $('#theme-button');
	#panel = $('#theme-picker');

	constructor({ themes, defaultTheme }) {
		let preferred;
		try {
			preferred = localStorage.getItem(storageKey);
		} catch {
			// Theme selection still works when storage is disabled.
		}

		for (const theme of themes) this.#addChoice(theme);
		this.#apply(themes.find(theme => theme.id === preferred)
			?? themes.find(theme => theme.id === defaultTheme));

		this.#button.on('click', () => this.#toggle(this.#panel.is('[inert]')));
		const container = this.#button.parent()[0];
		$(document).on('pointerdown focusin', event => {
			if (!container.contains(event.target)) this.#toggle(false);
		});
		$(container).on('keydown', event => {
			if (event.key === 'Escape') this.#close();
		});
	}

	#addChoice(theme) {
		const choice = $('<button type="button" class="choice">').attr('data-theme', theme.id);
		const swatch = $('<span class="swatch" aria-hidden="true">');
		for (const key of ['background', 'surface', 'accent']) {
			swatch.append($('<span>').css('background-color', theme[key]));
		}
		choice.append(swatch, $('<span>').text(theme.name), '<i class="bi bi-check-lg" aria-hidden="true"></i>');
		choice.on('click', () => {
			this.#apply(theme);
			this.#close();
			try {
				localStorage.setItem(storageKey, theme.id);
			} catch {
				// The current page keeps the selection.
			}
		});
		this.#panel.find('.choices').append(choice);
	}

	#apply(theme) {
		const root = document.documentElement;
		root.dataset.bsTheme = theme.mode;
		for (const key of paletteKeys) root.style.setProperty('--' + key, theme[key]);
		$('meta[name="theme-color"]').attr('content', theme.background);
		this.#panel.find('.choice').each((_, button) => {
			button.setAttribute('aria-pressed', String(button.dataset.theme === theme.id));
		});
		this.#button.attr('aria-label', 'Choose theme, current theme ' + theme.name);
	}

	#toggle(open) {
		this.#button.attr('aria-expanded', String(open));
		this.#panel[0].inert = !open;
		if (open) this.#panel.find('[aria-pressed="true"]')[0].focus();
	}

	#close() {
		this.#toggle(false);
		this.#button.trigger('focus');
	}
}
