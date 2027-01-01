<?php
declare(strict_types=1);

namespace Manager;

use Closure;
use RuntimeException;

final class UploadQueue
{
	private const RETRIES = 5;
	private array $uncertain = [];

	public function __construct(
		private TransferTarget $target,
		private Publication $ledger,
		private ?Closure $wait = null
	) {}

	public function run(int $id, array &$report, array $jobs, callable $progress, callable $guard): void
	{
		$counts = &$report['counts'];
		$total = count($report['transfers']);
		$uploads = $counts['toUpload'];
		$number = 0;
		$moves = $counts['toMove'] ?? 0;
		$moving = 0;
		$failed = [];
		$round = 0;
		// Preserve preflight order, with all media before the corresponding thumbnails.
		while ($jobs) {
			if ($round) {
				$seconds = 1 << min($round - 1, self::RETRIES - 1);
				$progress($total, "Next retry in $seconds s · " . count($jobs) . ' pending');
				($this->wait ?? sleep(...))($seconds);
			}
			$next = [];
			foreach ($jobs as $i => $job) {
				['entry' => $entry, 'scope' => $scope, 'path' => $path,
					'expected' => $expected, 'action' => $action, 'destination' => $destination] = $job;
				if ($action === 'unchanged') continue;
				$guard();
				$row = &$report['transfers'][$i];
				if ($action !== 'recover') {
					$media = $entry['requires'] ?? null;
					if (isset($failed[$media])) {
						if (empty($row['held'])) {
							$row['held'] = true;
							$counts['held']++;
						}
						if ($failed[$media] <= self::RETRIES) $next[$i] = $job;
						continue;
					}
					if (!empty($row['held'])) {
						unset($row['held']);
						$counts['held']--;
					}
					$retry = $failed[$path] ?? 0;
					$label = match (true) {
						$retry > 0 => "Retrying $retry of " . self::RETRIES,
						$action === 'move' => 'Moving ' . (++$moving) . " of $moves",
						default => 'Uploading ' . (++$number) . " of $uploads",
					};
					$pending = empty($counts['failed']) ? '' : " · {$counts['failed']} failed";
					$progress($total, "$label · $total checked · {$counts['matched']} matched$pending · $destination");
					try {
						$this->upload($job, $retry > 0);
					} catch (TransferFailure $error) {
						if ($scope !== 'media') throw $error;
						$row['errors'][] = $error->getMessage();
						if ($error->renameAttempted) $this->uncertain[$path] = true;
						if (!$retry) $counts['failed']++;
						$failed[$path] = $retry + 1;
						if ($retry < self::RETRIES) $next[$i] = $job;
						$this->target->reconnect();
						continue;
					}
					if ($retry) {
						unset($failed[$path]);
						$counts['failed']--;
						$counts['recovered']++;
					}
					if ($action === 'move') {
						$counts['relocated']++;
						$counts['toMove']--;
					} else {
						$counts['uploaded']++;
						$counts['toUpload']--;
					}
				}
				$this->ledger->record($id, $scope, $path, $action, $expected, $job['oldPath'] ?? null);
				$row['done'] = true;
			}
			$jobs = $next;
			$round++;
		}
	}

	private function upload(array $job, bool $retry): void
	{
		['entry' => $entry, 'scope' => $scope, 'path' => $path, 'current' => $current,
			'expected' => $expected, 'destination' => $destination] = $job;
		$source = $entry['source'];
		clearstatcache(true);
		if (realpath($source) !== $source || is_link($source) || !is_file($source)
			|| ($scope !== 'media' && OutputTree::hash($source) !== $expected)) {
			throw new RuntimeException("Source changed. Retry $destination.");
		}
		if ($retry) {
			$this->target->reconnect();
			$actual = $this->target->hash($destination);
			// Only accept a new digest if we actually attempted the final rename.
			if (isset($this->uncertain[$path]) && $actual === $expected) {
				if (isset($job['from']) && $this->target->exists($job['from'])) throw new RuntimeException("Ambiguous move to $destination.");
				return;
			}
			if ($actual !== $current) throw new RuntimeException("Destination changed before retry: $destination");
			unset($this->uncertain[$path]);
		} else {
			$this->ledger->stage($scope, $path, $expected);
		}
		if (isset($job['from'])) $this->target->move($job['from'], $destination, $expected);
		else $this->target->put($source, $destination, $expected, $current, $scope);
	}
}
