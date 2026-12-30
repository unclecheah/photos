// Layout uses metadata only. Image arrival never moves a row.
export function justifiedLayout(items, width, { rowHeight, gap }) {
	const boxes = [];
	let y = 0;
	let first = 0;
	let total = 0;
	const widths = items.map(item => rowHeight * item.width / item.height);

	for (const [index, natural] of widths.entries()) {
		total += natural;
		const gaps = (index - first) * gap;
		const full = total + gaps >= width;
		// Even with very large configured gaps, leave positive space for every image.
		if (!full && index < items.length - 1 && gaps + gap < width) continue;

		// Trim each window in proportion to its width. The image itself
		// stays at rowHeight with its natural aspect ratio, centred inside.
		const scale = full ? (width - gaps) / total : 1;
		let x = 0;
		for (let i = first; i <= index; i++) {
			const size = i === index && full ? width - x : widths[i] * scale;
			boxes.push({ x, y, width: size });
			x += size + gap;
		}
		first = index + 1;
		total = 0;
		y += rowHeight + gap;
	}
	return { boxes, height: boxes.length ? y - gap : 0 };
}

export function albumColumns(width, { albumTargetWidth, gap }, count) {
	const spacing = gap * 2;
	const target = Math.round((width + spacing) / (albumTargetWidth + spacing));
	// Keep the approved pair of covers on phones and room for their labels.
	const limit = Math.floor((width + spacing) / (130 + spacing));
	const columns = Math.max(1, Math.min(limit, Math.max(2, target)));
	// Balance a lone remaining cover when another column stays near target.
	if (count === columns + 1 && count <= limit && width / count >= albumTargetWidth * .7) return count;
	if (columns > 2 && count === columns + 1) return Math.ceil(count / 2);
	return count > 1 ? Math.min(columns, count) : columns;
}

export function albumCounts({ albums, photos, videos }) {
	return [[albums, 'album'], [photos, 'photo'], [videos, 'video']]
		.filter(([count]) => count > 0)
		.map(([count, label]) => count + ' ' + label + (count === 1 ? '' : 's'))
		.join(' · ');
}

export function mediaHeading(items) {
	const photo = items.some(item => item.type === 'photo');
	const video = items.some(item => item.type === 'video');
	if (photo && video) return 'Photos & Videos';
	return photo ? 'Photos' : video ? 'Videos' : '';
}
