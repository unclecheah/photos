<?php
declare(strict_types=1);

namespace Manager;

// Only pending paths need a live listing. Staged records have an uncertain outcome.
final class MediaPlan
{
	public function __construct(private array $entries, private array $owned) {}

	public function pending(): bool
	{
		if (count($this->entries) !== count($this->owned)) return true;
		foreach ($this->entries as $path => $entry) {
			if (!$this->matched($path)) return true;
		}
		return false;
	}

	private function matched(string $path): bool
	{
		$record = $this->owned[$path] ?? null;
		return $record && !$record['staged'] && isset($this->entries[$path])
			&& $record['verified'] === $this->entries[$path]['hash'];
	}

	public function compare(array $paths, array $destinations, ?TransferTarget $target, callable $progress): iterable
	{
		foreach ($paths as $i => $path) {
			$record = $this->owned[$path] ?? null;
			$verified = $record['verified'] ?? null;
			if ($this->matched($path)) {
				yield $i => $verified;
			} elseif (!$target) {
				yield $i => $record && $record['staged'] && isset($this->entries[$path]) ? null : $verified;
			} else {
				$destination = $destinations[$i];
				$progress($i, $destination);
				if (!$target->exists($destination)) yield $i => null;
				elseif (!$record) yield $i => 'unowned';
				elseif ($record['staged']) yield $i => $target->hash($destination);
				else yield $i => $verified;
			}
		}
	}

	// Pair only unambiguous additions and removals of the same kind and digest.
	public static function moves(array &$jobs, array &$report): void
	{
		$old = $new = [];
		foreach ($jobs as $i => $job) {
			$kind = str_ends_with($job['path'], '.webp') ? 'thumbnail' : 'media';
			if ($job['action'] === 'remove') $old[$kind . $job['current']][] = $i;
			if ($job['action'] === 'upload') $new[$kind . $job['expected']][] = $i;
		}
		$counts = &$report['counts'];
		$counts += ['toMove' => 0, 'relocated' => 0];
		foreach ($new as $key => $indices) {
			if (count($indices) !== 1 || count($old[$key] ?? []) !== 1) continue;
			$i = $indices[0];
			$j = $old[$key][0];
			$jobs[$i]['action'] = $report['transfers'][$i]['action'] = 'move';
			$jobs[$i]['from'] = $report['transfers'][$i]['from'] = $jobs[$j]['destination'];
			$jobs[$i]['oldPath'] = $jobs[$j]['path'];
			unset($jobs[$j], $report['transfers'][$j]);
			$counts['toRemove']--;
			$counts['toUpload']--;
			$counts['toMove']++;
		}
		$jobs = array_values($jobs);
		$report['transfers'] = array_values($report['transfers']);
	}
}
