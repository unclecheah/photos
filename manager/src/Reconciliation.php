<?php
declare(strict_types=1);

namespace Manager;

use RuntimeException;

final class Reconciliation
{
	public function __construct(private Connection $connection, private Publication $ledger, private string $collection) {}

	public function run(int $id, array $entries, array &$report, ?string $signature, callable $progress, callable $guard): void
	{
		$target = $this->connection->open();
		$target->check();
		if ($target instanceof CurlTarget && !$target->serverChecksums()) {
			throw new RuntimeException('Server-side SHA-256 unavailable. No files registered.');
		}
		$owned = $this->ledger->files(['media']);
		$other = $this->ledger->otherCollections();
		$paths = array_keys($entries);
		$total = count($paths);
		$destinations = array_map($this->connection->map(...), $paths);
		$checking = static fn($i, $path) => $progress($i, 'Checking ' . ($i + 1) . " of $total · $path");
		$counts = ['eligible' => 0, 'managed' => 0, 'different' => 0, 'missingRemote' => 0, 'otherCollection' => 0];
		$matches = $recheck = $rows = [];
		$state = hash_init('sha256');
		hash_update($state, $this->collection);
		foreach ($target->compare($destinations, $checking) as $i => $actual) {
			$path = $paths[$i];
			$expected = $entries[$path]['hash'];
			$record = $owned[$path] ?? null;
			$verified = $record['verified'] ?? null;
			$settled = $verified && !$record['staged'];
			$action = match (true) {
				isset($other[$path]) => 'otherCollection',
				$actual === null => 'missingRemote',
				$actual !== $expected => 'different',
				$settled && $verified === $actual => 'managed',
				default => 'eligible',
			};
			if ($action === 'eligible') $matches[$path] = $actual;
			if ($settled && $verified === $expected && in_array($action, ['different', 'missingRemote'], true)) {
				$recheck[$path] = $verified;
			}
			$counts[$action]++;
			$rows[] = ['destination' => $destinations[$i], 'action' => $action];
			hash_update($state, json_encode([$path, $expected, $actual, $record, $action], JSON_THROW_ON_ERROR));
		}
		if (!$total || count($rows) !== $total) throw new RuntimeException('Incomplete comparison. No files registered.');
		$guard();
		$report['signature'] = hash_final($state);
		$report['transfers'] = $rows;
		$report['counts'] += $counts + ['recheck' => count($recheck), 'registered' => 0];
		$report['message'] = $target->verificationSummary();
		if ($signature === null) return;
		if (!hash_equals($signature, $report['signature'])) {
			throw new RuntimeException('Files or ownership changed. Preview again. No files registered.');
		}
		$this->ledger->register($id, $matches, $recheck);
		$report['counts']['registered'] = count($matches);
	}
}
