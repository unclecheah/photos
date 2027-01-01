<?php
declare(strict_types=1);

namespace Manager;

use RuntimeException;

final class LocalSync
{
	private OutputTree $tree;
	private array $obsolete;
	private array $tasks = [];
	private array $reusable = [];
	private array $counts = ['pending' => 0, 'written' => 0, 'verified' => 0, 'issues' => 0, 'obsolete' => 0, 'removed' => 0];

	public function __construct(
		private OutputLedger $ledger,
		private array $roots,
		private array $processing,
		private string $operation
	) {
		$this->tree = new OutputTree($roots);
		$this->obsolete = $ledger->records();
	}

	private function expected(string $source, array $file, string $kind): array
	{
		$type = $file['type'];
		if ($kind === 'thumbnail') {
			$profile = $this->processing['thumbnail'];
			if ($type === 'video') $profile['posterPercent'] = $this->processing['video']['posterPercent'];
		} else {
			$profile = $type === 'photo' ? $this->processing['photo'] : ['height' => $this->processing['video']['height']];
		}
		return compact('source', 'type', 'kind', 'profile') + ['path' => $file[$kind], 'digest' => $file['digest'],
			'bytes' => $file['bytes'], 'modified' => $file['modified']];
	}

	private function signature(array $row): string
	{
		return json_encode([$row['digest'], $row['type'], $row['kind'], $row['profile']], JSON_THROW_ON_ERROR);
	}

	private function owned(string $key, ?string $hash, ?array $entry): ?array
	{
		if (!$hash || !$entry) return null;
		if ($hash === ($entry['staged']['hash'] ?? null)) {
			if ($this->operation !== 'rebuild-all') $this->ledger->accept($key);
			return $entry['staged'];
		}
		return $hash === ($entry['verified']['hash'] ?? null) ? $entry['verified'] : null;
	}

	public function plan(array &$report, array $files): void
	{
		$stored = !empty($report['stored']);
		foreach ($report['items'] as $index => &$item) {
			if ($item['status'] === 'deleted') continue;
			$name = $item['name'];
			foreach (['media', 'thumbnail'] as $kind) {
				$record = $this->expected($name, $files[$name], $kind);
				$key = OutputTree::key($kind, $record['path']);
				$path = $this->tree->path($kind, $record['path']);
				$entry = $this->obsolete[$key] ?? null;
				$known = $entry['verified'] ?? null;
				$cached = $known && !$entry['staged'] && $record['path'] === $known['path'];
				$present = $path && is_file($path);
				if ($stored && !$present) {
					$item['missing'][] = $kind;
					$report['counts'][$kind]++;
				}
				if ($stored || ($cached && in_array($this->operation, ['scan', 'generate', 'sync'], true))) {
					$owned = $present && $cached ? $known : null;
					$hash = $owned['hash'] ?? null;
				} else {
					$hash = OutputTree::hash($path);
					$owned = $this->owned($key, $hash, $entry);
				}
				unset($this->obsolete[$key]);
				if ($hash && !$owned) {
					$item['issues'][] = "Unmanaged or externally modified $kind. Move it aside before generating.";
					$this->counts['issues']++;
					continue;
				}
				$force = $this->operation === 'rebuild-all' || $this->operation === 'rebuild-' . $kind;
				$selected = !str_starts_with($this->operation, 'rebuild-') || $force;
				if (!$force && $owned && $this->signature($record) === $this->signature($owned)) {
					$this->counts['verified']++;
					$item['outputs'][$kind] = $owned['info'] + ['hash' => $owned['hash']];
					continue;
				}
				$item['pending'][] = $kind;
				$this->counts['pending']++;
				if (!$stored && $selected) $this->tasks[] = compact('index', 'record', 'hash');
			}
		}
		unset($item);
		foreach ($this->obsolete as $key => $entry) {
			$old = $entry['verified'] ?? $entry['staged'];
			if (OutputTree::key($old['kind'], $old['path']) !== $key) throw new RuntimeException('Inconsistent output history.');
			if ($stored) {
				$this->counts['obsolete']++;
				$report['obsolete'][] = $old['kind'] . ' · ' . $old['path'];
				continue;
			}
			$hash = OutputTree::hash($this->tree->path($old['kind'], $old['path']));
			$owned = $this->owned($key, $hash, $entry);
			if ($hash && !$owned) throw new RuntimeException("Obsolete output changed outside the Manager. Check {$old['path']}.");
			if ($owned) {
				$this->reusable[$this->signature($owned)] = $owned;
				$this->counts['obsolete']++;
				$report['obsolete'][] = $owned['kind'] . ' · ' . $owned['path'];
			}
			$this->obsolete[$key] = $owned;
		}
		$report['counts'] += $this->counts;
	}

	public function execute(int $id, array &$report, Tools $tools, callable $guard, callable $progress, array $files): void
	{
		$generator = new Generator($tools, $this->tree, $this->ledger);
		$counts = &$report['counts'];
		foreach ($this->tasks as $n => $task) {
			$record = $task['record'];
			$kind = $record['kind'];
			$progress($n, ($n + 1) . ' / ' . count($this->tasks) . ' · ' . $record['path']);
			$item = &$report['items'][$task['index']];
			$reuse = in_array($this->operation, ['generate', 'sync'], true) ? ($this->reusable[$this->signature($record)] ?? null) : null;
			try {
				$item['outputs'][$kind] = $generator->publish($record, $task['hash'], $reuse, $guard);
			} catch (RuntimeException $error) {
				$item['issues'][] = $error->getMessage();
				$counts['issues']++;
				throw new RuntimeException("Failed to generate {$record['path']}. " . $error->getMessage(), 0, $error);
			}
			$item['written'][] = $kind;
			$item['pending'] = array_values(array_diff($item['pending'], [$kind]));
			if (in_array($kind, $item['missing'], true)) {
				$item['missing'] = array_values(array_diff($item['missing'], [$kind]));
				$counts[$kind]--;
			}
			$counts['written']++;
			$counts['verified']++;
			$counts['pending']--;
			unset($item);
		}
		if (!in_array($this->operation, ['generate', 'sync'], true) || !$this->obsolete) return;
		$progress(count($files), 'Rechecking originals before cleanup');
		$guard();
		$fresh = (new Inventory($this->roots, $files))->collect(static function () {});
		if (array_keys($files) !== array_keys($fresh)) throw new RuntimeException('Originals changed. Cleanup suspended.');
		foreach ($fresh as $name => $file) {
			if ($file['digest'] !== $files[$name]['digest'] || $file['missing']) {
				throw new RuntimeException('Originals or expected outputs changed. Cleanup suspended.');
			}
		}
		// Withdraw thumbnails before their media. Never recurse or remove directories.
		foreach (['thumbnail', 'media'] as $kind) {
			foreach ($this->obsolete as $key => $old) {
				if (!$old) {
					$this->ledger->forget($id, $key, false);
					unset($this->obsolete[$key]);
					continue;
				}
				if ($old['kind'] !== $kind) continue;
				$guard();
				$path = $this->tree->path($kind, $old['path']);
				if (!$path || OutputTree::hash($path) !== $old['hash'] || !@unlink($path)) {
					throw new RuntimeException("Could not safely remove {$old['path']}. Cleanup suspended.");
				}
				$this->ledger->forget($id, $key, true);
				$report['removed'][] = $kind . ' · ' . $old['path'];
				$counts['removed']++;
				$counts['obsolete']--;
			}
		}
	}
}
