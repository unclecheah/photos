import { test } from 'node:test';
import assert from 'node:assert/strict';
import { copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { collection } from './fixture.js';
import { progressText } from '../viewer/src/JobProgress.js';

function batch(t, fault) {
	const { paths, run, scan } = collection(t);
	for (const name of ['a', 'b']) {
		copyFileSync(new URL('../../viewer/src/sample/tiles/kyoto.webp', import.meta.url), join(paths.originals, name + '.webp'));
	}
	assert.equal(scan('generate').state, 'complete');
	const result = run(String.raw`
		[$roots] = Manager\Roots::verify($settings->load());
		$entries = Manager\Destinations::media($roots, $app->report(1));
		$connection = $settings->connection();
		$target = new class extends Manager\TransferTarget {
			public array $files = [], $sent = [], $sessions = [];
			public int $session = 0;
			public string $fault = '${fault}';
			public function reconnect(): void { $this->session++; }
			public function check(): void {}
			protected function size(string $path): ?int {
				return isset($this->files[$path]) ? strlen($this->files[$path]) : null;
			}
			public function hash(string $path): ?string {
				return isset($this->files[$path]) ? hash('sha256', $this->files[$path]) : null;
			}
			protected function send(string $source, string $temp): void {
				$name = basename($source);
				$this->sent[] = $name;
				$this->sessions[] = $this->session;
				$n = array_count_values($this->sent)[$name];
				if ($this->fault === 'fatal') throw new RuntimeException('Invalid certificate');
				if ($this->fault === 'website' ||
					($name === 'a.jpg' && match ($this->fault) {
						'always' => true, 'late' => $n <= 5, 'once', 'changed' => $n === 1, default => false
					}) || ($this->fault === 'late' && $name === 'a.jpg.webp' && $n <= 5)) {
					throw new Manager\TransferFailure('Upload failed (18)', 18);
				}
				$this->files[$temp] = file_get_contents($source);
			}
			protected function rename(string $temp, string $path): void {
				$this->files[$path] = $this->files[$temp];
				unset($this->files[$temp]);
				if ($this->fault === 'lost' && basename($path) === 'a.jpg') {
					throw new Manager\TransferFailure('No rename reply');
				}
			}
			protected function delete(string $path): void { unset($this->files[$path]); }
		};
		$ledger = $history->publication('fixture');
		$stale = "photos.unclecheah.com/data/photos/old.jpg";
		$target->files[$connection->map($stale)] = "old";
		$hash = hash('sha256', 'old');
		$ledger->stage('media', $stale, $hash);
		$ledger->record(1, 'media', $stale, 'upload', $hash);
		$messages = $delays = [];
		$wait = function ($s) use (&$delays, $connection, $target, $entries) {
			$delays[] = $s;
			if ($target->fault === 'changed') $target->files[$connection->map(array_key_first($entries))] = 'foreign';
		};
		$publisher = new Manager\Publisher($connection, $target, $ledger, $wait);
		$progress = function ($n, $text) use (&$messages) { $messages[] = $text; };
		$scopes = ['media'];
		if ($target->fault === 'website') {
			$scopes = ['branding', 'config'];
			$entries = (new Manager\Website(dirname($argv[1], 3)))->prepare($scopes);
		}
		$report = ['counts' => []];
		$error = null;
		try {
			$publisher->run(2, $report, $entries, $scopes, true, $progress, fn()=>null, fn()=>null);
		} catch (RuntimeException $e) { $error = $e->getMessage(); }
		$sent = $target->sent;
		$sessions = $target->sessions;
		$old = isset($target->files[$connection->map($stale)]);
		$resume = ['counts'=>[]];
		if ($target->fault === 'always') {
			$target->fault = '';
			$publisher->run(3, $resume, $entries, $scopes, true, $progress, fn()=>null, fn()=>null);
		}
		echo json_encode(compact('error','sent','sessions','delays','messages','old','resume') + $report);
	`);
	assert.equal(result.exception, undefined);
	return result;
}

test('other uploads finish before a fresh retry and the waiting thumbnail', t => {
	const r = batch(t, 'once');
	assert.equal(r.error, null);
	assert.deepEqual(r.sent, ['a.jpg', 'b.jpg', 'b.jpg.webp', 'a.jpg', 'a.jpg.webp']);
	assert.ok(r.sessions[3] > r.sessions[2]);
	assert.equal(r.counts.recovered, 1);
	assert.equal(r.counts.uploaded, 4);
	assert.equal(r.counts.held, 0);
	assert.equal(r.counts.failed, 0);
	assert.equal(r.old, false);
	assert.deepEqual(r.transfers[0].errors, ['Upload failed (18)']);
	assert.ok(r.transfers[0].done);
	const current = r.messages.find(text => text.startsWith('Retrying 1 of 5'));
	assert.match(progressText({ current }, 'Upload'), /^Retrying 1 of 5 .*a.jpg$/);
});

test('five failed retries preserve prior files and resume only the missing pair on the next run', t => {
	const r = batch(t, 'always');
	assert.match(r.error, /cleanup skipped/);
	assert.deepEqual(r.delays, [1, 2, 4, 8, 16]);
	assert.equal(r.sent.filter(name => name === 'a.jpg').length, 6);
	assert.ok(!r.sent.includes('a.jpg.webp'));
	assert.equal(r.transfers[0].errors.length, 6);
	assert.equal(r.transfers[2].held, true);
	assert.equal(r.counts.failed, 1);
	assert.equal(r.counts.held, 1);
	assert.equal(r.counts.toUpload, 2);
	assert.equal(r.counts.uploaded, 2);
	assert.equal(r.old, true);
	assert.equal(r.resume.counts.matched, 2);
	assert.equal(r.resume.counts.uploaded, 2);
	assert.equal(r.resume.counts.withdrawn, 1);
});

test('a released thumbnail gets its own retry allowance', t => {
	const r = batch(t, 'late');
	assert.equal(r.error, null);
	assert.equal(r.transfers[2].errors.length, 5);
	assert.equal(r.counts.recovered, 2);
	assert.equal(r.counts.toUpload, 0);
});

test('a lost rename reply is reconciled without sending a duplicate', t => {
	const r = batch(t, 'lost');
	assert.equal(r.error, null);
	assert.equal(r.sent.length, 4);
	assert.equal(r.counts.recovered, 1);
});

test('a changed destination stops retry and cleanup', t => {
	const r = batch(t, 'changed');
	assert.match(r.error, /Destination changed/);
	assert.equal(r.sent.length, 3);
	assert.equal(r.old, true);
});

for (const fault of ['fatal', 'website']) {
	test(fault + ' errors stop immediately', t => {
		const r = batch(t, fault);
		assert.match(r.error, /Invalid certificate|Upload failed/);
		assert.equal(r.sent.length, 1);
		assert.deepEqual(r.delays, []);
	});
}
