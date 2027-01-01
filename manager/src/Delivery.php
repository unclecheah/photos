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
		return new Publisher($this->connection, $this->connection->open(), $this->history->publication($target));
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
				? ' Server-side SHA-256 is available.' : ' Verification will use downloads. Check the PHP backend deployment and HTTPS address.';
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

	public function media(string $operation, string $collection, array $roots, array $files, array &$report, callable $guard): void
	{
		$entries = Destinations::media($roots, $report);
		$beforeRemoval = function () use ($roots, $files, $entries, $report, $guard) {
			$guard();
			$fresh = (new Inventory($roots))->collect(static function () {});
			if (array_keys($fresh) !== array_keys($files)) throw new RuntimeException('Source folders changed. Remote cleanup suspended.');
			foreach ($files as $name => $item) {
				if ($fresh[$name]['digest'] !== $item['digest'] || $fresh[$name]['missing']) {
					throw new RuntimeException('Source or output changed. Remote cleanup suspended.');
				}
			}
			if (Destinations::media($roots, $report) !== $entries) throw new RuntimeException('Output paths changed.');
			$guard();
		};
		$this->publisher('collection:' . $collection)->run($this->id, $report, $entries, ['media'],
			in_array($operation, ['upload', 'sync'], true), fn($n, $name) => $this->history->progress($this->id, $n, $name),
			$guard, $beforeRemoval);
	}
}
