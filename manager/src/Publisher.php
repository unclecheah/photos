<?php
declare(strict_types=1);

namespace Manager;

use RuntimeException;

final class Publisher
{
	public function __construct(
		private Connection $connection,
		private TransferTarget $target,
		private Publication $ledger,
		private ?\Closure $wait = null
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
			Destinations::check($entries[$path]['scope'], $path);
		}
		$stale = array_keys(array_diff_key($owned, $entries));
		usort($stale, static fn($a, $b) => (int)str_contains($b, '/data/thumbnails/') <=> (int)str_contains($a, '/data/thumbnails/'));
		// Complete preflight before the first write. Never adopt an unrelated file, even with identical bytes.
		$paths = [...array_keys($entries), ...$stale];
		$total = count($paths);
		$destinations = array_map($this->connection->map(...), $paths);
		$checking = static fn($index, $path) => $progress($index, 'Checking ' . ($index + 1) . " of $total · $path");
		foreach ($this->target->compare($destinations, $checking) as $index => $current) {
			$path = $paths[$index];
			$entry = $entries[$path] ?? null;
			$record = $owned[$path] ?? null;
			$scope = $entry['scope'] ?? $record['scope'];
			$destination = $destinations[$index];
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
		if ($scopes === ['media']) $report['message'] = $this->target->verificationSummary();
		if (!$write || $counts['blocked']) return;
		$media = $scopes === ['media'];
		if ($media) $counts += ['failed' => 0, 'held' => 0, 'recovered' => 0];
		$queue = new UploadQueue($this->target, $this->ledger, $this->wait);
		try {
			$queue->run($id, $report, array_slice($jobs, 0, count($entries)), $progress, $guard);
		} finally {
			if ($media) $report['message'] = $this->target->verificationSummary();
		}
		if (!empty($counts['failed'])) {
			throw new RuntimeException("{$counts['failed']} failed after retries · {$counts['held']} thumbnails held. Remote cleanup skipped. Run Upload again to resume.");
		}
		if (!$stale) return;
		$guard();
		$progress($total, 'Rechecking collection before cleanup');
		$beforeRemoval();
		$verify = static fn($index, $name) => $progress($total, 'Verifying ' . ($index + 1) . ' of ' . count($entries) . " before cleanup · $name");
		foreach ($this->target->compare(array_slice($destinations, 0, count($entries)), $verify) as $index => $digest) {
			if ($digest !== $entries[$paths[$index]]['hash']) {
				throw new RuntimeException('Published files changed. Cleanup suspended.');
			}
		}
		$removals = $counts['toRemove'];
		foreach (array_slice($jobs, count($entries), null, true) as $i => $job) {
			['scope' => $scope, 'path' => $path, 'current' => $current, 'action' => $action, 'destination' => $destination] = $job;
			$guard();
			if ($action === 'remove') {
				$progress($total, 'Removing ' . ($counts['withdrawn'] + 1) . " of $removals · $destination");
				$guard();
				$this->target->remove($destination, $current);
				$counts['withdrawn']++;
				$counts['toRemove']--;
			}
			$this->ledger->record($id, $scope, $path, $action, $current);
			$report['transfers'][$i]['done'] = true;
		}
		if ($scopes === ['media']) $report['message'] = $this->target->verificationSummary();
	}
}
