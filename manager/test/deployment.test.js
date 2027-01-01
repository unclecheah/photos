import { test } from 'node:test';
import assert from 'node:assert/strict';
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { collection } from './fixture.js';

const original = fileURLToPath(new URL('../../viewer/src/sample/tiles/kyoto.webp', import.meta.url));

// Model server-side faults between the verified hidden upload and the final listing.
function transfer(t) {
	const { run } = collection(t);
	return (fault, scope = 'media', replace = false) => run(String.raw`
		$target = new class extends Manager\TransferTarget {
			public array $files = [];
			public array $reads = [];
			public function check(): void {}
			protected function size(string $path): ?int {
				return isset($this->files[$path]) ? strlen($this->files[$path]) : null;
			}
			public function hash(string $path): ?string {
				if (!$this->exists($path)) return null;
				$this->reads[] = str_ends_with($path, '.part') ? 'temporary' : 'final';
				return hash('sha256', $this->files[$path]);
			}
			protected function send(string $source, string $temp): void {
				$this->files[$temp] = '${fault}' === 'corrupt' ? 'bad' : file_get_contents($source);
			}
			protected function rename(string $temp, string $path): void {
				$fault = '${fault}';
				if ($fault === 'refused') throw new RuntimeException('Rename refused');
				if ($fault !== 'missing') $this->files[$path] = match ($fault) {
					'short' => 'x', 'changed' => 'bad', default => $this->files[$temp]
				};
				if ($fault !== 'copied') unset($this->files[$temp]);
			}
			protected function delete(string $path): void { unset($this->files[$path]); }
		};
		$source = $argv[2] . '/new';
		file_put_contents($source, 'new');
		$path = 'folder/file';
		if (${replace}) $target->files[$path] = 'old';
		$error = null;
		try {
			$target->put($source, $path, hash('sha256', 'new'), ${replace} ? hash('sha256', 'old') : null, '${scope}');
		} catch (RuntimeException $e) { $error = $e->getMessage(); }
		echo json_encode(['error' => $error, 'reads' => $target->reads, 'published' => $target->files[$path] ?? null]);
	`);
}

test('new media verifies the hidden upload once and requires a complete rename with matching size', t => {
	const put = transfer(t);
	assert.deepEqual(put('ok'), { error: null, reads: ['temporary'], published: 'new' });
	const corrupt = put('corrupt');
	assert.match(corrupt.error, /Transfer verification failed/);
	assert.equal(corrupt.published, null);
	assert.match(put('refused').error, /Rename refused/);
	for (const fault of ['missing', 'short', 'copied']) assert.match(put(fault).error, /Final verification failed/);
});

test('media replacements check the old file and staged upload once, websites also verify after rename', t => {
	const put = transfer(t);
	assert.deepEqual(put('ok', 'media', true).reads, ['temporary', 'final']);
	for (const [scope, replace] of [['frontend', false], ['backend', false], ['config', false], ['branding', false]]) {
		assert.match(put('changed', scope, replace).error, /Final verification failed/);
	}
});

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
	assert.equal(scan('upload').counts.matched, 2);
	assert.equal(scan('verify-remote').state, 'blocked');
	assert.equal(scan('upload').state, 'blocked');
	assert.equal(readFileSync(file, 'utf8'), 'outside edit');
	assert.ok(!existsSync(join(site, 'a.webp')));
});

test('a move renames both managed files in place without transfers or deletes', t => {
	const { paths, scan, site } = setup(t);
	const src = join(paths.originals, 'a.webp');
	copyFileSync(original, src);
	scan('sync');
	renameSync(src, join(paths.originals, 'b.webp'));
	assert.equal(scan('generate').counts.removed, 2);
	assert.ok(existsSync(join(site, 'data/photos/a.jpg')));
	assert.equal(scan('plan-upload').counts.toMove, 2);
	const result = scan('upload');
	assert.equal(result.state, 'complete', result.error);
	assert.deepEqual(result.transfers.map(item => item.action), ['move','move']);
	assert.equal(result.counts.uploaded, 0);
	assert.equal(result.counts.withdrawn, 0);
	assert.equal(result.counts.relocated, 2);
	assert.match(result.transfers[1].from, /thumbnails\/a.jpg.webp$/);
	assert.equal(scan('upload').counts.matched, 2);
	assert.ok(!existsSync(join(site, 'data/photos/a.jpg')));
	assert.ok(existsSync(join(site, 'data/photos/b.jpg')));
	renameSync(join(paths.originals, 'b.webp'), join(paths.originals, '_b.webp'));
	assert.equal(scan('sync').state, 'failed');
	assert.ok(existsSync(join(site, 'data/photos/b.jpg')));
});

test('Upload uses the generated collection without rescanning originals, even after a failed Sync', t => {
	const { paths, scan, site } = setup(t);
	copyFileSync(original, join(paths.originals, 'a.webp'));
	mkdirSync(join(site, 'data/photos'), { recursive: true });
	const conflict = join(site, 'data/photos/a.jpg');
	writeFileSync(conflict, 'protected');
	assert.equal(scan('sync').state, 'blocked');
	renameSync(conflict, join(site, 'saved'));
	renameSync(join(paths.originals, 'a.webp'), join(paths.originals, '_away.webp'));
	const upload = scan('upload');
	assert.equal(upload.state, 'complete', upload.error);
	assert.equal(upload.counts.uploaded, 2);
	assert.equal(upload.stored, true);
	assert.equal(scan('sync').state, 'failed');
	assert.ok(existsSync(conflict));
});

test('preview needs no login and a no-op upload never opens a connection', t => {
	const { paths, scan, config, write, run } = setup(t);
	copyFileSync(original, join(paths.originals, 'a.webp'));
	scan('generate');
	config.connection = { protocol: 'ftps', host: 'example.invalid', user: 'fixture', home: '/', allowPublish: true };
	write();
	assert.equal(scan('plan-upload').counts.toUpload, 2);
	const offline = run(String.raw`
		$config = $settings->load();
		[$roots,$key] = Manager\Roots::verify($config);
		$ledger = $history->publication($config['target']['id'].':collection:'.$key);
		foreach (Manager\Destinations::media($roots, $app->report(1)) as $path => $entry) {
			$ledger->stage('media', $path, $entry['hash']);
			$ledger->record(1, 'media', $path, 'upload', $entry['hash']);
		}
		$id = $app->start('upload',false,null,[],true);
		echo json_encode($app->status()['jobs'][0] + $app->report($id));
	`);
	assert.equal(offline.state, 'complete', offline.error);
	assert.match(offline.message, /No connection/);
	assert.equal(offline.counts.matched, 2);
});

for (const operation of ['replace', 'remove', 'move']) {
	test('protect changed remote bytes during ' + operation, t => {
		const { paths, scan, site, config, write } = setup(t);
		const source = join(paths.originals, 'a.webp');
		copyFileSync(original, source);
		copyFileSync(original, join(paths.originals, 'b.webp'));
		scan('sync');
		const remote = join(site, 'data/photos/a.jpg');
		writeFileSync(remote, 'outside');
		if (operation === 'replace') {
			config.processing = { photo: { longEdge: 128 } };
			write();
		} else renameSync(source, join(paths.originals, operation === 'move' ? 'new.webp' : '_hidden.webp'));
		const result = scan('sync');
		assert.equal(result.state, 'failed', result.error);
		assert.match(result.error, /Destination changed|Move blocked/);
		assert.equal(readFileSync(remote, 'utf8'), 'outside');
		assert.ok(!existsSync(join(site, 'data/photos/new.jpg')));
	});
}

test('a deleted original requires generation and removes only its two managed outputs', t => {
	const { paths, scan, site } = setup(t);
	for (const name of ['a', 'b']) copyFileSync(original, join(paths.originals, name + '.webp'));
	scan('sync');
	renameSync(join(paths.originals, 'a.webp'), join(paths.originals, '_hidden.webp'));
	scan();
	assert.equal(scan('upload').state, 'blocked');
	scan('generate');
	const job = scan('upload');
	assert.equal(job.counts.withdrawn, 2);
	assert.equal(job.counts.uploaded, 0);
	assert.equal(job.counts.matched, 2);
	assert.ok(existsSync(join(site, 'data/photos/b.jpg')));
	assert.ok(!existsSync(join(site, 'data/photos/a.jpg')));
});

test('selected website sections use separate public and private roots, preserving unselected files and media', t => {
	const { paths, scan, base, site, deploy } = setup(t);
	const parts = ['backend', 'branding', 'config'];
	const preview = deploy(parts, true);
	assert.equal(preview.counts.toUpload, 9);
	assert.ok(!existsSync(site));
	const result = deploy(parts);
	assert.equal(result.state, 'complete', result.error);
	assert.equal(result.counts.uploaded, 9);
	const secret = readFileSync(join(base, 'photos-test/ChecksumKey.php'), 'utf8').match(/[a-f0-9]{64}/)[0];
	assert.ok(existsSync(join(base, 'photos-test/ChecksumApi.php')));
	assert.ok(!existsSync(join(site, 'api/ChecksumKey.php')));
	assert.ok(!readFileSync(join(site, 'api/checksums.php'), 'utf8').includes(secret));
	assert.ok(!JSON.stringify([preview, result]).includes(secret));
	assert.equal(deploy(['backend']).counts.uploaded, 0);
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
			if (str_starts_with($text,"Uploading 2 of 2") && $i===2) throw new RuntimeException("Simulated disconnect");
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

test('test host accepts the root, custom subfolders and independent private PHP folders', t => {
	const { config, write, base, deploy } = setup(t);
	for (const [folder, depth] of [['', 2], ['/alternate/gallery', 4], ['/photos-review', 3]]) {
		const publicRoot = 'test.unclecheah.com' + folder;
		const privateRoot = 'custom-' + depth + '/reader';
		config.connection = { protocol: 'local', publicRoot, privateRoot };
		write();
		const job = deploy(['backend']);
		assert.equal(job.state, 'complete', job.error);
		const api = readFileSync(join(base, publicRoot, 'api/list.php'), 'utf8');
		const checksums = readFileSync(join(base, publicRoot, 'api/checksums.php'), 'utf8');
		assert.ok(checksums.includes("dirname(__DIR__, " + depth + ") . '/" + privateRoot + "'"));
		assert.ok(api.includes("dirname(__DIR__, " + depth + ") . '/" + privateRoot + "'"));
		assert.ok(existsSync(join(base, privateRoot, 'GalleryApi.php')));
	}
});

test('a protected homepage blocks the entire deployment to an existing root', t => {
	const { config, write, base, deploy } = setup(t);
	const publicRoot = 'test.unclecheah.com';
	config.connection = { protocol: 'local', publicRoot, privateRoot: 'private-test' };
	write();
	const root = join(base, publicRoot);
	mkdirSync(root, { recursive: true });
	writeFileSync(join(root, 'index.html'), 'existing site');
	writeFileSync(join(root, 'unrelated.txt'), 'untouched');
	const job = deploy(['frontend', 'backend', 'config']);
	assert.equal(job.state, 'blocked', job.error);
	assert.equal(job.counts.uploaded, 0);
	assert.equal(readFileSync(join(root, 'index.html'), 'utf8'), 'existing site');
	assert.equal(readFileSync(join(root, 'unrelated.txt'), 'utf8'), 'untouched');
	assert.ok(!existsSync(join(root, 'assets')));
	assert.ok(!existsSync(join(base, 'private-test')));
});

test('hosted root deployment requires an exact path confirmation before queueing', t => {
	const { run } = setup(t);
	const result = run(`$profile = $app->profiles()['profiles'][1];
		$profile['revision'] = $app->profiles()['revision'];
		$profile['publicRoot'] = '/test.unclecheah.com/';
		$profile['privateRoot'] = 'custom-php';
		$profile['user'] = 'fixture';
		$app->configure('profile', $profile);
		echo json_encode($settings->load()['target']);`);
	assert.equal(result.publicRoot, 'test.unclecheah.com');
	assert.equal(result.privateRoot, 'custom-php');
	assert.equal(result.publish, false);
	const { config, write, run: queue } = setup(t);
	config.connection = { protocol: 'ftps', host: 'example.invalid', publicRoot: result.publicRoot, allowPublish: true };
	write();
	const attempt = folder => queue(`echo json_encode($app->start('deploy',true,null,['backend'],true,0,'${folder}'));`);
	assert.match(attempt('').exception, /Website root warning/);
	assert.match(attempt('somewhere.else').exception, /confirm-root=test\.unclecheah\.com/);
	assert.equal(attempt(result.publicRoot), 1);
});
