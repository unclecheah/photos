import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const project = fileURLToPath(new URL('../../', import.meta.url));
const temp = mkdtempSync(join(tmpdir(), 'photos-test-'));
const config = join(temp, 'manager/config/manager.local.json');
const paths = { photos: join(temp, 'published'), thumbnails: join(temp, 'previews') };
const sample = join(project, 'viewer/src/sample/tiles/gates.webp');
const folder = 'Trip 2/Temples & gardens #1';
let origin;

function pair(path) {
	for (const root of Object.values(paths)) mkdirSync(dirname(join(root, path)), { recursive: true });
	copyFileSync(sample, join(paths.thumbnails, path + '.webp'));
	copyFileSync(path.endsWith('.mp4') ? join(project, 'dev/clips/train.mp4') : sample, join(paths.photos, path));
}

const servers = [];
async function serve(router) {
	const args = ['-S', '127.0.0.1:0', '-t', 'photos.unclecheah.com'];
	if (router) args.push('dev/router.php');
	const php = spawn('php', args, { cwd: temp, windowsHide: true });
	servers.push(php);
	return await new Promise((resolve, reject) => {
		php.once('error', reject);
		php.once('exit', () => reject(new Error('PHP stopped before serving')));
		php.stderr.on('data', buffer => {
			const match = String(buffer).match(/http:\/\/127\.0\.0\.1:\d+/);
			if (match) resolve(match[0]);
		});
	});
}

before(async () => {
	for (const path of ['dev/router.php', 'dev/LocalMedia.php', 'photos', 'photos.unclecheah.com/api']) {
		cpSync(join(project, path), join(temp, path), { recursive: true });
	}
	mkdirSync(dirname(config), { recursive: true });
	writeFileSync(config, JSON.stringify({ paths }));
	pair('Trip 10/Museum.webp');
	pair(folder + '/View 10.webp');
	pair(folder + '/View 2.mp4');
	pair(folder + '/_draft.webp');
	pair('Trip 2/.hidden/Photo.webp');
	pair('_hidden/Photo.webp');
	pair('Trip 2/Photo.webp');
	pair('Empty/Orphan.webp');
	unlinkSync(join(paths.photos, 'Empty/Orphan.webp'));
	pair('Empty/Bad.webp');
	writeFileSync(join(paths.thumbnails, 'Empty/Bad.webp.webp'), 'invalid');
	pair('Empty/Incomplete.webp');
	writeFileSync(join(paths.photos, 'Empty/Incomplete.webp'), '');
	pair('Empty/No preview.webp');
	unlinkSync(join(paths.thumbnails, 'Empty/No preview.webp.webp'));
	origin = await serve(true);
});

after(async () => {
	for (const php of servers) {
		if (php.kill()) await once(php, 'close');
	}
	rmSync(temp, { recursive: true, force: true, maxRetries: 3 });
});

const get = (path, options) => fetch(origin + path, options);
const listing = (folder = '') => get('/api/list.php?' + new URLSearchParams({ folder }));

test('natural order, nested counts, cover priority, hidden and incomplete pairs', async () => {
	const root = await (await listing()).json();
	assert.deepEqual(root.albums.map(album => album.name), ['Trip 2', 'Trip 10']);
	const trip = root.albums[0];
	assert.deepEqual([trip.albums, trip.photos, trip.videos], [1, 2, 1]);
	assert.match(trip.thumbnail, /Trip%202\/Photo.webp.webp\?v=/);
	const inside = await (await listing(folder)).json();
	assert.deepEqual(inside.breadcrumbs.map(entry => entry.path), ['Trip 2', folder]);
	assert.deepEqual(inside.media.map(item => item.name), ['View 2.mp4', 'View 10.webp']);
	const video = inside.media[0];
	assert.deepEqual([video.type, video.width, video.height], ['video', 380, 252]);
	assert.match(video.thumbnail, /Temples%20%26%20gardens%20%231/);
	assert.equal((await get(video.thumbnail)).headers.get('content-type'), 'image/webp');
});

test('next request reflects changed files and falls back to a descendant cover', async () => {
	const photo = join(paths.photos, 'Trip 2/Photo.webp');
	unlinkSync(photo);
	try {
		const trip = (await (await listing()).json()).albums[0];
		assert.equal(trip.photos, 1);
		assert.match(trip.thumbnail, /View%202.mp4.webp/);
	} finally {
		copyFileSync(sample, photo);
	}
});

test('a large live album preserves natural order and revises changed assets independently', async () => {
	const album = '大きな旅 + 100%';
	for (let i = 300; i > 0; i--) pair(album + '/Scene ' + i + '.webp');
	const { media } = await (await listing(album)).json();
	assert.equal(media.length, 300);
	assert.equal(media[9].name, 'Scene 10.webp');
	assert.equal(media[299].name, 'Scene 300.webp');
	assert.equal((await get(media[0].thumbnail)).status, 200);
	copyFileSync(join(project, 'viewer/src/sample/tiles/lake.webp'), join(paths.thumbnails, album, 'Scene 1.webp.webp'));
	const changed = (await (await listing(album)).json()).media;
	assert.notEqual(changed[0].thumbnail, media[0].thumbnail);
	assert.equal(changed[0].url, media[0].url);
	assert.equal(changed[1].thumbnail, media[1].thumbnail);
});

test('missing, hidden, empty and invalid paths stay outside the listing', async () => {
	for (const path of ['Trip 2/.hidden', '_hidden', 'Empty', 'Missing', '/Trip 2', '..', 'Trip 2/../Trip 10', 'Trip 2\\Photo', 'C:', 'x\0']) {
		assert.equal((await listing(path)).status, 404, path);
	}
	for (const path of ['/data/photos/_hidden/Photo.webp', '/config/manager.local.json', '/data/photos/..%2Fpublished/Trip%202/Photo.webp', '/api/list.php?folder[]=x']) {
		assert.equal((await get(path)).status, 404, path);
	}
	assert.equal((await get('/api/list.php', { method: 'POST' })).status, 405);
});

test('directory links cannot cross a generated root', async () => {
	const external = join(temp, 'outside');
	mkdirSync(external);
	copyFileSync(sample, join(external, 'Photo.webp'));
	copyFileSync(sample, join(external, 'Photo.webp.webp'));
	for (const root of Object.values(paths)) symlinkSync(external, join(root, 'Link'), 'junction');
	assert.equal((await listing('Link')).status, 404);
	assert.equal((await get('/data/photos/Link/Photo.webp')).status, 404);
});

test('single byte ranges, HEAD and invalid ranges for local MP4 files', async () => {
	const { url } = (await (await listing(folder)).json()).media[0];
	const head = await get(url, { method: 'HEAD' });
	assert.equal(head.headers.get('content-type'), 'video/mp4');
	const size = Number(head.headers.get('content-length'));
	const range = await get(url, { headers: { Range: 'bytes=4-7' } });
	assert.equal(range.status, 206);
	assert.equal(range.headers.get('content-range'), 'bytes 4-7/' + size);
	assert.equal(await range.text(), 'ftyp');
	const suffix = await get(url, { headers: { Range: 'bytes=-8' } });
	assert.equal((await suffix.arrayBuffer()).byteLength, 8);
	assert.equal((await get(url, { headers: { Range: 'bytes=' + size + '-' } })).status, 416);
});

test('invalid private paths fail closed without exposing local configuration', async () => {
	writeFileSync(config, JSON.stringify({ paths: { ...paths, originals: paths.photos } }));
	try {
		const result = await listing();
		assert.equal(result.status, 503);
		assert.deepEqual(await result.json(), { error: 'The gallery is temporarily unavailable.' });
	} finally {
		writeFileSync(config, JSON.stringify({ paths }));
	}
});

test('hosted entry point uses public data and sibling private PHP independently of local settings', async () => {
	const data = join(temp, 'photos.unclecheah.com/data');
	for (const type of ['photos', 'thumbnails']) mkdirSync(join(data, type), { recursive: true });
	const hosted = await serve(false);
	const response = await fetch(hosted + '/api/list.php');
	assert.deepEqual(await response.json(), { breadcrumbs: [], albums: [], media: [] });
});
