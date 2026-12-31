import $ from 'jquery';

export const escape = value => $('<span>').text(String(value)).html();
export const number = value => value.toLocaleString();
export const time = value => new Date(value).toLocaleString(undefined, {
	day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit'
});
export const badge = value => '<span class="badge-state ' + value + '">' + value + '</span>';
export const changes = counts => counts.added + counts.edited + counts.moved + counts.deleted;

function detail(item) {
	const lines = [];
	if (item.before) lines.push('Moved from ' + item.before);
	if (item.conflicts.length) lines.push('Same output as ' + item.conflicts.join(', '));
	if (item.affected.length) lines.push('Settings changed for ' + item.affected.join(' and '));
	if (item.pending?.length) lines.push('Pending ' + item.pending.join(' and '));
	if (item.issues) lines.push(...item.issues);
	return lines.map(line => '<small>' + escape(line) + '</small>').join('');
}

function row(item, compact, previewLinks) {
	const icon = item.type === 'video' ? 'camera-video' : 'image';
	const file = item.name.split('/').pop();
	const folder = item.name.slice(0, -file.length);
	const label = item.missing.length === 2 ? 'Both missing'
		: item.missing.length ? 'Missing ' + item.missing[0] : 'Both present';
	return `<tr>
		<td><div class="file"><i class="bi bi-${icon} ${item.type}"></i>
			<div><strong>${escape(file)}</strong><small>${escape(folder)}</small>${detail(item)}</div></div></td>
		<td>${badge(item.status)}${item.conflicts.length ? badge('conflict') : ''}</td>
		<td>${item.status === 'deleted' ? '—' : label}
			${compact ? '' : '<small>' + escape(item.media) + '</small><small>' + escape(item.thumbnail) + '</small>' + previewLinks(item)}</td>
	</tr>`;
}

export class Report {
	constructor(report, previewLinks) {
		this.report = report;
		this.previewLinks = previewLinks;
	}

	render(compact = false) {
		const { items, counts } = this.report;
		if (compact) return this.table(items.slice(0, 6), true);
		const labels = {
			added: 'Added', edited: 'Edited', moved: 'Moved', deleted: 'Deleted', unchanged: 'Unchanged',
			media: 'Missing media', thumbnail: 'Missing thumbnail', conflicts: 'Conflicts', settings: 'Settings changed'
		};
		for (const key of ['pending', 'issues', 'written']) {
			const total = items.filter(item => item[key]?.length).length;
			if (total) {
				labels[key] = key[0].toUpperCase() + key.slice(1);
				counts[key + 'Items'] = total;
			}
		}
		return `<div class="filters">
			<input type="search" class="form-control" aria-label="Search files" placeholder="Search files or folders">
			<select class="form-select" aria-label="Filter scan results">
				<option value="">All files (${number(items.length)})</option>
				${Object.entries(labels).map(([key, label]) => '<option value="' + key + '">' + label + ' (' + number(counts[key + 'Items'] ?? counts[key]) + ')</option>').join('')}
			</select></div><div id="rows"></div>`;
	}

	table(items, compact) {
		return `<div class="table-wrap"><table><thead><tr><th>Original</th><th>Change</th><th>Outputs</th></tr></thead>
			<tbody>${items.map(item => row(item, compact, this.previewLinks)).join('')}</tbody></table></div>`;
	}

	bind() {
		const filter = () => {
			const search = $('.filters input').val().toLowerCase().trim();
			const key = $('.filters select').val();
			const items = this.report.items.filter(item => {
				const match = !key || item.status === key || item.missing.includes(key)
					|| (['pending', 'issues', 'written'].includes(key) && item[key]?.length)
					|| (key === 'conflicts' && item.conflicts.length) || (key === 'settings' && item.affected.length);
				return match && [item.name, item.before, item.media, item.thumbnail].some(path => path?.toLowerCase().includes(search));
			});
			$('#rows').html(items.length ? this.table(items, false) : '<p class="empty">No matching files.</p>');
		};
		$('.filters input, .filters select').on('input', filter);
		filter();
	}
}
