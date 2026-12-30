import test from 'node:test';
import assert from 'node:assert/strict';
import { PhotoTransform, swipeDirection } from '../src/enlarged/PhotoTransform.js';
import { PhotoGestures } from '../src/enlarged/PhotoGestures.js';
import { PhotoLoader } from '../src/enlarged/PhotoLoader.js';
import { neighbour } from '../src/enlarged/sequence.js';
import { readRoute, routeUrl } from '../src/navigation/routes.js';

const links = { directFolderLinks: true, directMediaLinks: true };
const base = new URL('http://localhost/?sample=photos&folder=Old');

test('media links preserve full Unicode paths and independent folder and media settings', () => {
	const folder = 'Trips/京都 & +';
	const media = 'First #1%.jpg';
	for (const directFolderLinks of [true, false]) {
		for (const directMediaLinks of [true, false]) {
			const settings = { directFolderLinks, directMediaLinks };
			const url = new URL(routeUrl(base, settings, folder, media), base);
			assert.equal(url.searchParams.get('sample'), 'photos');
			assert.deepEqual(readRoute(url, settings), directMediaLinks
				? { folder, media } : { folder: directFolderLinks ? folder : '' });
			const parent = new URL(routeUrl(url, settings, folder), base);
			assert.equal(parent.searchParams.has('media'), false);
			assert.equal(parent.searchParams.get('folder'), directFolderLinks ? folder : null);
		}
	}
	const direct = new URL('?media=Sunset.jpg', base);
	assert.deepEqual(readRoute(direct, links), { folder: '', media: 'Sunset.jpg' });
	assert.deepEqual(readRoute(direct, { ...links, directMediaLinks: false }), { folder: '' });
});

test('navigation stays in the folder, honours both boundaries and skips single-item preloads', () => {
	assert.equal(neighbour(0, -1, 15, true), 14);
	assert.equal(neighbour(14, 1, 15, true), 0);
	assert.equal(neighbour(14, 1, 15, false), null);
	assert.equal(neighbour(0, -1, 15, false), null);
	assert.equal(neighbour(0, 1, 1, true), null);
	assert.equal(neighbour(2, 1, 15, false), 3);
	assert.equal(neighbour(1, -1, 2, true), neighbour(1, 1, 2, true));
});

test('zoom anchors the chosen point and clamps panning to the visible image', () => {
	const view = new PhotoTransform(8);
	view.resize(800, 600, 1600, 1200);
	view.move(2, 100, -50);
	assert.deepEqual([view.x, view.y], [-100, 50]);
	view.move(2, 0, 0, 1500, -900);
	assert.deepEqual([view.x, view.y], [400, -300]);
	view.resize(400, 300, 1600, 1200);
	assert.deepEqual([view.x, view.y], [200, -150]);
	view.move(30);
	assert.equal(view.scale, 8);
	view.move(.5);
	assert.equal(view.scale, 1);
	assert.ok(view.x === 0 && view.y === 0);
});

test('small photos use natural dimensions for zoom, pan, resize and reset', () => {
	const view = new PhotoTransform(8);
	view.resize(1000, 600, 400, 250);
	view.move(2, 0, 0, 500, 500);
	assert.deepEqual([view.x, view.y], [0, 0]);
	view.move(3, 0, 0, 500, 500);
	assert.deepEqual([view.x, view.y], [100, 75]);
	view.resize(1600, 900, 400, 250);
	assert.deepEqual([view.x, view.y], [0, 0]);
	view.resize(320, 600, 400, 250);
	view.move(3, 0, 0, 500, 500);
	assert.deepEqual([view.x, view.y], [320, 0]);
	view.move(1);
	assert.deepEqual([view.scale, view.x, view.y], [1, 0, 0]);
});

test('panoramas and portraits stay centred on any axis smaller than the viewport', () => {
	for (const [width, height, limitX, limitY] of [[400, 100, 150, 0], [100, 400, 0, 150]]) {
		const view = new PhotoTransform(8);
		view.resize(300, 300, width, height);
		view.move(2, 0, 0, 500, 500);
		assert.equal(view.x, limitX);
		assert.equal(view.y, limitY);
	}
	assert.equal(swipeDirection(-100, 5), 1);
	assert.equal(swipeDirection(60, 10), -1);
	assert.equal(swipeDirection(50, 100), 0);
	assert.equal(swipeDirection(10, 0), 0);
});

test('two touch pointers pinch and pan without triggering a swipe until fit is restored', t => {
	globalThis.ResizeObserver = class { observe() {} };
	t.after(() => { delete globalThis.ResizeObserver; });
	const handlers = {};
	const stage = {
		clientWidth: 320, clientHeight: 600,
		classList: { remove() {}, toggle() {} },
		getBoundingClientRect: () => ({ top: 0, left: 0, width: 320, height: 600 }),
		addEventListener: (type, handler) => { handlers[type] = handler; },
		setPointerCapture() {}
	};
	const steps = [];
	let zoom;
	const controller = new PhotoGestures(stage, { max: 8 }, dir => steps.push(dir), value => { zoom = value; });
	const image = { naturalWidth: 320, naturalHeight: 600, style: {} };
	controller.setImage(image);
	const touch = (action, pointerId, clientX) => {
		const type = 'pointer' + action;
		handlers[type]({ type, button: 0, pointerType: 'touch', pointerId, clientX, clientY: 300 });
	};
	touch('down', 1, 100);
	touch('down', 2, 200);
	touch('move', 2, 300);
	assert.equal(zoom, 2);
	touch('up', 2, 300);
	touch('move', 1, 30);
	touch('up', 1, 30);
	assert.equal(image.style.transform, 'translate(-10px, 0px) scale(2)');
	assert.deepEqual(steps, []);
	controller.reset();
	touch('down', 3, 220);
	touch('up', 3, 70);
	assert.deepEqual(steps, [1]);
});

test('photo loader reuses adjacent requests, discards stale decodes and retries failures', async t => {
	const images = [];
	globalThis.Image = class {
		constructor() { images.push(this); }
		decode() {
			return new Promise((resolve, reject) => {
				this.resolve = resolve;
				this.reject = reject;
			});
		}
		removeAttribute() { this.src = ''; }
	};
	const loader = new PhotoLoader({ begin() { assert.fail('fast loads should not block'); } });
	t.after(() => { loader.clear(); delete globalThis.Image; });
	const [a, b, c, d] = ['a', 'b', 'c', 'd'].map(url => ({ url, name: url }));
	const first = loader.load(b, [a, c]);
	assert.deepEqual(images.map(image => image.src), ['b', 'a', 'c']);
	const second = loader.load(c, [b, d]);
	assert.equal(images.length, 4);
	assert.equal(images[1].src, '');
	images[2].resolve();
	images[0].resolve();
	assert.equal(await first, null);
	assert.equal(await second, images[2]);
	const third = loader.load(d, [c]);
	images[3].reject(new Error('broken'));
	await assert.rejects(third, /broken/);
	const retry = loader.load(d, [c]);
	images[4].resolve();
	assert.equal(await retry, images[4]);
});
