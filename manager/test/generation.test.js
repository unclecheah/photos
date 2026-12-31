import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { collection } from './fixture.js';

const source = fileURLToPath(new URL('../../viewer/src/sample/tiles/kyoto.webp', import.meta.url));
const video = fileURLToPath(new URL('../../dev/clips/train.mp4', import.meta.url));

function tool(name, args) {
	const file = name + (process.platform === 'win32' ? '.exe' : '');
	const path = fileURLToPath(new URL('../storage/tools/' + file, import.meta.url));
	return execFileSync(existsSync(path) ? path : name, args, { windowsHide: true });
}

function complete(scan, command = 'generate') {
	const job = scan(command);
	assert.equal(job.state, 'complete', job.error);
	return job;
}

test('JPEG EXIF orientation and private comments are removed after orientation and fit', t => {
	const { paths, scan, write, config } = collection(t);
	const raw = tool('magick', [source, '-set', 'comment', 'private-location', 'jpeg:-']);
	// EXIF orientation 6, a quarter-turn clockwise.
	const exif = Buffer.from('ffe1002245786966000049492a0008000000010012010300010000000600000000000000', 'hex');
	const original = Buffer.concat([raw.subarray(0, 2), exif, raw.subarray(2)]);
	const name = "旅行 & 10% [1].jpeg";
	const path = join(paths.originals, name);
	writeFileSync(path, original);
	config.processing = { photo: { longEdge: 190 }, thumbnail: { longEdge: 100 } };
	write();
	const job = complete(scan);
	const { media, thumbnail } = job.items[0].outputs;
	assert.deepEqual([media.width, media.height], [126, 190]);
	assert.deepEqual([thumbnail.width, thumbnail.height], [66, 100]);
	for (const target of [join(paths.photos, job.items[0].media), join(paths.thumbnails, job.items[0].thumbnail)]) {
		assert.ok(!readFileSync(target).includes('Exif'));
		assert.ok(!readFileSync(target).includes('private-location'));
	}
	assert.deepEqual(readFileSync(path), original);
	assert.equal(complete(scan, 'verify').counts.verified, 2);
});

test('repeat runs, missing files, selective rebuilds and processing settings are independent of scans', t => {
	const { root, paths, config, write, scan } = collection(t);
	copyFileSync(source, join(paths.originals, 'a.webp'));
	const media = join(paths.photos, 'a.jpg');
	const thumbnail = join(paths.thumbnails, 'a.jpg.webp');
	const first = complete(scan);
	assert.equal(first.counts.written, 2);
	assert.equal(first.items[0].outputs.media.width, 380);
	assert.equal(first.items[0].outputs.thumbnail.width, 380);
	const before = statSync(media).mtimeMs;
	assert.equal(complete(scan).counts.written, 0);
	config.processing = { thumbnail: { longEdge: 160 } };
	write();
	assert.equal(scan().counts.pending, 1);
	assert.equal(scan('verify').state, 'blocked');
	assert.deepEqual(complete(scan).items[0].written, ['thumbnail']);
	assert.equal(complete(scan, 'rebuild-thumbnail').counts.written, 1);
	renameSync(thumbnail, join(root, 'missing.webp'));
	assert.equal(complete(scan).counts.written, 1);
	assert.equal(statSync(media).mtimeMs, before);
	assert.deepEqual(complete(scan, 'rebuild-media').items[0].written, ['media']);
});

test('moves reuse verified files, then remove old pairs only after a successful generation', t => {
	const { paths, scan } = collection(t);
	for (const name of ['a', 'b']) copyFileSync(source, join(paths.originals, name + '.webp'));
	complete(scan);
	mkdirSync(join(paths.originals, 'new'));
	renameSync(join(paths.originals, 'a.webp'), join(paths.originals, 'new', 'c.webp'));
	const moved = complete(scan);
	assert.deepEqual(moved.removed, ['thumbnail · a.jpg.webp', 'media · a.jpg']);
	assert.equal(moved.items.find(item => item.status === 'moved').outputs.media.method, 'Reused verified output');
	assert.ok(existsSync(join(paths.photos, 'new', 'c.jpg')));
	renameSync(join(paths.originals, 'b.webp'), join(paths.originals, '_b.webp'));
	writeFileSync(join(paths.photos, 'unrelated.jpg'), 'unrelated');
	assert.equal(scan().counts.obsolete, 2);
	assert.equal(complete(scan).counts.removed, 2);
	assert.equal(readFileSync(join(paths.photos, 'unrelated.jpg'), 'utf8'), 'unrelated');
	assert.ok(!existsSync(join(paths.photos, 'b.jpg')));
	renameSync(join(paths.originals, 'new'), join(paths.originals, '_new'));
	assert.equal(scan('generate').state, 'failed');
	assert.ok(existsSync(join(paths.photos, 'new', 'c.jpg')));
});

test('unmanaged, modified and untracked after database loss are protected from writes and removal', t => {
	const { root, paths, scan } = collection(t);
	const media = join(paths.photos, 'a.jpg');
	copyFileSync(source, join(paths.originals, 'a.webp'));
	writeFileSync(media, 'unmanaged');
	assert.equal(scan('generate').state, 'blocked');
	assert.equal(readFileSync(media, 'utf8'), 'unmanaged');
	renameSync(media, join(root, 'aside'));
	complete(scan);
	writeFileSync(media, 'different');
	assert.equal(scan('verify').state, 'blocked');
	assert.equal(scan('rebuild-media').state, 'blocked');
	assert.equal(readFileSync(media, 'utf8'), 'different');
	renameSync(join(root, 'manager.sqlite'), join(root, 'previous.sqlite'));
	assert.equal(scan('generate').state, 'blocked');
	assert.equal(readFileSync(media, 'utf8'), 'different');
});

test('a failed conversion suspends cleanup, and retry keeps completed work', t => {
	const { paths, scan } = collection(t);
	copyFileSync(source, join(paths.originals, 'old.webp'));
	complete(scan);
	renameSync(join(paths.originals, 'old.webp'), join(paths.originals, 'a.webp'));
	writeFileSync(join(paths.originals, 'bad.jpg'), 'broken input');
	const failed = scan('generate');
	assert.equal(failed.state, 'failed');
	assert.equal(failed.counts.written, 2);
	assert.ok(existsSync(join(paths.photos, 'old.jpg')));
	tool('magick', [source, join(paths.originals, 'bad.jpg')]);
	const retry = complete(scan);
	assert.equal(retry.counts.written, 2);
	assert.equal(retry.counts.removed, 2);
});

test('H.264 and AAC remux, GPS stripping, rotation, short-clip poster fallback and resizing', t => {
	const { paths, scan, config, write } = collection(t);
	const input = join(paths.originals, 'clip.mov');
	tool('ffmpeg', ['-v','error','-display_rotation','90','-i',video,'-t','0.4','-c','copy',
		'-metadata','location=+12.3456-012.3456/','-metadata','title=private-location','-metadata:s:v','handler_name=private-camera',input]);
	const probe = path => tool('ffprobe', ['-v','error','-show_entries','format_tags:stream_tags','-of','json',path]).toString();
	assert.match(probe(input), /12\.3456/);
	config.processing = { video: { posterPercent: 100 } };
	write();
	const result = complete(scan);
	const { media, thumbnail } = result.items[0].outputs;
	assert.match(media.method, /Remuxed H.264 · copied AAC/);
	assert.deepEqual([media.width, media.height], [252, 380]);
	assert.deepEqual([thumbnail.width, thumbnail.height], [252, 380]);
	assert.doesNotMatch(probe(join(paths.photos, 'clip.mp4')), /location|private-camera|12\.3456/);
	config.processing.video.height = 126;
	write();
	const resized = complete(scan);
	assert.equal(resized.counts.written, 1);
	assert.equal(resized.items[0].outputs.media.width, 126);
	assert.match(resized.items[0].outputs.media.method, /Encoded H.264 · copied AAC/);
});

test('incompatible video and audio are converted and an absent sound track stays absent', t => {
	const { paths, scan } = collection(t);
	tool('ffmpeg', ['-v','error','-i',video,'-t','0.25','-c:v','mpeg4','-c:a','pcm_s16le',join(paths.originals, 'a.avi')]);
	tool('ffmpeg', ['-v','error','-i',video,'-t','0.25','-an','-c:v','copy',join(paths.originals, 'b.mkv')]);
	const job = complete(scan);
	assert.match(job.items[0].outputs.media.method, /Encoded H.264 · encoded AAC/);
	assert.equal(job.items[1].outputs.media.method, 'Remuxed H.264');
});

test('editing a PNG updates its two outputs only and invalidates the old preview', t => {
	const { paths, scan, run } = collection(t);
	const original = join(paths.originals, 'a.png');
	tool('magick', [source, original]);
	copyFileSync(source, join(paths.originals, 'other.webp'));
	const first = complete(scan);
	const hash = first.items[0].outputs.media.hash;
	const preview = () => run(`echo json_encode($app->preview("media", "a.jpg", "${hash}"));`);
	assert.equal(preview(), join(paths.photos, 'a.jpg'));
	tool('magick', [source, '-resize', '120x120>', original]);
	assert.equal(scan().counts.edited, 1);
	const updated = complete(scan);
	assert.equal(updated.counts.written, 2);
	assert.equal(updated.items[0].outputs.media.width, 120);
	assert.match(preview().exception, /No matching/);
});

test('an interrupted rename is recovered only when the installed file matches the staged digest', t => {
	const { paths, scan, run } = collection(t);
	copyFileSync(source, join(paths.originals, 'a.webp'));
	complete(scan);
	run(`$db = new PDO('sqlite:' . $argv[2] . '/manager.sqlite');
		$db->exec("UPDATE outputs SET staged=verified, verified=NULL");
		echo 'true';`);
	assert.equal(complete(scan, 'verify').counts.verified, 2);
	assert.equal(complete(scan).counts.written, 0);
});

test('obsolete files changed externally suspend removal, including their paired thumbnails', t => {
	const { paths, scan } = collection(t);
	for (const name of ['a', 'b']) copyFileSync(source, join(paths.originals, name + '.webp'));
	complete(scan);
	renameSync(join(paths.originals, 'b.webp'), join(paths.originals, '_b.webp'));
	writeFileSync(join(paths.photos, 'b.jpg'), 'external');
	assert.equal(scan('generate').state, 'failed');
	assert.equal(readFileSync(join(paths.photos, 'b.jpg'), 'utf8'), 'external');
	assert.ok(existsSync(join(paths.thumbnails, 'b.jpg.webp')));
});
