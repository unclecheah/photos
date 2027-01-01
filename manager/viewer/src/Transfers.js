import { escape, number, time } from './Report.js';
import { operations } from './Processing.js';

export const websiteJobs = ['check', 'build', 'plan-website', 'deploy'];
export const transferJobs = ['plan-upload', 'upload', 'verify-remote', 'sync'];
const sections = [
	['frontend', 'Viewer', 'Build the gallery and publish its scripts, styles and fonts.'],
	['backend', 'PHP backend', 'Private directory reader and public listing API.'],
	['config', 'Viewer settings', 'Runtime layout, navigation and themes.'],
	['branding', 'Branding', 'Replaceable UC logo and loading icon.']
];

export function rootWarning(folder = '') {
	const path = folder.trim().replace(/^\/+|\/+$/g, '');
	if (!path || path.includes('/')) return '';
	return 'Website root · ' + path + '/\nDeploying here can change the existing site. Preview changes first. Files outside the Manager’s ownership are protected.';
}

export function confirmDeployment(target, selected) {
	const warning = rootWarning(target.publicRoot) || 'Deploying here can change an existing website in this folder.';
	const labels = sections.filter(([key]) => selected.includes(key)).map(([, label]) => label);
	const folders = ['Public folder · ' + target.publicRoot + '/'];
	if (selected.includes('backend')) folders.push('Private PHP · ' + target.privateRoot + '/');
	return window.confirm([warning, '', target.name + ' · ' + target.host, ...folders,
		'', 'Deploy ' + labels.join(', ') + ' and remove obsolete managed files in these sections?'].join('\n'));
}

export function destination(target) {
	const local = target.protocol === 'local';
	const name = target.publicRoot + '/';
	const privatePath = target.privateRoot + '/';
	const label = local ? 'Local rehearsal' : target.name + ' · ' + target.protocol.toUpperCase() + ' · ' + target.host;
	const warning = local ? '' : rootWarning(target.publicRoot);
	return `<div class="destination">
		<div><i class="bi bi-${local ? 'pc-display' : 'cloud'}"></i> <strong>${escape(label)}</strong></div>
		<small>${local ? 'Rehearsal folders' : 'Public'} · ${escape(name)} &nbsp; Private · ${escape(privatePath)}</small>
		<p>${local ? 'Files stay on this computer in manager/storage/rehearsal/.' :
			target.publish ? 'Publishing is enabled. Review the plan before transferring files.' : 'Read-only connection. Publishing is disabled in Deployment Settings.'}</p>
	</div>${warning ? '<div class="warning root-warning" role="alert">' + escape(warning) + '</div>' : ''}`;
}

export function website(target, selection, active) {
	const disabled = active ? 'disabled' : '';
	const selected = selection ?? sections.map(([key]) => key);
	return `<section class="panel processing"><div class="heading">
		<h2>Website files</h2><button class="btn btn-outline-secondary" data-transfer="check" ${disabled}>Check connection</button>
	</div>${destination(target)}
	<div class="section-list">${sections.map(([key, label, hint]) => `
		<label><input class="form-check-input" type="checkbox" value="${key}" ${selected.includes(key) ? 'checked' : ''} ${disabled}>
			<span>${label}<small>${hint}</small></span></label>`).join('')}</div>
	<p>For a first deployment, select all four sections. Preview changes, then deploy. Selecting Viewer automatically builds it.</p>
	<div class="job-actions">
		<button class="btn btn-primary" data-transfer="plan-website" ${disabled}><i class="bi bi-list-check"></i>Preview changes</button>
		<button class="btn btn-outline-secondary" data-transfer="build" ${disabled}>Build Viewer only</button>
		<button class="btn btn-outline-secondary" data-transfer="deploy" ${disabled || !target.publish ? 'disabled' : ''}>
		${target.protocol === 'local' ? 'Deploy locally' : 'Deploy selected'}</button>
	</div><p>Website deployment leaves photos, videos and thumbnails untouched.</p></section>`;
}

export function mediaActions(target, active) {
	return `<section class="panel processing"><h2>Media sync</h2>${destination(target)}
		<div class="job-actions">${transferJobs.map(key => {
			const write = ['upload', 'sync'].includes(key);
			return `<button class="btn ${key === 'plan-upload' ? 'btn-primary' : 'btn-outline-secondary'}" data-transfer="${key}"
				${active || (write && !target.publish) ? 'disabled' : ''}>${operations[key]}</button>`;
		}).join('')}</div>
		<p>Upload publishes verified outputs and removes obsolete managed copies. Sync scans and generates locally first. <a href="#processing">Local processing →</a></p>
	</section>`;
}

export function transferReport(job, report) {
	if (!job) return '';
	const c = report?.counts;
	const rows = report?.transfers ?? [];
	const target = job.config.target;
	const actions = rows.map(row => {
		const state = row.done ? 'Completed' : row.action === 'protected' ? 'Protected' :
			row.action === 'unchanged' ? 'Matched' : row.action === 'built' ? 'Built' : 'Pending';
		return `<tr><td>${escape(row.destination)}</td><td>${escape(row.scope)}</td>
			<td>${escape(row.action)}</td><td>${state}</td></tr>`;
	}).join('');
	const totals = c?.uploaded !== undefined ? [['Uploaded', c.uploaded], ['Removed', c.withdrawn], ['Matched', c.matched],
		['To upload', c.toUpload], ['To remove', c.toRemove], ['Protected', c.blocked]] : [];
	return `<section class="panel results transfer-report">
		<div class="heading"><div><h2>${operations[job.operation]} <span class="badge-state ${job.state}">${job.state}</span></h2>
		<small>${time(job.started)} · ${escape(target.host)}</small></div><a href="#history">History</a></div>
		${job.error ? '<div class="warning">' + escape(job.error) + '</div>' : ''}
		${report?.message ? '<div class="output-summary">' + escape(report.message) + '</div>' : ''}
		${totals.length ? '<div class="output-summary"><div>' + totals.map(([label, n]) => '<span>' + label + ' <strong>' + number(n) + '</strong></span>').join('') + '</div></div>' : ''}
		${actions ? '<div class="table-wrap"><table><thead><tr><th>Destination</th><th>Section</th><th>Action</th><th>Status</th></tr></thead><tbody>' + actions + '</tbody></table></div>' : ''}
	</section>`;
}
