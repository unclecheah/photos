import $ from 'jquery';
import { escape, number } from './Report.js';

import { maintenanceJobs } from './Maintenance.js';

export const operations = {
	...maintenanceJobs,
	scan: 'Scan', generate: 'Generate', verify: 'Verify',
	check: 'Connection check', build: 'Build Viewer', 'plan-website': 'Website preview', deploy: 'Deploy website',
	'plan-upload': 'Preview uploads', upload: 'Upload', sync: 'Sync', 'verify-remote': 'Verify destination',
	'plan-reconcile': 'Reconciliation preview', reconcile: 'Reconcile destination',
	'rebuild-media': 'Rebuild media', 'rebuild-thumbnail': 'Rebuild thumbnails'
};

export function processing(active, job) {
	const disabled = active ? ' disabled' : '';
	const retry = job?.state === 'failed' && ['generate', 'rebuild-thumbnail', 'rebuild-media', 'verify'].includes(job.operation);
	return `<section class="panel processing">
		<div><h2>Local generation</h2>
		<p>Generate scans originals, updates affected outputs and removes obsolete managed copies. Verify checks files without changing them.</p></div>
		<div class="job-actions">
			<button class="btn btn-primary" data-job="generate"${disabled}><i class="bi bi-play-fill"></i>Generate</button>
			<button class="btn btn-outline-secondary" data-job="verify"${disabled}><i class="bi bi-shield-check"></i> Verify</button>
			${retry ? '<button class="btn btn-outline-secondary" data-job="' + job.operation + '">Retry ' + operations[job.operation].toLowerCase() + '</button>' : ''}
			<form class="rebuild">
				<select class="form-select" aria-label="Rebuild only"${disabled}>
					<option value="rebuild-thumbnail">Thumbnails only</option>
					<option value="rebuild-media">Media only</option>
				</select>
				<button class="btn btn-outline-secondary"${disabled}>Rebuild</button>
			</form>
		</div>
	</section>`;
}

export function summary(report) {
	const c = report.counts;
	if (c.pending === undefined) return '';
	const removed = report.removed ?? [];
	const remaining = (report.obsolete ?? []).filter(entry => !removed.includes(entry));
	const listing = (label, entries) => entries.length ? '<details><summary>' + label + '</summary>'
		+ entries.map(entry => '<small>' + escape(entry) + '</small>').join('') + '</details>' : '';
	return `<div class="output-summary">
		<div>${[['Verified', c.verified], ['Written', c.written], ['Pending', c.pending], ['Issues', c.issues], ['Obsolete', c.obsolete], ['Removed', c.removed]]
			.map(([label, value]) => '<span>' + label + ' <strong>' + number(value) + '</strong></span>').join('')}</div>
		${listing('Removed locally', removed)}${listing('Awaiting cleanup', remaining)}
	</div>`;
}

export function previewLinks(item) {
	return ['media', 'thumbnail'].map(kind => {
		const output = item.outputs?.[kind];
		if (!output?.hash) return '';
		const query = new URLSearchParams({ kind, path: item[kind], hash: output.hash });
		const video = kind === 'media' && item.type === 'video';
		return `<button type="button" class="preview-link" data-preview="${query}" data-video="${video}">
			<i class="bi bi-${video ? 'play-circle' : 'image'}"></i> ${kind === 'media' ? 'Media' : 'Thumbnail'} · ${output.width}×${output.height}</button>
			<small>${escape(output.method)}${item.written?.includes(kind) ? ' · written' : ''}</small>`;
	}).join('');
}

export class Preview {
	constructor() {
		const dialog = document.querySelector('#preview');
		const body = $(dialog).find('.preview-body');
		dialog.addEventListener('close', () => {
			const video = dialog.querySelector('video');
			if (video) {
				video.pause();
				video.removeAttribute('src');
				video.load();
			}
			body.empty();
		});
		$('#content').on('click', '[data-preview]', event => {
			const { preview, video } = event.currentTarget.dataset;
			const media = document.createElement(video === 'true' ? 'video' : 'img');
			const path = new URLSearchParams(preview).get('path');
			$('#preview-title').text(path);
			media.alt = path;
			media.controls = true;
			media.playsInline = true;
			media.addEventListener('error', () => {
				if (media.isConnected) body.text('This version is unavailable. Verify the current collection.');
			});
			media.src = '/api/preview?' + preview;
			body.empty().append(media);
			dialog.showModal();
		});
	}
}
