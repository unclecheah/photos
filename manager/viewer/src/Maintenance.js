import { escape, number, badge, time } from './Report.js';

const actions = {
	'clear-local': ['Clear local media', 'Remove managed files in the two local output folders. Keep destination copies.'],
	'clear-remote': ['Clear remote media', 'Remove managed media and thumbnails at the active destination. Keep local outputs.'],
	'reset-collection': ['Reset collection', 'Clear both sets of managed files and reset the current scan baseline. Other profiles and job history stay intact.'],
	'rebuild-all': ['Rebuild collection', 'Regenerate every current photo, video and thumbnail locally. No upload or cleanup.'],
	'clear-history': ['Clear history', 'Clear previous job reports for all collections and profiles. Keep file ownership, scan baselines and the new cleanup receipt.']
};

export const maintenanceJobs = {};
for (const [key, [title]] of Object.entries(actions)) {
	maintenanceJobs[key] = title;
	maintenanceJobs['plan-' + key] = 'Preview · ' + title;
}

export function maintenance(config, busy) {
	const { target, paths, sample } = config;
	return `<section class="panel processing">
		<h2>${sample ? 'Sample collection' : 'Current collection'}</h2>
		<div class="destination">
			<strong>Local outputs</strong><small>${escape(paths.photos)}<br>${escape(paths.thumbnails)}</small>
			<strong>Destination · ${escape(target.name)}</strong><small>${target.protocol === 'local' ? 'manager/storage/rehearsal/' : escape(target.host) + ' · '}${escape(target.publicRoot)}/data/</small>
		</div>
		<p>Originals and website files stay untouched. Preview an action to see the affected files. No changes are made until you confirm.</p>
		${target.protocol === 'local' ? '<p>Remote actions currently apply only to the rehearsal copy on this computer.</p>' : ''}
		<div class="maintenance-list">${Object.entries(actions).map(([key, [title, detail]]) => `
			<div class="history-item"><div><strong>${title}</strong><small>${detail}</small></div>
			<button class="btn btn-outline-secondary" data-maintain="plan-${key}" aria-label="Preview ${title}" ${busy ? 'disabled' : ''}>Preview</button></div>`).join('')}
		</div></section>`;
}

export function maintenanceReport(job, report, canApply) {
	if (!job) return '';
	const key = job.operation.replace(/^plan-/, '');
	const action = actions[key][0];
	const unit = key === 'clear-history' ? 'reports' : 'files';
	const total = report?.counts.affected ?? 0;
	const breakdown = key === 'reset-collection' && report?.counts.local !== undefined ?
		' (' + number(report.counts.local) + ' local, ' + number(report.counts.destination) + ' at destination)' : '';
	const locked = ['reset-collection', 'clear-remote'].includes(key) && !job.config.target.publish;
	const ready = canApply && report?.preview && job.state === 'complete' && Date.now() - Date.parse(job.finished) < 1800000;
	const allow = total || report?.missing || key === 'reset-collection';
	return `<section class="panel processing maintenance-result">
		<div class="heading"><h2>${maintenanceJobs[job.operation]} ${badge(job.state)}</h2><a href="#history">History</a></div>
		<small>${time(job.started)}</small>
		${job.error ? '<p class="warning">' + escape(job.error) + '</p>' : ''}
		${report?.destination ? `<p>${escape(report.destination)}</p>
		<p><strong>${number(total)} ${unit} affected${breakdown}</strong>${report.preview ? '' : ' · ' + number(report.counts.completed) + ' completed'}
			${report.originals !== undefined ? ' · ' + number(report.originals) + ' originals kept' : ''}
			${report.missing ? ' · ' + number(report.missing) + ' missing file records to retire' : ''}</p>
		${report.message && total ? '<p>' + escape(report.message) + '</p>' : ''}
		${report.rows.length ? '<details><summary>View affected files</summary>' + report.rows.map(name => '<small>' + escape(name) + '</small>').join('') + '</details>' : ''}` : ''}
		${report?.preview && canApply && !ready && job.state === 'complete' ? '<p>This preview has expired. Preview again to continue.</p>' : ''}
		${ready && !total && !report.missing && !['clear-history','rebuild-all'].includes(key) ? '<p>No managed files were found for this collection and destination. Check the selected folders and profile.</p>' : ''}
		${ready && locked ? '<p>Publishing is disabled in Deployment Settings.</p>' : ''}
		${ready && allow && !locked ? `<button class="btn btn-${key === 'rebuild-all' ? 'primary' : 'danger'} mt-3" data-maintain="${key}" data-preview="${job.id}">${action}…</button>` : ''}
	</section>`;
}

export function confirmMaintenance(key, report) {
	return window.confirm(actions[key][0] + '?\n\n' + report.destination + '\n' + report.counts.affected +
		(key === 'clear-history' ? ' reports' : ' files') +
		(key === 'reset-collection' ? ' (' + report.counts.local + ' local, ' + report.counts.destination + ' at destination)' : '') +
		'\n' + actions[key][1] + (report.message && report.counts.affected ? '\n\n' + report.message : '') +
		'\n\nThis action cannot be undone.');
}
