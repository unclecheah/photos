import $ from 'jquery';
import './sample.css';

// Static compositions for design review. No filesystem or media API is involved.
const covers = [
	{ name: 'Himeji', tile: 2, detail: '12 photos' },
	{ name: 'Kyoto', tile: 0, detail: '24 photos · 2 videos' },
	{ name: 'Nara', tile: 3, detail: '16 photos' },
	{ name: 'Osaka', tile: 1, detail: '18 photos · 1 video' }
];
const photos = [
	'Mount Fuji across the lake', 'Ramen', 'Fushimi Inari gates', 'Spring train',
	'Cherry blossom walk', 'Koi pond', 'Bamboo forest', 'Kyoto at dusk',
	'Golden Pavilion', 'Shrine by the sea', 'Paper lanterns', 'Torii at sunset'
];
const path = ['Trips', 'Japan'];

function image(tile, description) {
	const picture = $('<span class="sample-image">').css({
		'--column': tile % 4,
		'--row': Math.floor(tile / 4)
	});
	if (description) picture.attr({ role: 'img', 'aria-label': description });
	return picture;
}

function album({ name, tile, detail, href }) {
	const card = href ? $('<a>').attr('href', href) : $('<div>');
	const title = $('<strong>').append('<i class="bi bi-folder2" aria-hidden="true"></i>', name);
	const caption = $('<span class="caption">').append(title, $('<small>').text(detail));
	return card.addClass('cover').append(image(tile), caption);
}

export class SampleGallery {
	constructor() {
		$(window).on('hashchange', () => this.#render());
		this.#render();
	}

	#render() {
		const level = location.hash === '#home' ? 0 : location.hash === '#trips' ? 1 : 2;
		const crumbs = $('#path').empty();
		for (const [index, name] of path.slice(0, level).entries()) {
			const item = $('<li>');
			if (index) item.append('<i class="bi bi-chevron-right" aria-hidden="true"></i>');
			if (index === level - 1) item.attr('aria-current', 'page').append(name);
			else item.append($('<a href="#trips">').text(name));
			crumbs.append(item);
		}

		const gallery = $('#gallery').empty();
		const albums = $('<div class="sample-albums">');
		gallery.append('<h1>Albums</h1>', albums);
		if (level < 2) {
			albums.append(album({
				name: path[level], tile: level ? 0 : 4,
				detail: level ? '4 albums · 82 photos · 3 videos' : '1 album · 82 photos · 3 videos',
				href: level ? '#japan' : '#trips'
			}));
		} else {
			for (const cover of covers) albums.append(album(cover));
			const grid = $('<div class="sample-photos">');
			for (const [index, label] of photos.entries()) {
				grid.append($('<div class="photo">').append(image(index + 4, label)));
			}
			gallery.append('<h2>Photos</h2>', grid);
		}
		window.scrollTo(0, 0);
	}
}
