import { escape } from './Report.js';

const roots = { originals: 'Originals', photos: 'Published media', thumbnails: 'Thumbnails' };
const fields = {
	'photo.longEdge': 'Photo long edge (px)', 'photo.quality': 'JPEG quality (%)',
	'thumbnail.longEdge': 'Thumbnail long edge (px)', 'thumbnail.quality': 'WebP quality (%)',
	'video.height': 'Video height (px)', 'video.posterPercent': 'Poster position (%)'
};

export class Settings {
	constructor(config) {
		this.config = config;
	}

	summary() {
		const { paths, processing, sample } = this.config;
		const { photo, video, thumbnail } = processing;
		return `<section class="panel folders">
			<div class="heading"><h2>Collection folders</h2><a href="#settings" aria-label="Edit settings"><i class="bi bi-gear"></i></a></div>
			${Object.entries(roots).map(([key, label]) => `<div class="file">
				<i class="bi bi-folder2"></i><div><strong>${label}</strong><small>${escape(sample ? 'sample/' + key : paths[key] || 'Choose a folder')}</small></div></div>`).join('')}
			<div class="profiles"><h2>Output settings</h2>
				<p>JPEG photos <strong>${numberPx(photo.longEdge)} · ${photo.quality}%</strong></p>
				<p>WebP thumbnails <strong>${numberPx(thumbnail.longEdge)} · ${thumbnail.quality}%</strong></p>
				<p>MP4 videos <strong>${video.height}p</strong></p>
			</div>
		</section>`;
	}

	render() {
		const { sample, paths, processing } = this.config;
		return `<form class="panel">
			<h2>Collection folders</h2>
			<p>${sample ? 'The sample collection is active. To switch to your own collection, enter three existing folders.' : 'Use three separate folders outside the project.'}
			The local Viewer reads the two output folders. Originals stay read-only.</p>
			${Object.entries(roots).map(([key, label]) => `<label>${label}
				<input class="form-control" name="paths.${key}" required placeholder="D:/MyPhotos/${key}" value="${sample ? '' : escape(paths[key]).replaceAll('"', '&quot;')}"></label>`).join('')}
			<hr><h2>Output settings</h2><p>Generate applies these limits only to affected outputs. Originals stay unchanged.</p>
			<div class="inputs">${Object.entries(fields).map(([name, label]) => {
				const [group, key] = name.split('.');
				return `<label>${label}<input class="form-control" name="${name}" type="number" required min="${key === 'posterPercent' ? 0 : 1}"
					max="${label.includes('%') ? 100 : 65535}" value="${processing[group][key]}"></label>`;
			}).join('')}</div>
			<button class="btn btn-primary" type="submit">Save settings</button>
		</form>`;
	}

	static values(form) {
		const data = { paths: {}, processing: { photo: {}, thumbnail: {}, video: {} } };
		for (const [name, value] of new FormData(form)) {
			const [group, key] = name.split('.');
			if (group === 'paths') data.paths[key] = value.trim();
			else data.processing[group][key] = Number(value);
		}
		return data;
	}
}

function numberPx(value) {
	return value + ' px';
}
