<?php
declare(strict_types=1);

namespace Manager;

use RuntimeException;
use Throwable;

final class Manager
{
	public const WEBSITE = ['check', 'build', 'plan-website', 'deploy'];
	public const MEDIA = ['plan-upload', 'upload', 'sync', 'verify-remote', 'plan-reconcile', 'reconcile'];
	public const WRITES = ['upload', 'deploy', 'sync'];

	public function __construct(private Settings $settings, private History $history) {}

	public function status(): array
	{
		return ['config' => $this->settings->load(), 'jobs' => $this->history->recent()];
	}

	public function active(): ?array
	{
		return $this->history->active();
	}

	public function report(int $id): array
	{
		return $this->history->report($id);
	}

	// Resolve by the current ledger, never by a browser-supplied filesystem path.
	public function preview(string $kind, string $relative, string $hash): string
	{
		[$roots, $collection] = Roots::verify($this->settings->load());
		$key = OutputTree::key($kind, $relative);
		$record = $this->history->outputs($collection)->records()[$key]['verified'] ?? null;
		if (!$record || $record['hash'] !== $hash) throw new RuntimeException('No matching generated file.');
		$path = (new OutputTree($roots))->path($record['kind'], $record['path']);
		if (OutputTree::hash($path) !== $hash) throw new RuntimeException('The generated file has changed.');
		return $path;
	}

	public function profiles(): array
	{
		return $this->settings->profiles()->view();
	}

	public function configure(string $action, array $input): void
	{
		$this->history->exclusive(function () use ($action, $input) {
			if ($this->history->pending()) throw new RuntimeException('Wait for the queued job to finish.');
			if ($action === 'profile') $this->settings->updateProfile($input);
			elseif ($action === 'collection' && is_bool($input['sample'] ?? null)) $this->settings->switchCollection($input['sample']);
			else throw new RuntimeException('Unknown settings action.');
		});
	}

	public function save(object $input): void
	{
		$this->history->exclusive(function () use ($input) {
			if ($this->history->pending()) throw new RuntimeException('Wait for the queued scan to finish.');
			$this->settings->save($input);
		});
	}

	public function scan(bool $queue = false): int
	{
		return $this->start('scan', $queue);
	}

	public function start(string $operation, bool $queue = false, ?array $expected = null, array $sections = [],
		bool $confirm = false, int $previewId = 0, string $confirmedRoot = ''): int
	{
		$maintenance = Maintenance::action($operation);
		if (!$maintenance && !in_array($operation, ['scan', 'generate', 'verify', 'rebuild-media', 'rebuild-thumbnail', ...self::WEBSITE, ...self::MEDIA], true)) {
			throw new RuntimeException('Unknown local operation.');
		}
		if (in_array($operation, ['plan-website', 'deploy'], true)) {
			if (!$sections || array_diff($sections, Destinations::SCOPES)) throw new RuntimeException('Select one or more website sections.');
		} else $sections = [];
		return $this->history->exclusive(function () use ($operation, $queue, $expected, $sections, $confirm, $maintenance, $previewId, $confirmedRoot) {
			if ($this->history->pending()) throw new RuntimeException('A job is already queued.');
			$config = $this->settings->load();
			if ($expected !== null && $config !== $expected) throw new RuntimeException('Settings changed. Reload the Manager first.');
			if ($operation === $maintenance || $operation === 'reconcile') {
				if (!$confirm || $previewId < 1) throw new RuntimeException('Preview and confirm this action first.');
				$this->history->confirmedPlan($previewId, $operation, $config);
				if (($this->history->recent()[0]['id'] ?? null) !== $previewId) throw new RuntimeException('A newer job exists. Preview again.');
				$config['previewId'] = $previewId;
			}
			if (in_array($operation, [...self::WRITES, ...Maintenance::REMOTE], true) && $config['target']['protocol'] !== 'local') {
				if (!$confirm || !$config['target']['publish']) throw new RuntimeException('Remote publishing requires private enablement and confirmation for this operation.');
				$public = $config['target']['publicRoot'];
				if ($operation === 'deploy' && !str_contains($public, '/') && $confirmedRoot !== $public) {
					throw new RuntimeException("Website root warning. Deploying to $public/ can change the existing site. Preview first and confirm this folder with --confirm-root=$public.");
				}
				if ($config['sample'] && $config['target']['site'] !== 'test.unclecheah.com' && $operation !== 'deploy') {
					throw new RuntimeException('Configure real media roots before publishing to production.');
				}
			}
			if ($sections) $config['sections'] = array_values(array_unique($sections));
			$id = $this->history->enqueue($config, $operation);
			if (!$queue) $this->run($id, $config, $operation);
			return $id;
		});
	}

	public function work(): void
	{
		// A running row with no lock belongs to an interrupted worker.
		if (!$this->history->busy()) return;
		$this->history->exclusive(function () {
			if ($job = $this->history->pending()) {
				$this->run($job['id'], json_decode($job['config'], true, 512, JSON_THROW_ON_ERROR), $job['operation']);
			}
		}, true);
	}

	private function run(int $id, array $config, string $operation): void
	{
		$this->history->progress($id, 0, '');
		try {
			$sections = $config['sections'] ?? [];
			$previewId = $config['previewId'] ?? 0;
			unset($config['sections'], $config['previewId']);
			if ($config !== $this->settings->load()) throw new RuntimeException('Settings changed. Scan again.');
			if (Maintenance::action($operation)) {
				$report = [];
				(new Maintenance($this->settings, $this->history, $id, $config))->run($operation, $previewId, $report);
				$this->history->finish($id, 'complete', null, $report);
				return;
			}
			$delivery = new Delivery($this->settings, $this->history, $config, $id);
			if (in_array($operation, self::WEBSITE, true)) {
				$report = ['counts' => [], 'transfers' => [], 'website' => true];
				$delivery->website($operation, $sections, $report);
				$this->complete($id, $operation, $report);
				return;
			}
			[$roots, $collection] = Roots::verify($config);
			$baseline = $this->history->baseline($collection);
			$stored = $operation !== 'sync' && in_array($operation, self::MEDIA, true);
			if ($stored) {
				$files = $baseline['files'] ?? [];
				if (!$files) {
					$this->history->finish($id, 'blocked', 'Run Generate or Sync first. No completed scan is available.');
					return;
				}
				// The inventory can predate generation. Output records are checked below.
				foreach ($files as $name => $_) $files[$name]['missing'] = [];
			} else {
				$last = 0;
				$cache = $operation === 'verify' ? [] : ($baseline['files'] ?? []);
				$files = (new Inventory($roots, $cache))->collect(function ($count, $file) use ($id, &$last) {
					if (microtime(true) - $last >= 0.15) {
						$this->history->progress($id, $count, $file);
						$last = microtime(true);
					}
				});
			}
			if (!$files) throw new RuntimeException('No supported originals found. Check that the source is connected. No deletions were inferred.');
			$guard = function () use ($config, $roots, $collection) {
				if ($config !== $this->settings->load() || Roots::verify($config) !== [$roots, $collection]) {
					throw new RuntimeException('The collection changed. Verify the paths and try again.');
				}
			};
			$guard();
			$processing = $config['processing'];
			$report = (new Comparison($files, $processing))->compare($baseline);
			if ($stored) $report['stored'] = true;
			if ($report['counts']['conflicts']) {
				$this->history->finish($id, 'blocked', 'Output names collide. Rename the conflicting originals and scan again.', $report);
				return;
			}
			$sync = new LocalSync($this->history->outputs($collection), $roots, $processing, $operation);
			$sync->plan($report, $files);
			$counts = $report['counts'];
			$snapshot = $stored ? null : compact('collection', 'files', 'processing');
			if ($operation !== 'scan' && $counts['issues']) {
				$this->history->finish($id, 'blocked', 'Unmanaged or changed outputs found. Review the flagged files.', $report);
				return;
			}
			if (($stored || $operation === 'verify') && ($counts['pending'] || $counts['obsolete'])) {
				$this->history->finish($id, 'blocked', 'The collection needs generation or cleanup. Review the report.', $report, $snapshot);
				return;
			}
			if (in_array($operation, ['generate', 'sync', 'rebuild-media', 'rebuild-thumbnail'], true)) {
				$sync->execute($id, $report, $this->settings->tools(), $guard,
					fn($n, $label) => $this->history->progress($id, $n, $label), $files);
			}
			$guard();
			if ($operation === 'sync') {
				// An interrupted publication must be resumable without another scan.
				$this->history->saveBaseline($id, $snapshot);
				$snapshot = null;
			}
			if (in_array($operation, self::MEDIA, true)) {
				$delivery->media($operation, $collection, $roots, $report, $guard, $previewId);
			}
			$this->complete($id, $operation, $report, $snapshot);
		} catch (Throwable $error) {
			$message = $error instanceof RuntimeException && !$error instanceof \PDOException
				? $error->getMessage() : 'Job failed. Check the local configuration and storage.';
			$this->history->finish($id, 'failed', $message, $report ?? null);
		}
	}

	private function complete(int $id, string $operation, array $report, ?array $snapshot = null): void
	{
		$c = $report['counts'];
		if (!empty($c['blocked'])) {
			$this->history->finish($id, 'blocked', 'Protected destination files found. No transfers were made.', $report);
		} elseif ($operation === 'verify-remote' && ($c['toUpload'] || $c['toRemove'])) {
			$this->history->finish($id, 'blocked', 'Destination differs from the verified collection.', $report);
		} else {
			$this->history->finish($id, 'complete', null, $report, $snapshot);
		}
	}
}
