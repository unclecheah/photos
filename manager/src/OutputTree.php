<?php
declare(strict_types=1);

namespace Manager;

use Photos\MediaRoots;
use RuntimeException;

final class OutputTree
{
	public function __construct(private array $roots) {}

	public static function key(string $kind, string $path): string
	{
		$key = "$kind/$path";
		return PHP_OS_FAMILY === 'Windows' ? mb_strtolower($key, 'UTF-8') : $key;
	}

	// Recheck each directory on every write and removal, including old paths read from SQLite.
	public function path(string $kind, string $relative, bool $create = false): ?string
	{
		clearstatcache(true);
		$root = match ($kind) {
			'media' => $this->roots['photos'],
			'thumbnail' => $this->roots['thumbnails'],
			default => throw new RuntimeException('Unknown output type.'),
		};
		$parts = explode('/', $relative);
		$name = array_pop($parts);
		$extension = $kind === 'media' ? '/\.(jpg|mp4)$/D' : '/\.(jpg|mp4)\.webp$/D';
		if (!MediaRoots::visible($name) || !preg_match($extension, $name)) throw new RuntimeException('Invalid output name.');
		if (@realpath($root) !== $root || is_link($root)) throw new RuntimeException('Output root changed.');
		foreach ($parts as $part) {
			if (!MediaRoots::visible($part)) throw new RuntimeException('Invalid output folder.');
			$folder = $root . DIRECTORY_SEPARATOR . $part;
			if (!file_exists($folder) && !is_link($folder)) {
				if (!$create) return null;
				if (!@mkdir($folder)) throw new RuntimeException("Cannot create the output folder for $relative.");
			}
			$root = MediaRoots::child($root, $part);
			if (!$root || !is_dir($root)) throw new RuntimeException("Unsafe output folder for $relative.");
		}
		$file = $root . DIRECTORY_SEPARATOR . $name;
		if (is_link($file) || (file_exists($file) && (!is_file($file) || @realpath($file) !== $file))) {
			throw new RuntimeException("Unsafe output at $relative.");
		}
		return $file;
	}

	public static function hash(?string $path): ?string
	{
		if (!$path || !file_exists($path)) return null;
		$digest = @hash_file('sha256', $path);
		if (!$digest) throw new RuntimeException('Cannot read the output for verification.');
		return $digest;
	}

	public function original(string $name): string
	{
		clearstatcache(true);
		$path = MediaRoots::resolve($this->roots['originals'], $name);
		if (!$path || !is_file($path)) throw new RuntimeException("Cannot read the original $name.");
		return $path;
	}
}
