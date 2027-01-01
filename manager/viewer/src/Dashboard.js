import { badge, changes, escape, number, time } from './Report.js';
import { operations, summary } from './Processing.js';

const card = (label, value, description, icon, colour) => `<section class="panel stat">
	<div><i class="bi bi-${icon} ${colour}"></i>${label}</div><b>${number(value)}</b><small>${description}</small>
</section>`;

export function metrics(c, stored) {
	const summary = ['added', 'edited', 'moved', 'deleted'].filter(key => c[key])
		.map(key => number(c[key]) + ' ' + key).join(' · ');
	return `<div class="metrics">
		${card('Originals', c.photo + c.video, number(c.photo) + ' photos · ' + number(c.video) + ' videos', 'images', 'photo')}
		${stored ? card('Source changes', '—', 'Using saved scan', 'arrow-left-right', 'changes')
			: card('Source changes', changes(c), summary || 'No changes since last scan', 'arrow-left-right', 'changes')}
		${card('Missing outputs', c.media + c.thumbnail, number(c.media) + ' media · ' + number(c.thumbnail) + ' thumbnails', 'files', 'missing')}
		${card('Name conflicts', c.conflicts, c.conflicts ? 'Originals with matching outputs' : 'No output names overlap', 'intersect', c.conflicts ? 'missing' : 'clear')}
	</div>`;
}

export function overview(job, report, settings, compact) {
	const waiting = job && !report;
	const title = job?.error ? 'Job failed' : waiting ? 'Processing collection' : 'Ready for a first scan';
	const hint = waiting ? 'See <a href="#history">History</a> for previous scans.' : 'Scan originals to compare files and check for missing outputs.';
	const details = report ? `<section class="panel results">
		<div class="heading"><div><h2>${operations[job.operation]} report ${badge(job.state)}</h2>
		<small>${time(job.finished)} · ${report.report.stored ? 'Using saved scan and output hashes' : report.report.initial ? 'First comparison' : 'Compared with the previous scan'}</small></div>
		${compact ? '<a href="#scan">Full report <i class="bi bi-arrow-right"></i></a>' : '<a href="#history">History</a>'}</div>
		${summary(report.report)}${report.render(compact)}</section>`
		: `<section class="panel empty"><i class="bi bi-upc-scan"></i><h2>${title}</h2><p>${hint}</p></section>`;
	return `${job?.error ? '<div class="warning">' + escape(job.error) + ' The last successful comparison is preserved.</div>' : ''}
		${report ? metrics(job.counts, report.report.stored) : ''}
		<div class="${compact ? 'columns' : ''}">${details}${compact ? settings.summary() : ''}</div>`;
}

export function historyList(jobs) {
	return `<section class="panel"><div class="heading"><h2>Recent jobs</h2></div>
		${jobs.length ? jobs.map(job => `<div class="history-item">
			<div><strong>${operations[job.operation]} · ${time(job.started)}</strong> ${badge(job.state)}
				<small>#${job.id} · ${job.config.sample ? 'Sample collection' : escape(job.config.paths.originals)} · <span data-checked="${job.id}">${number(job.checked)}</span> ${job.operation.endsWith('clear-history') ? 'reports' : 'files'} checked${job.config.target ? ' · ' + escape(job.config.target.name ?? job.config.target.host) : ''}</small>
				${job.error ? '<small>' + escape(job.error) + '</small>' : ''}
			</div>
			${job.counts ? '<a href="#report/' + job.id + '">View report <i class="bi bi-chevron-right"></i></a>' : ''}
		</div>`).join('') : '<p class="empty">No scans yet.</p>'}</section>`;
}
