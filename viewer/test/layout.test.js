import test from 'node:test';
import assert from 'node:assert/strict';
import { albumColumns, albumCounts, justifiedLayout, mediaHeading } from '../src/gallery/layout.js';

const layout = { rowHeight: 180, gap: 6, albumTargetWidth: 320 };
const landscape = { width: 500, height: 300 };
const panorama = { width: 1440, height: 360 };
const portrait = { width: 180, height: 360 };

test('trims the documented 852px example and leaves the last portrait untouched', () => {
	const { boxes, height } = justifiedLayout([landscape, landscape, landscape, portrait], 852, layout);
	assert.deepEqual(boxes, [
		{ x: 0, y: 0, width: 280 },
		{ x: 286, y: 0, width: 280 },
		{ x: 572, y: 0, width: 280 },
		{ x: 0, y: 186, width: 90 }
	]);
	assert.equal(height, 366);
});

test('an exact fit closes the row and a wide panorama fits on its own', () => {
	const { boxes } = justifiedLayout([landscape, portrait, panorama], 396, layout);
	assert.deepEqual(boxes.map(box => box.width), [300, 90, 396]);
	assert.deepEqual(boxes.map(box => box.y), [0, 0, 186]);
	assert.deepEqual(justifiedLayout([], 396, layout), { boxes: [], height: 0 });
});

test('300 mixed items keep order, gaps and proportions through changing sizes', () => {
	const items = Array.from({ length: 300 }, (_, i) => [landscape, panorama, portrait, portrait, landscape][i % 5]);
	for (const width of [272, 320, 345.5, 600, 812, 1110.25, 1600]) {
		for (const rowHeight of [95, 180, 225]) {
			const { boxes, height } = justifiedLayout(items, width, { ...layout, rowHeight });
			assert.equal(boxes.length, 300);
			assert.equal(height, boxes.at(-1).y + rowHeight);
			for (const [i, box] of boxes.entries()) {
				const prev = boxes[i - 1];
				assert.ok(box.width > 0 && box.width <= rowHeight * items[i].width / items[i].height + 1e-6);
				assert.ok(box.x + box.width <= width + 1e-6);
				if (!prev || prev.y !== box.y) {
					assert.equal(box.x, 0);
					if (prev) {
						assert.equal(box.y, prev.y + rowHeight + layout.gap);
						assert.ok(Math.abs(prev.x + prev.width - width) < 1e-6);
					}
				} else {
					assert.equal(box.x, prev.x + prev.width + layout.gap);
				}
			}
		}
	}
});

test('album columns respond to width and the configured target', () => {
	assert.equal(albumColumns(272, layout, 4), 2);
	assert.equal(albumColumns(840, layout, 4), 2);
	assert.equal(albumColumns(1010, layout, 4), 4);
	assert.equal(albumColumns(1200, layout, 20), 4);
	assert.equal(albumColumns(1200, { ...layout, albumTargetWidth: 200 }, 20), 6);
});

test('counts omit zeros and headings reflect only direct media', () => {
	assert.equal(albumCounts({ albums: 2, photos: 51, videos: 0 }), '2 albums · 51 photos');
	assert.equal(albumCounts({ albums: 1, videos: 1 }), '1 album · 1 video');
	const photo = { type: 'photo' };
	const video = { type: 'video' };
	assert.equal(mediaHeading([]), '');
	assert.equal(mediaHeading([photo]), 'Photos');
	assert.equal(mediaHeading([video]), 'Videos');
	assert.equal(mediaHeading([video, photo]), 'Photos & Videos');
});
