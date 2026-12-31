import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const bootstrap = fileURLToPath(new URL('../src/bootstrap.php', import.meta.url));

export function collection(t) {
	const root = mkdtempSync(join(tmpdir(), 'photo-manager-'));
	t.after(() => rmSync(root, { recursive: true, force: true }));
	const paths = {};
	for (const key of ['originals', 'photos', 'thumbnails']) {
		paths[key] = join(root, key);
		mkdirSync(paths[key]);
	}
	const file = join(root, 'manager.local.json');
	const config = { paths, connection: { password: 'private-test-only' } };
	const write = () => writeFileSync(file, JSON.stringify(config));
	write();
	function run(code) {
		const script = `require $argv[1];
			$history = new Manager\\History($argv[2]);
			$settings = new Manager\\Settings($argv[3], $argv[2] . "/sample");
			$app = new Manager\\Manager($settings, $history);
			try { ${code} } catch (Throwable $e) {echo json_encode(["exception" => $e->getMessage()]);}`;
		return JSON.parse(execFileSync('php', ['-r', script, bootstrap, root, file], { encoding: 'utf8' }));
	}
	function scan(operation = 'scan') {
		const job = run(`$id = $app->start('${operation}'); $job = $app->status()['jobs'][0];
			if ($job['counts']) $job += $app->report($id);
			echo json_encode($job);`);
		assert.equal(job.exception, undefined);
		return job;
	}
	return { root, file, paths, write, config, run, scan };
}
