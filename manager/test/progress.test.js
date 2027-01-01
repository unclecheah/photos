import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { cpSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { setImmediate } from 'node:timers/promises';
import { forwardServerLog } from '../php-log.mjs';
import { JobProgress, progressText } from '../viewer/src/JobProgress.js';
import { collection } from './fixture.js';

test('only routine PHP connection messages are hidden, including split Windows lines', async () => {
	const input = new PassThrough();
	const output = new PassThrough();
	const closed = once(forwardServerLog(input, output), 'close');
	const prefix = '[Fri Jan  1 13:52:44 2027] 127.0.0.1:63948 ';
	input.write(prefix + 'Accep');
	input.write('ted\r\n' + prefix + 'Closing\r');
	input.write('\n' + prefix + '[500]: GET /api/status\n');
	input.end('PHP Warning: Closing\nPHP Fatal error: example');
	await closed;
	assert.equal(output.read().toString(), prefix + '[500]: GET /api/status\nPHP Warning: Closing\nPHP Fatal error: example\n');
});

test('real PHP progress requests leave the terminal quiet and respect local API access', { timeout: 15000 }, async t => {
	const { root } = collection(t);
	const cwd = join(root, 'manager');
	mkdirSync(cwd);
	for (const folder of ['manager/src', 'manager/public', 'photos']) {
		cpSync(new URL('../../' + folder, import.meta.url), join(root, folder), { recursive: true });
	}
	const php = spawn('php', ['-S', '127.0.0.1:0', '-t', 'public', 'public/index.php'], { cwd, windowsHide: true });
	const log = new PassThrough();
	let raw = '', forwarded = '';
	php.stderr.on('data', chunk => { raw += chunk; });
	log.on('data', chunk => { forwarded += chunk; });
	const lines = forwardServerLog(php.stderr, log);
	try {
		const [line] = await once(log, 'data', { signal: t.signal });
		const origin = line.toString().match(/http:\/\/127\.0\.0\.1:\d+/)[0];
		const url = origin + '/api/progress';
		assert.equal((await fetch(url)).status, 403);
		for (let i = 0; i < 5; i++) {
			const response = await fetch(url, { headers: { 'X-Photo-Manager': 'local' } });
			assert.deepEqual(await response.json(), { active: null });
		}
	} finally {
		if (php.kill()) await once(php, 'close');
		lines.close();
	}
	assert.match(raw, /Accepted/);
	assert.match(raw, /Closing/);
	assert.match(forwarded, /Development Server/);
	assert.doesNotMatch(forwarded, /Accepted|Closing/);
});

test('active job lookup contains only progress and disappears after completion', t => {
	const { run } = collection(t);
	const [queued, running, idle] = run(`
		$id = $app->start("check", true);
		$queued = $app->active();
		$history->progress($id, 2, "Checking 3 of 40 · a.jpg");
		$running = $app->active();
		$history->finish($id, "complete", null);
		echo json_encode([$queued, $running, $app->active()]);`);
	assert.equal(queued.state, 'queued');
	assert.deepEqual(Object.keys(running).sort(), ['checked','current','id','operation','state']);
	assert.equal(progressText(running, 'Upload'), 'Checking 3 of 40 · a.jpg');
	assert.equal(idle, null);
});

test('polls serially, ignores stale replies and requests one final refresh', async t => {
	t.mock.timers.enable({ apis: ['setTimeout'] });
	const reads = [], shown = [];
	let finished = 0;
	const monitor = new JobProgress(() => new Promise(resolve => reads.push(resolve)),
		job => shown.push(job.id), () => finished++, assert.fail);
	monitor.watch({ id: 1 });
	t.mock.timers.tick(15000);
	assert.equal(reads.length, 1);
	monitor.watch({ id: 2 });
	reads[0]({ active: { id: 1 } });
	await setImmediate();
	t.mock.timers.tick(1500);
	reads[1]({ active: { id: 2 } });
	await setImmediate();
	t.mock.timers.tick(1500);
	reads[2]({ active: null });
	await setImmediate();
	t.mock.timers.tick(60000);
	assert.deepEqual(shown, [1, 2, 2]);
	assert.equal(finished, 1);
	assert.equal(reads.length, 3);
});

test('only pending files contribute to the upload count after checking', t => {
	const { run } = collection(t);
	const messages = run(`
		$connection = $settings->connection();
		$publisher = new Manager\\Publisher($connection, $connection->open(), $history->publication("test"));
		$website = new Manager\\Website(dirname($argv[1], 3));
		$entries = $website->prepare(["branding", "config"]);
		$log = [];
		$progress = function ($n, $message) use (&$log) { $log[] = $message; };
		$report = ["counts"=>[]];
		$publisher->run(1, $report, array_slice($entries, 0, 1, true), ["branding"], true, $progress, fn()=>null, fn()=>null);
		$log = [];
		$report = ["counts"=>[]];
		$publisher->run(2, $report, $entries, ["branding","config"], true, $progress, fn()=>null, fn()=>null);
		echo json_encode($log);`);
	assert.equal(messages.length, 3, messages.exception);
	assert.match(messages[0], /^Checking 1 of 2/);
	assert.match(messages[1], /^Checking 2 of 2/);
	assert.match(messages[2], /^Uploading 1 of 1 · 2 checked · 1 matched · .*viewer.json$/);
});

test('the final checked count includes media and thumbnails even when both match', t => {
	const { paths, scan } = collection(t);
	cpSync(new URL('../../viewer/src/sample/tiles/kyoto.webp', import.meta.url), join(paths.originals, 'one.webp'));
	const first = scan('sync');
	assert.equal(first.checked, 2, first.error);
	assert.equal(first.counts.uploaded, 2);
	const next = scan('upload');
	assert.equal(next.checked, 2, next.error);
	assert.equal(next.counts.matched, 2);
	assert.equal(next.counts.uploaded, 0);
});
