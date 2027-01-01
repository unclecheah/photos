<?php
declare(strict_types=1);

namespace Manager;

use RuntimeException;

final class Publisher
{
	public function __construct(
		private Connection $connection,
		private TransferTarget $target,
		private Publication $ledger
	) {}

	public function run(int $id, array &$report, array $entries, array $scopes, bool $write,
		callable $progress, callable $guard, callable $beforeRemoval): void
	{
		$owned = $this->ledger->files($scopes);
		$this->target->check();
		$report['transfers'] = [];
		$counts = &$report['counts'];
		$counts += ['uploaded' => 0, 'withdrawn' => 0, 'matched' => 0, 'toUpload' => 0, 'toRemove' => 0, 'blocked' => 0];
		$jobs = [];
		foreach (array_keys($entries) as $path) {
			if (!in_array($entries[$path]['scope'], $scopes, true)) throw new RuntimeException('Unexpected transfer scope.');
		}
		$stale = array_keys(array_diff_key($owned, $entries));
		usort($stale, static fn($a, $b) => (int)str_contains($b, '/data/thumbnails/') <=> (int)str_contains($a, '/data/thumbnails/'));
		// Complete preflight before the first write. Never adopt an unrelated file, even with identical bytes.
		$paths = [...array_keys($entries), ...$stale];
		$total = count($paths);
		foreach ($paths as $index => $path) {
			$entry = $entries[$path] ?? null;
			$record = $owned[$path] ?? null;
			$scope = $entry['scope'] ?? $record['scope'];
			Destinations::check($scope, $path);
			$destination = $this->connection->map($path);
			$progress($index, 'Checking ' . ($index + 1) . " of $total · $destination");
			$current = $this->target->hash($destination);
			$expected = $entry['hash'] ?? null;
			if ($current && (!$record || !in_array($current, [$record['verified'], $record['staged']], true))) {
				$action = 'protected';
				$counts['blocked']++;
			} elseif (!$entry) {
				$action = $current ? 'remove' : 'absent';
				if ($current) $counts['toRemove']++;
			} elseif ($current !== $expected) {
				$action = $current ? 'replace' : 'upload';
				$counts['toUpload']++;
			} else {
				$action = $record['verified'] === $current ? 'unchanged' : 'recover';
				$counts['matched']++;
			}
			$report['transfers'][] = compact('destination', 'scope', 'action');
			$jobs[] = compact('entry', 'scope', 'path', 'current', 'expected', 'action', 'destination');
		}
		if (!$write || $counts['blocked']) return;
		$uploads = $counts['toUpload'];
		$removals = $counts['toRemove'];
		$checked = false;
		foreach ($jobs as $i => $job) {
			['entry' => $entry, 'scope' => $scope, 'path' => $path, 'current' => $current,
				'expected' => $expected, 'action' => $action, 'destination' => $destination] = $job;
			if ($action === 'unchanged') continue;
			$guard();
			if (!$entry) {
				if (!$checked) {
					$progress($total, 'Rechecking collection before cleanup');
					$beforeRemoval();
					$n = 0;
					foreach ($entries as $key => $file) {
						$expectedPath = $this->connection->map($key);
						$progress($total, 'Verifying ' . (++$n) . ' of ' . count($entries) . " before cleanup · $expectedPath");
						if ($this->target->hash($expectedPath) !== $file['hash']) {
							throw new RuntimeException('Published files changed. Cleanup suspended.');
						}
					}
					$checked = true;
				}
				if ($action === 'remove') {
					$progress($total, 'Removing ' . ($counts['withdrawn'] + 1) . " of $removals · $destination");
					$guard();
					$this->target->remove($destination, $current);
					$counts['withdrawn']++;
					$counts['toRemove']--;
				}
			} elseif ($action !== 'recover') {
				$progress($total, 'Uploading ' . ($counts['uploaded'] + 1) . " of $uploads · $total checked · " . $counts['matched'] . " matched · $destination");
				clearstatcache(true);
				if (realpath($entry['source']) !== $entry['source'] || is_link($entry['source']) || OutputTree::hash($entry['source']) !== $expected) {
					throw new RuntimeException("Source changed. Retry $destination.");
				}
				$this->ledger->stage($scope, $path, $expected);
				$this->target->put($entry['source'], $destination, $expected, $current);
				$counts['uploaded']++;
				$counts['toUpload']--;
			}
			$this->ledger->record($id, $scope, $path, $action, $expected ?? $current);
			$report['transfers'][$i]['done'] = true;
		}
	}
}
