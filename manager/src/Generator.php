<?php
declare(strict_types=1);

namespace Manager;

use RuntimeException;

final class Generator
{
	private Images $images;
	private Videos $videos;
	private ?VideoInfo $info = null;
	private ?string $lastVideo = null;

	public function __construct(private Tools $tools, private OutputTree $tree, private OutputLedger $ledger)
	{
		$this->images = new Images($tools);
		$this->videos = new Videos($tools, $this->images);
	}

	private function render(string $source, string $temp, array $record): array
	{
		$profile = $record['profile'];
		$thumb = $record['kind'] === 'thumbnail';
		if ($record['type'] === 'photo') {
			return $this->images->create($source, pathinfo($source, PATHINFO_EXTENSION), $temp, $thumb, $profile);
		}
		if ($source !== $this->lastVideo) {
			$this->info = VideoInfo::read($this->tools, $source);
			$this->lastVideo = $source;
		}
		return $thumb ? $this->videos->poster($source, $this->info, $temp, $profile)
			: $this->videos->create($source, $this->info, $temp, $profile['height']);
	}

	public function publish(array $record, ?string $previous, ?array $reuse, callable $guard): array
	{
		$kind = $record['kind'];
		$relative = $record['path'];
		$key = OutputTree::key($kind, $relative);
		$guard();
		$source = $this->tree->original($record['source']);
		$path = $this->tree->path($kind, $relative, true);
		$temp = dirname($path) . DIRECTORY_SEPARATOR . '.pm-' . bin2hex(random_bytes(16));
		try {
			if ($reuse) {
				$old = $this->tree->path($kind, $reuse['path']);
				if (!$old || !@copy($old, $temp)) {
					throw new RuntimeException("Cannot reuse the previous output for $relative.");
				}
				$info = $reuse['info'];
				$info['method'] = 'Reused verified output';
			} else {
				$info = $this->render($source, $temp, $record);
			}
			$guard();
			$stat = @stat($source);
			if ($this->tree->original($record['source']) !== $source || !$stat || $stat['size'] !== $record['bytes']
				|| $stat['mtime'] !== $record['modified']) {
				throw new RuntimeException('Original changed during processing. Run generation again.');
			}
			if ($path !== $this->tree->path($kind, $relative) || OutputTree::hash($path) !== $previous) {
				throw new RuntimeException("Output changed during processing. Check $relative.");
			}
			$hash = OutputTree::hash($temp);
			if (!$hash) throw new RuntimeException("Missing temporary output for $relative.");
			if ($reuse && $hash !== $reuse['hash']) throw new RuntimeException("Reused output changed for $relative.");
			$this->ledger->stage($key, $record + compact('hash', 'info'));
			if (!@rename($temp, $path)) throw new RuntimeException("Cannot place $relative. Close any program using it and retry.");
			$this->ledger->accept($key);
			return $info + ['hash' => $hash];
		} finally {
			if (file_exists($temp)) @unlink($temp);
		}
	}
}
