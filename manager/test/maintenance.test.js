import { test } from 'node:test';
import assert from 'node:assert/strict';
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { collection } from './fixture.js';

const original = fileURLToPath(new URL('../../viewer/src/sample/tiles/kyoto.webp', import.meta.url));

function setup(t) {
	const f = collection(t);
	const { root, paths, run, scan } = f;
	const site = join(root, 'rehearsal/test.unclecheah.com/photos-review');
	const local = join(paths.photos, 'photo.jpg');
	const remote = join(site, 'data/photos/photo.jpg');
	const source = join(paths.originals, 'photo.webp');
	copyFileSync(original, source);
	const job = scan('sync');
	assert.equal(job.state, 'complete', job.error);
	const apply = (op, id, queue = false) => run(`
		$id = $app->start("${op}", ${queue}, null, [], true, ${id});
		if (${queue}) $app->work();
		echo json_encode($app->status()['jobs'][0] + $app->report($id));`);
	const perform = op => {
		const preview = scan('plan-' + op);
		assert.equal(preview.state, 'complete', preview.error);
		const result = apply(op, preview.id, true);
		assert.equal(result.state, 'complete', result.error ?? result.exception);
		return result;
	};
	return { ...f, site, local, remote, source, apply, perform };
}

test('reset requires a fresh confirmed preview, keeps the website, originals and unrelated files, resets comparison', t => {
	const { scan, run, site, local, remote, source, apply, paths } = setup(t);
	const page = join(site, 'index.html');
	const other = join(paths.photos, 'other.jpg');
	writeFileSync(page, 'viewer');
	writeFileSync(other, 'unmanaged');
	assert.match(run('$app->start("reset-collection");').exception, /Preview/);
	const plan = scan('plan-reset-collection');
	assert.equal(plan.counts.affected, 4);
	assert.equal(plan.counts.local, 2);
	assert.equal(plan.counts.destination, 2);
	assert.ok(existsSync(local) && existsSync(remote));
	assert.match(apply('clear-local', plan.id).exception, /preview/);
	const result = apply('reset-collection', plan.id, true);
	assert.equal(result.counts.completed, 4, result.error);
	assert.ok(!existsSync(local) && !existsSync(remote));
	assert.ok(existsSync(source) && existsSync(page) && existsSync(other));
	assert.equal(scan().counts.added, 1);
	assert.equal(scan('sync').counts.uploaded, 2);
	assert.match(apply('reset-collection', plan.id).exception, /newer/);
});

test('clear local, clear remote and full rebuild operate independently', t => {
	const { scan, local, remote, perform } = setup(t);
	assert.equal(perform('clear-local').counts.completed, 2);
	assert.ok(!existsSync(local) && existsSync(remote));
	assert.equal(perform('rebuild-all').counts.completed, 2);
	assert.equal(perform('rebuild-all').counts.completed, 2);
	assert.equal(scan('verify-remote').counts.matched, 2);
	assert.equal(perform('clear-remote').counts.completed, 2);
	assert.ok(existsSync(local) && !existsSync(remote));
	assert.equal(scan('upload').counts.uploaded, 2);
});

test('reset preflight protects modified files and rejects changed source inventories', t => {
	const { scan, source, local, remote, apply } = setup(t);
	const plan = scan('plan-reset-collection');
	renameSync(source, source + '.hidden');
	assert.equal(apply('reset-collection', plan.id).state, 'failed');
	assert.ok(existsSync(local) && existsSync(remote));
	assert.equal(scan().state, 'failed');
	writeFileSync(local, 'external');
	assert.match(scan('plan-reset-collection').error, /Protected local/);
	assert.ok(existsSync(remote));
	writeFileSync(remote, 'external');
	assert.match(scan('plan-reset-collection').error, /Protected destination/);
});

test('remote preview checks presence and removal stops at the first modified file, keeping its ownership', t => {
	const { scan, remote, apply, local, site } = setup(t);
	const thumb = join(site, 'data/thumbnails/photo.jpg.webp');
	const originalBytes = readFileSync(remote);
	writeFileSync(remote, 'outside edit');
	const plan = scan('plan-clear-remote');
	assert.equal(plan.state, 'complete', plan.error);
	assert.equal(plan.counts.affected, 2);
	assert.match(plan.message, /verified just before deletion/);
	assert.ok(existsSync(thumb));
	const result = apply('clear-remote', plan.id);
	assert.equal(result.state, 'failed');
	assert.match(result.error, /Destination changed before removal/);
	assert.equal(result.counts.completed, 1);
	assert.equal(readFileSync(remote, 'utf8'), 'outside edit');
	assert.ok(!existsSync(thumb) && existsSync(local));
	writeFileSync(remote, originalBytes);
	const retry = scan('plan-clear-remote');
	assert.equal(retry.counts.affected, 1);
	assert.equal(apply('clear-remote', retry.id, true).counts.completed, 1);
});

test('remote cleanup rejects a changed file list before deletion and protects edits made after preview', t => {
	const { scan, remote, site, apply } = setup(t);
	const thumb = join(site, 'data/thumbnails/photo.jpg.webp');
	const preview = scan('plan-clear-remote');
	renameSync(remote, remote + '.saved');
	assert.match(apply('clear-remote', preview.id).error, /new preview/);
	assert.ok(existsSync(thumb));
	const missing = scan('plan-clear-remote');
	assert.equal(missing.missing, 1);
	renameSync(remote + '.saved', remote);
	assert.match(apply('clear-remote', missing.id).error, /new preview/);
	const next = scan('plan-clear-remote');
	writeFileSync(thumb, 'new thumbnail');
	const stopped = apply('clear-remote', next.id);
	assert.equal(stopped.state, 'failed');
	assert.equal(stopped.counts.completed, 0);
	assert.equal(readFileSync(thumb, 'utf8'), 'new thumbnail');
	assert.ok(existsSync(remote));
});

test('remote cleanup binds recorded versions to the preview and accepts a staged replacement on retry', t => {
	const { scan, remote, apply, run, site } = setup(t);
	const plan = scan('plan-clear-remote');
	const result = run(String.raw`
		$config = $settings->load();
		[, $collection] = Manager\Roots::verify($config);
		$ledger = $history->publication($config['target']['id'] . ':collection:' . $collection);
		$ledger->stage('media', 'photos.unclecheah.com/data/photos/photo.jpg', hash('sha256', 'staged'));
		echo 'true';`);
	assert.equal(result, true);
	assert.match(apply('clear-remote', plan.id).error, /new preview/);
	assert.ok(existsSync(join(site, 'data/thumbnails/photo.jpg.webp')));
	writeFileSync(remote, 'staged');
	const retry = scan('plan-clear-remote');
	const job = apply('clear-remote', retry.id);
	assert.equal(job.state, 'complete', job.error);
	assert.equal(job.counts.completed, 2);
	assert.ok(!existsSync(remote));
});

test('clear history retains ownership and baseline, and explicit cleanup works with an empty source', t => {
	const { run, scan, perform, source } = setup(t);
	assert.equal(perform('clear-history').counts.completed, 1);
	assert.equal(run('echo json_encode($app->status());').jobs.length, 1);
	assert.equal(scan().counts.unchanged, 1);
	assert.equal(scan('verify-remote').counts.matched, 2);
	renameSync(source, source + '.hidden');
	assert.equal(perform('reset-collection').counts.completed, 4);
});

test('changing the deployment mapping invalidates a preview and leaves the first destination alone', t => {
	const { config, write, scan, remote, local, apply } = setup(t);
	const first = scan('plan-clear-remote');
	config.connection = { protocol: 'local', publicRoot: 'second.org/gallery', privateRoot: 'private-b' };
	write();
	assert.match(apply('clear-remote', first.id).exception, /preview/);
	assert.equal(scan('plan-clear-remote').counts.affected, 0);
	assert.ok(existsSync(remote) && existsSync(local));
	config.connection = { protocol: 'local' };
	write();
	assert.equal(scan('plan-clear-remote').counts.affected, 2);
});

test('custom paths resolve private PHP, preserve the project template and reject unsafe roots', t => {
	const { config, root, write, run } = collection(t);
	config.connection = { protocol: 'local', publicRoot: 'example.org/site/gallery', privateRoot: 'private/reader' };
	write();
	const result = run('$id=$app->start("deploy",false,null,["backend"]); echo json_encode($app->status()["jobs"][0]);');
	assert.equal(result.state, 'complete', result.error);
	const api = readFileSync(join(root,'rehearsal/example.org/site/gallery/api/list.php'),'utf8');
	assert.ok(api.includes("dirname(__DIR__, 4) . '/private/reader'"));
	assert.ok(existsSync(join(root,'rehearsal/private/reader/GalleryApi.php')));
	for (const [pub, priv] of [['../escape','private'], ['test.unclecheah.com','test.unclecheah.com/php'], ['example.org','public_html/php'], ['site/public','site/private']]) {
		config.connection = {publicRoot:pub, privateRoot:priv};
		write();
		assert.ok(run('echo json_encode($app->status());').exception);
	}
});

test('named profiles switch independently, redact secrets and preserve saved collection folders', t => {
	const { root, run, config, file } = collection(t);
	const call = values => run(`$p=json_decode(base64_decode("${Buffer.from(JSON.stringify(values)).toString('base64')}"),true);
		$p["revision"]=$app->profiles()["revision"]; $app->configure("profile",$p);
		echo json_encode([$app->profiles(),$app->status()]);`);
	const profile = { key:'new', name:'Spare', protocol:'ftps', host:'example.org', port:21, home:'/', user:'user-test',
		publicRoot:'example.org/gallery', privateRoot:'photo-php', allowPublish:true };
	const [data, status] = call(profile);
	assert.equal(status.config.target.name,'Spare');
	assert.equal(status.config.target.publish,false);
	assert.equal(call({key:'local'})[1].config.target.protocol,'local');
	assert.equal(call({...profile,key:data.active})[1].config.target.id,status.config.target.id);
	assert.deepEqual(JSON.parse(readFileSync(file)).paths,config.paths);
	for (const folder of Object.keys(config.paths)) mkdirSync(join(root,'sample',folder),{recursive:true});
	for (const sample of [true,false]) {
		const result = run(`$app->configure("collection",["sample"=>${sample}]); echo json_encode($settings->load());`);
		assert.equal(result.sample,sample);
	}
	if (process.platform !== 'win32') return;
	const [saved, current] = call({...profile,key:data.active,password:'temporary-test-only'});
	assert.equal(current.config.target.publish,true);
	assert.doesNotMatch(JSON.stringify([saved,current]),/temporary-test-only|protectedPassword/);
	assert.doesNotMatch(readFileSync(file,'utf8'),/temporary-test-only/);
	assert.match(call({...profile,key:data.active,host:'new.example.org'}).exception,/destination changed/);
	assert.equal(run(`$settings->connection()->open();echo "true";`),true);
	assert.equal(call({...profile,key:data.active,forget:true})[1].config.target.publish,false);
});
