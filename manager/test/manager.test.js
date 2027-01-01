import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, readdirSync, renameSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { collection } from './fixture.js';

test('natural ordering, hidden files, pairing, missing outputs and read-only repeat scans', t => {
	const { paths, scan } = collection(t);
	for (const name of ['10.mp4', '2.heic', '2.mov', 'x.txt', '_private.jpeg', '.hidden.png']) writeFileSync(join(paths.originals, name), name);
	mkdirSync(join(paths.originals, '_secret'));
	writeFileSync(join(paths.originals, '_secret', 'private.jpg'), 'private');
	writeFileSync(join(paths.photos, '2.jpg'), 'published');
	writeFileSync(join(paths.thumbnails, '2.mp4.webp'), 'thumbnail');
	const before = Object.values(paths).map(dir => readdirSync(dir, { recursive: true }));
	const first = scan();
	assert.equal(first.state, 'complete');
	assert.deepEqual(first.items.map(item => item.name), ['2.heic', '2.mov', '10.mp4']);
	assert.deepEqual(first.items.map(item => item.missing), [['thumbnail'], ['media'], ['media', 'thumbnail']]);
	assert.equal(first.counts.added, 3);
	assert.equal(scan().counts.unchanged, 3);
	assert.deepEqual(Object.values(paths).map(dir => readdirSync(dir, { recursive: true })), before);
	assert.equal(readFileSync(join(paths.photos, '2.jpg'), 'utf8'), 'published');
	assert.equal(readFileSync(join(paths.originals, '2.heic'), 'utf8'), '2.heic');
});

test('scans reuse size and timestamp matches, Verify catches silent edits', t => {
	const { paths, scan } = collection(t);
	const dir = paths.originals;
	for (const name of ['a.jpg', 'b.jpeg', 'c.avi']) writeFileSync(join(dir, name), name);
	const sameTime = new Date(1700000000000);
	utimesSync(join(dir, 'a.jpg'), sameTime, sameTime);
	scan();
	writeFileSync(join(dir, 'a.jpg'), 'other');
	utimesSync(join(dir, 'a.jpg'), sameTime, sameTime);
	mkdirSync(join(dir, '旅行'));
	renameSync(join(dir, 'b.jpeg'), join(dir, '旅行', 'renamed.jpeg'));
	renameSync(join(dir, 'c.avi'), join(dir, 'c.bak'));
	writeFileSync(join(dir, 'x.mkv'), 'new');
	const result = scan();
	for (const key of ['added', 'moved', 'deleted']) assert.equal(result.counts[key], 1);
	assert.equal(result.counts.edited, 0);
	assert.equal(scan('verify').counts.edited, 1);
	assert.equal(result.items.find(item => item.status === 'moved').before, 'b.jpeg');
	assert.equal(scan().counts.unchanged, 3);
});

test('ambiguous duplicate content is never matched arbitrarily', t => {
	const { paths, scan } = collection(t);
	for (const name of ['x.jpg', 'y.jpg']) writeFileSync(join(paths.originals, name), 'same');
	scan();
	for (const name of ['x.jpg', 'y.jpg']) renameSync(join(paths.originals, name), join(paths.originals, 'new' + name));
	const { counts } = scan();
	assert.equal(counts.moved, 0);
	assert.equal(counts.added, 2);
	assert.equal(counts.deleted, 2);
});

test('missing and unexpectedly empty sources preserve the last successful inventory', t => {
	const { root, paths, scan } = collection(t);
	const source = paths.originals;
	writeFileSync(join(source, 'photo.jpg'), 'original');
	scan();
	renameSync(source, join(root, 'away'));
	assert.equal(scan().state, 'failed');
	renameSync(join(root, 'away'), source);
	renameSync(join(source, 'photo.jpg'), join(root, 'safe.jpg'));
	assert.match(scan().error, /No supported originals/);
	renameSync(join(root, 'safe.jpg'), join(source, 'photo.jpg'));
	assert.equal(scan().counts.unchanged, 1);
});

test('new roots, missing outputs and unsafe nested paths cannot infer deletions', t => {
	const { root, paths, scan, write } = collection(t);
	writeFileSync(join(paths.originals, 'a.jpg'), 'a');
	scan();
	paths.originals = join(root, 'other');
	mkdirSync(paths.originals);
	writeFileSync(join(paths.originals, 'b.jpg'), 'b');
	write();
	const result = scan();
	assert.equal(result.counts.deleted, 0);
	assert.equal(result.counts.added, 1);
	paths.photos = join(root, 'offline');
	write();
	assert.equal(scan().state, 'failed');
	paths.photos = join(paths.originals, 'outputs');
	mkdirSync(paths.photos);
	write();
	assert.match(scan().error, /nested/);
});

test('reject nested junctions without accepting partial results', t => {
	const { paths, scan } = collection(t);
	writeFileSync(join(paths.originals, 'a.jpg'), 'a');
	assert.equal(scan().state, 'complete');
	symlinkSync(paths.photos, join(paths.originals, 'linked'), 'junction');
	assert.equal(scan().state, 'failed');
});

test('case-insensitive conversion collisions block baseline replacement', t => {
	const { paths, scan } = collection(t);
	writeFileSync(join(paths.originals, 'a.png'), 'a');
	scan();
	writeFileSync(join(paths.originals, 'A.HEIC'), 'b');
	const blocked = scan();
	assert.equal(blocked.state, 'blocked');
	assert.equal(blocked.counts.conflicts, 2);
	renameSync(join(paths.originals, 'A.HEIC'), join(paths.originals, 'b.HEIC'));
	assert.equal(scan().counts.added, 1);
});

test('settings preserve secrets, reject invalid limits and track affected output types', t => {
	const { paths, config, file, run, scan } = collection(t);
	writeFileSync(join(paths.originals, 'a.jpg'), 'a');
	writeFileSync(join(paths.originals, 'a.mov'), 'b');
	scan();
	const save = n => run(`$c = json_decode(json_encode($settings->load()));
		$c->processing->photo->quality = ${n};
		$c->processing->video->posterPercent = 25;
		$app->save($c); echo json_encode($app->status());`);
	assert.match(save(101).exception, /quality/);
	const saved = save(90);
	assert.equal(saved.config.processing.photo.quality, 90);
	assert.equal(JSON.stringify(saved).includes('private-test-only'), false);
	assert.deepEqual(JSON.parse(readFileSync(file)).connection, config.connection);
	const result = scan();
	assert.deepEqual(result.items.map(item => item.affected), [['media'], ['thumbnail']]);
	assert.equal(result.counts.settings, 2);
});

test('worker queue serialises scans and keeps completed reports readable', t => {
	const { run, paths } = collection(t);
	writeFileSync(join(paths.originals, 'a.jpg'), 'a');
	assert.equal(run('echo json_encode($app->scan(true));'), 1);
	assert.match(run('$app->scan();').exception, /queued/);
	const completed = run('$app->work(); echo json_encode($app->report(1));');
	assert.equal(completed.counts.added, 1);
	assert.equal(run('echo json_encode($app->status());').jobs[0].state, 'complete');
});

test('an interrupted worker releases the queue without replacing the successful snapshot', t => {
	const { run, paths, scan } = collection(t);
	writeFileSync(join(paths.originals, 'original.png'), 'original');
	assert.equal(scan().counts.added, 1);
	const job = run(`$id = $app->scan(true);
		$history->progress($id, 0, "original.png");
		$app->work();
		echo json_encode($app->status()['jobs'][0]);`);
	assert.equal(job.state, 'failed');
	assert.match(job.error, /interrupted/);
	assert.equal(scan().counts.unchanged, 1);
});

test('a changed configuration invalidates a queued scan and a lost manifest starts fresh', t => {
	const { root, paths, config, run, scan, write } = collection(t);
	writeFileSync(join(paths.originals, 'a.jpg'), 'a');
	assert.equal(scan().counts.added, 1);
	run('echo json_encode($app->scan(true));');
	config.processing = { video: { height: 720 } };
	write();
	assert.equal(run("$app->work(); echo json_encode($app->status()['jobs'][0]);").state, 'failed');
	renameSync(join(root, 'manager.sqlite'), join(root, 'previous.sqlite'));
	renameSync(join(paths.originals, 'a.jpg'), join(paths.originals, 'b.jpg'));
	const result = scan();
	assert.equal(result.counts.added, 1);
	assert.equal(result.counts.deleted, 0);
	assert.equal(result.counts.moved, 0);
});
