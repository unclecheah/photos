<?php
declare(strict_types=1);

namespace Manager;

use RuntimeException;

final class Maintenance
{
	public const ACTIONS = ['clear-local', 'clear-remote', 'clear-history', 'reset-collection', 'rebuild-all'];
	public const REMOTE = ['clear-remote', 'reset-collection'];
	private OutputTree $tree;
	private OutputLedger $outputs;
	private TransferTarget $destination;
	private Publication $publication;
	private array $tasks = [];

	public function __construct(private Settings $settings, private History $history, private int $id, private array $config) {}

	public static function action(string $operation): ?string
	{
		$key = str_starts_with($operation, 'plan-') ? substr($operation, 5) : $operation;
		return in_array($key, self::ACTIONS, true) ? $key : null;
	}

	public function run(string $operation, int $preview, array &$report): void
	{
		$action = self::action($operation);
		$execute = $action === $operation;
		$signature = $execute ? $this->history->confirmedPlan($preview, $action, $this->config) : null;
		$report = ['counts' => ['affected' => 0, 'completed' => 0], 'rows' => [], 'preview' => !$execute];
		if ($action === 'clear-history') {
			$ids = $this->history->previousReports($execute ? $preview : $this->id);
			$report['counts']['affected'] = count($ids);
			$report['destination'] = 'Job reports across all profiles and collections on this computer';
			$this->verifyPlan($report, $signature, $ids);
			if ($execute) {
				if ($this->history->previousReports($this->id) !== [...$ids, $preview]) throw new RuntimeException('History changed. Preview again.');
				$this->history->clearReports($this->id);
				$report['counts']['completed'] = count($ids);
			}
			return;
		}

		[$roots, $collection] = Roots::verify($this->config);
		$guard = function () use ($collection) {
			if ($this->settings->load() !== $this->config || Roots::verify($this->config)[1] !== $collection) {
				throw new RuntimeException('Collection or destination changed. Preview again.');
			}
		};
		$progress = fn($n, $label) => $this->history->progress($this->id, $n, $label);
		$files = (new Inventory($roots))->collect($progress);
		$report['originals'] = count($files);
		$this->tree = new OutputTree($roots);
		$this->outputs = $this->history->outputs($collection);
		$destinations = [];
		if (in_array($action, self::REMOTE, true)) {
			$connection = $this->settings->connection();
			if ($connection->summary() !== $this->config['target']) throw new RuntimeException('Destination changed.');
			$this->destination = $connection->open();
			$this->destination->check();
			$target = $this->config['target'];
			$destinations[] = ($target['protocol'] === 'local' ? 'Local rehearsal · manager/storage/rehearsal/' :
				$target['name'] . ' · ' . $target['host'] . ' · ') . $target['publicRoot'] . '/data/';
			$this->publication = $this->history->publication($target['id'] . ':collection:' . $collection);
			$this->remoteTasks($connection, $action, $progress);
			if (!$execute && $action === 'clear-remote') {
				$report['message'] = 'This preview checks which files exist. Each file is verified just before deletion. If a file has changed, cleanup stops and keeps that file. Earlier deletions remain in effect.';
			}
		}
		if ($action !== 'clear-remote') {
			array_push($destinations, $roots['photos'], $roots['thumbnails']);
			if ($action !== 'rebuild-all') $this->localTasks();
		}
		$report['destination'] = implode(' · ', $destinations);
		if ($action === 'rebuild-all') {
			if (!$files) throw new RuntimeException('No originals to rebuild. Check the collection.');
			$processing = $this->config['processing'];
			$work = (new Comparison($files, $processing))->compare($this->history->baseline($collection));
			if ($work['counts']['conflicts']) throw new RuntimeException('Conflicting output names. Review Scan & Sync.');
			$sync = new LocalSync($this->outputs, $roots, $processing, $action);
			$sync->plan($work, $files);
			if ($work['counts']['issues']) throw new RuntimeException('Unmanaged or changed outputs. Review Scan & Sync.');
			foreach ($files as $item) {
				foreach (['media', 'thumbnail'] as $kind) {
					$report['rows'][] = $kind . ' · ' . $item[$kind];
				}
			}
			$report['counts']['affected'] = count($report['rows']);
			$guard();
			$this->verifyPlan($report, $signature, [$collection, $files, $this->outputs->records()]);
			if ($execute) {
				try {
					$sync->execute($this->id, $work, $this->settings->tools(), $guard, $progress, $files);
				} finally {
					$report['counts']['completed'] = $work['counts']['written'];
				}
			}
			return;
		}

		usort($this->tasks, static fn($a, $b) => [$b['remote'], $b['thumbnail']] <=> [$a['remote'], $a['thumbnail']]);
		$report['counts'] += ['local' => 0, 'destination' => 0];
		foreach ($this->tasks as $task) {
			if (!$task['present']) continue;
			$group = $task['remote'] ? 'destination' : 'local';
			$report['counts'][$group]++;
			$report['rows'][] = ucfirst($group) . ' · ' . $task['path'];
		}
		$report['counts']['affected'] = count($report['rows']);
		$report['missing'] = count($this->tasks) - count($report['rows']);
		$guard();
		$this->verifyPlan($report, $signature, [$collection, $files, $this->tasks]);
		if (!$execute) return;
		$this->remove($report, $guard, $progress);
		if (isset($this->destination)) $report['message'] = $this->destination->verificationSummary();
		$guard();
		if ($action === 'reset-collection') $this->history->resetBaseline($collection);
	}

	private function verifyPlan(array &$report, ?string $signature, array $state): void
	{
		$report['signature'] = hash('sha256', json_encode($state, JSON_THROW_ON_ERROR));
		if ($signature !== null && $signature !== $report['signature']) throw new RuntimeException('Files or records changed. Review a new preview before continuing.');
	}

	private function remoteTasks(Connection $connection, string $action, callable $progress): void
	{
		$entries = $this->publication->files(['media']);
		$total = count($entries);
		foreach ($entries as $key => $entry) {
			$path = $connection->map($key);
			$index = count($this->tasks);
			$progress($index, 'Checking ' . ($index + 1) . " of $total · $path");
			$expected = [$entry['verified'], $entry['staged']];
			if ($action === 'clear-remote') {
				// Bind the preview to presence and ownership. Read the bytes only at removal.
				$present = $this->destination->exists($path);
			} else {
				// Reset also clears local outputs, so check every destination file up front.
				$hash = $this->destination->hash($path);
				$present = $hash !== null;
				if ($present && !in_array($hash, $expected, true)) throw new RuntimeException("Protected destination file $path. No files removed.");
				$expected = [$hash];
			}
			$this->tasks[] = compact('key', 'path', 'present', 'expected') + ['remote' => true, 'thumbnail' => str_ends_with($path, '.webp')];
		}
	}

	private function localTasks(): void
	{
		foreach ($this->outputs->records() as $key => $entry) {
			$record = $entry['verified'] ?? $entry['staged'];
			$kind = $record['kind'];
			$relative = $record['path'];
			if (OutputTree::key($kind, $relative) !== $key) throw new RuntimeException('Inconsistent output record.');
			$path = $this->tree->path($kind, $relative);
			$hash = OutputTree::hash($path);
			if ($hash && !in_array($hash, [$entry['verified']['hash'] ?? null, $entry['staged']['hash'] ?? null], true)) {
				throw new RuntimeException("Protected local file $relative. No files removed.");
			}
			$this->tasks[] = compact('key', 'kind', 'relative', 'path', 'hash') + ['present' => $hash !== null, 'remote' => false, 'thumbnail' => $kind === 'thumbnail'];
		}
	}

	private function remove(array &$report, callable $guard, callable $progress): void
	{
		foreach ($this->tasks as $task) {
			$guard();
			['key' => $key, 'path' => $path, 'present' => $present] = $task;
			$done = $report['counts']['completed'];
			$progress($done, $present ? 'Removing ' . ($done + 1) . ' of ' . $report['counts']['affected'] . " · $path" : "Checking missing file · $path");
			if ($task['remote']) {
				$hash = $present ? $this->destination->remove($path, $task['expected']) : null;
				if (!$present && $this->destination->exists($path)) throw new RuntimeException('Destination changed. Preview again.');
				$this->publication->record($this->id, 'media', $key, $present ? 'remove' : 'absent', $hash);
			} else {
				$hash = $task['hash'];
				$file = $this->tree->path($task['kind'], $task['relative']);
				if (OutputTree::hash($file) !== $hash || ($hash && !@unlink($file))) throw new RuntimeException("Could not safely clear $key.");
				$this->outputs->forget($this->id, $key, $hash !== null);
			}
			if ($present) $report['counts']['completed']++;
		}
	}
}
