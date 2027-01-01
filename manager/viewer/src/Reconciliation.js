import { badge, escape, number, time } from './Report.js';
import { operations } from './Processing.js';

export function reconciliationReport(job, report, latest) {
	const preview = job.operation === 'plan-reconcile';
	const complete = job.state === 'complete';
	const { target } = job.config;
	const c = report.counts;
	const ready = preview && complete && latest && Date.now() - Date.parse(job.finished) < 1800000;
	const changes = c.eligible + c.recheck;
	const groups = [
		['different', 'Different contents', true],
		['missingRemote', 'Missing at destination', true],
		['otherCollection', 'Managed by another collection', true],
		['eligible', preview || !complete ? 'Matches to register' : 'Registered', false],
		['managed', 'Already managed', false]
	];
	const lists = groups.map(([key, label, review]) => {
		if (!c[key]) return '';
		const names = report.transfers.filter(row => row.action === key)
			.map(row => '<small>' + escape(row.destination) + '</small>').join('');
		return `<details ${review ? 'open' : ''}><summary>${label} (${number(c[key])})</summary>${names}</details>`;
	}).join('');
	return `<section class="panel transfer-report maintenance-result">
		<div class="heading"><div><h2>${operations[job.operation]} ${badge(job.state)}</h2>
		<small>${time(job.started)} · ${escape(target.name)} · ${escape(target.publicRoot)}/data/</small></div>
		<a href="#history">History</a></div>
		${job.error ? '<div class="warning">' + escape(job.error) + '</div>' : ''}
		<div class="output-summary">
			<div>${groups.map(([key, label]) => `<span>${label} <strong>${number(c[key])}</strong></span>`).join('')}</div>
			${report.message ? '<small>' + escape(report.message) + '</small>' : ''}
			${c.recheck ? `<p>${number(c.recheck)} previously verified files ${preview || !complete ? 'will need' : 'now need'} another check on Upload.</p>` : ''}
			${preview && changes && ready ? `<p>Only matching files will become managed. Future Upload or Sync runs can replace or remove managed files.</p>
				<button class="btn btn-primary" data-transfer="reconcile" data-reconcile-id="${job.id}">
				${c.eligible ? 'Register matching files (' + number(c.eligible) + ')' : 'Update local records'}</button>` : ''}
			${preview && changes && complete && !ready ? '<p>Run Reconcile destination again from Scan &amp; Sync for a fresh preview.</p>' : ''}
			${complete && !changes ? '<p>No local record changes needed.</p>' : ''}
			${complete && !preview && changes ? '<p>Local records updated. No destination files changed.</p>' : ''}
			${lists}
		</div>
	</section>`;
}
