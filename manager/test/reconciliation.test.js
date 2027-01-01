import { test } from 'node:test';
import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { collection } from './fixture.js';

function manual(t, names = ['a']) {
	const f = collection(t);
	const { paths, root, run, scan } = f;
	for (const name of names) copyFileSync(new URL('../../viewer/src/sample/tiles/kyoto.webp', import.meta.url), join(paths.originals, name + '.webp'));
	assert.equal(scan('generate').state, 'complete');
	const data = join(root, 'rehearsal/test.unclecheah.com/photos-review/data');
	for (const folder of ['photos', 'thumbnails']) mkdirSync(join(data, folder), { recursive: true });
	const copy = name => {
		const folder = name.endsWith('.webp') ? 'thumbnails' : 'photos';
		const remote = join(data, folder, name);
		copyFileSync(join(paths[folder], name), remote);
		return remote;
	};
	const register = id => run(`
		$id = $app->start('reconcile', true, null, [], true, ${id});
		$app->work();
		$job = $app->status()['jobs'][0];
		echo json_encode($job + $app->report($id));`);
	const records = () => run(String.raw`
		$c = $settings->load();
		[, $key] = Manager\Roots::verify($c);
		echo json_encode(array_values($history->publication($c['target']['id'].':collection:'.$key)->files(['media'])));`);
	return { ...f, data, copy, register, records };
}

test('manual copies remain protected until confirmed, then Upload skips the pair offline', t => {
	const { copy, scan, run, register, records, data } = manual(t);
	const file = copy('a.jpg');
	copy('a.jpg.webp');
	const before = statSync(file).mtimeMs;
	writeFileSync(join(data, 'photos', 'unrelated.jpg'), 'unrelated');
	assert.equal(scan('upload').counts.blocked, 2);
	assert.equal(scan('verify-remote').counts.blocked, 2);
	assert.equal(records().length, 0);
	assert.match(run('$app->start("reconcile");').exception, /Preview/);
	const plan = scan('plan-reconcile');
	assert.equal(plan.counts.eligible, 2);
	assert.equal(plan.transfers.length, 2);
	assert.equal(records().length, 0);
	const done = register(plan.id);
	assert.equal(done.state, 'complete', done.error);
	assert.equal(done.counts.registered, 2);
	assert.ok(records().every(r => r.verified && !r.staged));
	assert.equal(records().length, 2);
	assert.equal(statSync(file).mtimeMs, before);
	assert.equal(readFileSync(join(data, 'photos', 'unrelated.jpg'), 'utf8'), 'unrelated');
	const retry = scan('upload');
	assert.match(retry.message, /No connection/);
	assert.equal(retry.counts.matched, 2);
	assert.equal(scan('plan-reconcile').counts.managed, 2);
});

test('registers exact matches alongside missing and different files without touching either', t => {
	const { copy, scan, register, records, data } = manual(t, ['a', 'b']);
	copy('a.jpg');
	copy('a.jpg.webp');
	const different = copy('b.jpg');
	writeFileSync(different, 'outside');
	const plan = scan('plan-reconcile');
	assert.equal(plan.counts.different, 1);
	assert.equal(plan.counts.missingRemote, 1);
	assert.equal(register(plan.id).counts.registered, 2);
	assert.equal(records().length, 2);
	assert.equal(readFileSync(different, 'utf8'), 'outside');
	assert.throws(() => statSync(join(data, 'thumbnails', 'b.jpg.webp')), { code: 'ENOENT' });
	assert.equal(scan('upload').counts.blocked, 1);
});

test('a changed destination, superseded preview or switched profile cannot authorise registration', t => {
	const { copy, scan, register, records, config, write } = manual(t);
	const file = copy('a.jpg');
	copy('a.jpg.webp');
	const first = scan('plan-reconcile');
	const second = scan('plan-reconcile');
	assert.match(register(first.id).exception, /newer job/i);
	writeFileSync(file, 'different');
	assert.match(register(second.id).error, /changed/i);
	assert.equal(records().length, 0);
	const third = scan('plan-reconcile');
	config.connection = { protocol: 'local', publicRoot: 'other.org/gallery', privateRoot: 'private' };
	write();
	assert.match(register(third.id).exception, /new preview/);
});

test('a staged match is recovered while paths owned by another collection stay separate', t => {
	const { run, scan, copy, register, records } = manual(t);
	copy('a.jpg');
	copy('a.jpg.webp');
	run(String.raw`
		$c = $settings->load();
		[, $key] = Manager\Roots::verify($c);
		$prefix = $c['target']['id'].':collection:';
		$hash = $app->report(1)['items'][0]['outputs']['media']['hash'];
		$history->publication($prefix.$key)->stage('media','photos.unclecheah.com/data/photos/a.jpg',$hash);
		$history->publication($prefix.'other')->stage('media','photos.unclecheah.com/data/thumbnails/a.jpg.webp',$hash);
		echo 'true';`);
	const plan = scan('plan-reconcile');
	assert.equal(plan.counts.otherCollection, 1);
	assert.equal(register(plan.id).counts.registered, 1);
	const stored = records();
	assert.equal(stored.length, 1);
	assert.ok(stored[0].verified && !stored[0].staged);
});

test('failed database writes roll back every registration and a fresh run can retry', t => {
	const { run, scan, copy, register, records } = manual(t);
	copy('a.jpg');
	copy('a.jpg.webp');
	const plan = scan('plan-reconcile');
	run(`$db = new PDO('sqlite:' . $argv[2] . '/manager.sqlite');
		$db->exec("CREATE TRIGGER fail_log BEFORE INSERT ON transfer_log WHEN NEW.path LIKE '%.webp' BEGIN SELECT RAISE(ABORT,'fail'); END");
		echo 'true';`);
	assert.equal(register(plan.id).state, 'failed');
	assert.equal(records().length, 0);
	run(`$db = new PDO('sqlite:' . $argv[2] . '/manager.sqlite'); $db->exec("DROP TRIGGER fail_log"); echo 'true';`);
	assert.equal(register(scan('plan-reconcile').id).counts.registered, 2);
});
