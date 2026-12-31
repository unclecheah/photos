<?php
declare(strict_types=1);

namespace Manager;

use RuntimeException;

final class Website
{
	public function __construct(private string $project) {}

	private function command(array $args, string $message): void
	{
		$output = tmpfile();
		$process = @proc_open($args, [['pipe', 'r'], $output, $output], $pipes, $this->project . '/viewer',
			null, ['bypass_shell' => true]);
		if (!$process) throw new RuntimeException($message);
		fclose($pipes[0]);
		if (proc_close($process) !== 0) throw new RuntimeException($message);
	}

	private function entry(string $scope, string $source, string $target): array
	{
		Destinations::check($scope, $target);
		$path = $this->project . DIRECTORY_SEPARATOR . str_replace('/', DIRECTORY_SEPARATOR, $source);
		if (!is_file($path) || is_link($path) || realpath($path) !== $path || !filesize($path)) {
			throw new RuntimeException("Missing or unsafe website file $source.");
		}
		if ($scope === 'backend') $this->command([PHP_BINARY, '-l', $path], "PHP syntax check failed for $source.");
		return ['scope' => $scope, 'source' => $path, 'hash' => OutputTree::hash($path)];
	}

	public function prepare(array $sections): array
	{
		if (!$sections || array_diff($sections, Destinations::SCOPES)) throw new RuntimeException('Select valid website sections.');
		$public = Destinations::PUBLIC_ROOT;
		$entries = [];
		if (in_array('backend', $sections, true)) {
			foreach (Destinations::BACKEND as $path) $entries[$path] = $this->entry('backend', $path, $path);
		}
		foreach (['branding' => 'images/uc-marble-sm.png', 'config' => 'config/viewer.json'] as $key => $name) {
			if (!in_array($key, $sections, true)) continue;
			$target = "$public/$name";
			$entries[$target] = $this->entry($key, $target, $target);
			if ($key === 'config') {
				$this->command(['node', '--input-type=module', '-e',
					"import {readFileSync} from 'node:fs'; import {validateSettings} from './src/settings.js'; validateSettings(JSON.parse(readFileSync('../$target','utf8')));"],
					'Check the public Viewer settings before deployment.');
			}
		}
		if (in_array('frontend', $sections, true)) {
			$viewer = $this->project . DIRECTORY_SEPARATOR . 'viewer';
			$dist = $viewer . DIRECTORY_SEPARATOR . 'dist';
			if (realpath($viewer) !== $viewer || is_link($dist) || (file_exists($dist) && realpath($dist) !== $dist)) {
				throw new RuntimeException('The Viewer build directory must be local and separate.');
			}
			$this->command(['node', 'node_modules/vite/bin/vite.js', 'build'], 'Viewer build failed. Run npm --prefix viewer run build for details.');
			clearstatcache(true);
			$assets = @scandir($dist . '/assets');
			if (!$assets || count($assets) <= 2) throw new RuntimeException('Missing Viewer assets.');
			foreach (array_diff($assets, ['.', '..']) as $name) {
				$target = "$public/assets/$name";
				$entries[$target] = $this->entry('frontend', "viewer/dist/assets/$name", $target);
			}
			$entries["$public/index.html"] = $this->entry('frontend', 'viewer/dist/index.html', "$public/index.html");
		}
		return $entries;
	}
}
