import { test } from 'node:test';
import assert from 'node:assert/strict';
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { collection } from './fixture.js';

const original = fileURLToPath(new URL('../../viewer/src/sample/tiles/kyoto.webp', import.meta.url));

function setup(t) {
	const fixture = collection(t);
	const base = join(fixture.root, 'rehearsal');
	const site = join(base, 'test.unclecheah.com', 'photos-review');
	const deploy = (sections, preview = false) => fixture.run(`$id = $app->start("${preview ? 'plan-website' : 'deploy'}",false,null,${JSON.stringify(sections)});
		$job = $app->status()['jobs'][0]; echo json_encode($job + $app->report($id));`);
	return { ...fixture, base, site, deploy };
}

test('preview, sync, no-op upload, missing remote file and verifying a changed destination', t => {
	const { paths, scan, site } = setup(t);
	copyFileSync(original, join(paths.originals, 'a.webp'));
	assert.equal(scan('upload').state, 'blocked');
	scan('generate');
	const plan = scan('plan-upload');
	assert.equal(plan.counts.toUpload, 2);
	assert.ok(!existsSync(site));
	const first = scan('sync');
	assert.equal(first.state, 'complete', first.error);
	assert.equal(first.counts.uploaded, 2);
	assert.match(first.transfers[0].destination, /data\/photos\/a.jpg$/);
	assert.match(first.transfers[1].destination, /data\/thumbnails\/a.jpg.webp$/);
	assert.equal(scan('upload').counts.uploaded, 0);
	const file = join(site, 'data/photos/a.jpg');
	renameSync(file, join(site, 'moved.jpg'));
	assert.equal(scan('verify-remote').state, 'blocked');
	assert.equal(scan('upload').counts.uploaded, 1);
	writeFileSync(file, 'outside edit');
	assert.equal(scan('upload').state, 'blocked');
	assert.equal(readFileSync(file, 'utf8'), 'outside edit');
	assert.ok(!existsSync(join(site, 'a.webp')));
});

test('a move publishes the replacement pair before removing a prior, locally cleaned pair', t => {
	const { paths, scan, site } = setup(t);
	const src = join(paths.originals, 'a.webp');
	copyFileSync(original, src);
	scan('sync');
	renameSync(src, join(paths.originals, 'b.webp'));
	assert.equal(scan('generate').counts.removed, 2);
	assert.ok(existsSync(join(site, 'data/photos/a.jpg')));
	assert.equal(scan('plan-upload').counts.toRemove, 2);
	const result = scan('upload');
	assert.equal(result.state, 'complete', result.error);
	assert.deepEqual(result.transfers.map(item => item.action), ['upload','upload','remove','remove']);
	assert.match(result.transfers[2].destination, /thumbnails\/a.jpg.webp$/);
	assert.ok(!existsSync(join(site, 'data/photos/a.jpg')));
	assert.ok(existsSync(join(site, 'data/photos/b.jpg')));
	renameSync(join(paths.originals, 'b.webp'), join(paths.originals, '_b.webp'));
	assert.equal(scan('sync').state, 'failed');
	assert.ok(existsSync(join(site, 'data/photos/b.jpg')));
});

test('selected website sections use separate public and private roots, preserving unselected files and media', t => {
	const { paths, scan, base, site, deploy } = setup(t);
	const parts = ['backend', 'branding', 'config'];
	const preview = deploy(parts, true);
	assert.equal(preview.counts.toUpload, 6);
	assert.ok(!existsSync(site));
	const result = deploy(parts);
	assert.equal(result.state, 'complete', result.error);
	assert.equal(result.counts.uploaded, 6);
	assert.ok(existsSync(join(base, 'photos-test/GalleryApi.php')));
	assert.ok(existsSync(join(site, 'api/list.php')));
	assert.ok(!existsSync(join(site, 'GalleryApi.php')));
	assert.ok(!existsSync(join(base, 'public_html')));
	assert.ok(!existsSync(join(base, 'photos.unclecheah.com')));
	assert.ok(!existsSync(join(site, 'index.html')));
	const logo = join(site, 'images/uc-marble-sm.png');
	writeFileSync(logo, 'unselected');
	copyFileSync(original, join(paths.originals, 'a.webp'));
	const settings = join(site, 'config/viewer.json');
	const before = statSync(settings).mtimeMs;
	assert.equal(scan('sync').counts.uploaded, 2);
	assert.equal(statSync(settings).mtimeMs, before);
	assert.equal(deploy(['config']).counts.matched, 1);
	assert.equal(readFileSync(logo, 'utf8'), 'unselected');
	assert.ok(existsSync(join(site, 'data/photos/a.jpg')));
	assert.equal(deploy(['branding']).state, 'blocked');
	assert.match(deploy(['../manager']).exception, /sections/);
});

test('unowned destination conflicts stop all transfers before any overwrite', t => {
	const { paths, site, scan } = setup(t);
	copyFileSync(original, join(paths.originals, 'a.webp'));
	mkdirSync(join(site, 'data/thumbnails'), { recursive: true });
	const unrelated = join(site, 'data/thumbnails/a.jpg.webp');
	writeFileSync(unrelated, 'unmanaged');
	const job = scan('sync');
	assert.equal(job.state, 'blocked');
	assert.equal(job.counts.blocked, 1);
	assert.equal(readFileSync(unrelated, 'utf8'), 'unmanaged');
	assert.ok(!existsSync(join(site, 'data/photos/a.jpg')));
});

test('failure after a verified transfer resumes from the next file without rewriting the first', t => {
	const { paths, scan, run } = setup(t);
	copyFileSync(original, join(paths.originals, 'a.webp'));
	scan('generate');
	const failure = run(`
		$config=$settings->load();
		[$roots,$key]=Manager\\Roots::verify($config);
		$connection=$settings->connection();
		$entries=Manager\\Destinations::media($roots,$app->report(1));
		$ledger=$history->publication($config['target']['id'].':collection:'.$key);
		$publisher=new Manager\\Publisher($connection,$connection->open(),$ledger);
		$report=['counts'=>[]];
		$publisher->run(2,$report,$entries,['media'],true,function ($i,$text) {
			if (str_starts_with($text,"Upload") && $i===1) throw new RuntimeException("Simulated disconnect");
		},fn()=>null,fn()=>null);`);
	assert.match(failure.exception, /Simulated disconnect/);
	const retry = scan('upload');
	assert.equal(retry.counts.uploaded, 1);
	assert.equal(retry.counts.matched, 1);
});

test('private profile redaction and explicit publishing confirmation apply before opening a connection', t => {
	const { config, run, write } = setup(t);
	config.connection = { protocol: 'ftps', host: 'example.invalid', user: 'sensitive-login', passwordEnv: 'SECRET_REFERENCE', allowPublish: true };
	write();
	const status = run('echo json_encode($app->status());');
	assert.doesNotMatch(JSON.stringify(status), /sensitive-login|SECRET_REFERENCE/);
	assert.match(run('$app->start("upload");').exception, /confirmation/);
	assert.match(run('$app->start("deploy",false,null,["backend"]);').exception, /confirmation/);
	assert.match(run('Manager\\Destinations::check("media", "photos.unclecheah.com/data/photos/../manager.jpg");').exception, /Invalid/);
});
