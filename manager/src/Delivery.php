<?php
declare(strict_types=1);

namespace Manager;

use RuntimeException;

final class Delivery
{
	private Connection $connection;

	public function __construct(private Settings $settings, private History $history, private array $config, private int $id)
	{
		$this->connection = $settings->connection();
		if ($this->connection->summary() !== $config['target']) throw new RuntimeException('Transfer destination changed.');
	}

	private function publisher(string $identity): Publisher
	{
		$target = $this->config['target']['id'] . ':' . $identity;
		return new Publisher($this->connection, null, $this->history->publication($target));
	}

	public function website(string $operation, array $sections, array &$report): void
	{
		$guard = function () {
			if ($this->settings->load() !== $this->config) throw new RuntimeException('Settings changed during deployment.');
		};
		if ($operation === 'check') {
			$target = $this->connection->open();
			$target->check();
			$report['message'] = $this->config['target']['protocol'] === 'local'
				? 'Local rehearsal target checked. No hosting connection was made.'
				: 'Authenticated and checked the account mapping. No files changed.';
			if ($target instanceof CurlTarget) $report['message'] .= $target->serverChecksums()
				? ' Server-side SHA-256 is available.' : ' Media transfers require server-side SHA-256. Check the PHP backend deployment and HTTPS address.';
			return;
		}
		if ($operation === 'build') $sections = ['frontend'];
		$this->history->progress($this->id, 0, 'Preparing selected website files');
		$website = new Website(dirname(__DIR__, 2), $this->config['target']);
		$entries = $website->prepare($sections, $this->connection->checksumKey());
		if ($operation === 'build') {
			foreach ($entries as $path => $entry) {
				$report['transfers'][] = ['destination' => $this->connection->map($path), 'scope' => 'frontend', 'action' => 'built'];
			}
			$report['message'] = 'Viewer build ready in viewer/dist/. No files transferred.';
			return;
		}
		$public = $this->config['target']['publicRoot'];
		if ($operation === 'plan-website' && $this->config['target']['protocol'] !== 'local' && !str_contains($public, '/')) {
			$report['message'] = "Website root warning. Deploying to $public/ can affect the existing site. Unmanaged files are protected.";
		}
		$guard();
		$this->publisher('website')->run($this->id, $report, $entries, $sections, $operation === 'deploy',
			fn($n, $name) => $this->history->progress($this->id, $n, $name), $guard, $guard);
	}

	public function media(string $operation, string $collection, array $roots, array &$report, callable $guard, int $previewId): void
	{
		$entries = Destinations::media($roots, $report);
		if (in_array($operation, ['plan-reconcile', 'reconcile'], true)) {
			$signature = $operation === 'reconcile' ? $this->history->confirmedPlan($previewId, $operation, $this->config) : null;
			$identity = $this->config['target']['id'] . ':collection:' . $collection;
			$ledger = $this->history->publication($identity);
			(new Reconciliation($this->connection, $ledger, $collection))->run($this->id, $entries, $report, $signature,
				fn($n, $label) => $this->history->progress($this->id, $n, $label), $guard);
			return;
		}
		$beforeRemoval = function () use ($roots, $entries, $report, $guard) {
			$guard();
			if (Destinations::media($roots, $report) !== $entries) throw new RuntimeException('Output paths changed.');
			$guard();
		};
		$this->publisher('collection:' . $collection)->run($this->id, $report, $entries, ['media'],
			in_array($operation, ['upload', 'sync'], true), fn($n, $name) => $this->history->progress($this->id, $n, $name),
			$guard, $beforeRemoval, $operation === 'verify-remote');
	}
}
