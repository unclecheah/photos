<?php
declare(strict_types=1);

namespace Manager;

use Photos\MediaRoots;
use RuntimeException;

final class Inventory
{
	private const PHOTOS = ['jpg', 'jpeg', 'png', 'webp', 'heic'];
	private const VIDEOS = ['mov', 'mp4', 'avi', 'mkv'];
	private array $files = [];
	private array $directories = [];

	public function __construct(private array $roots, private array $previous = []) {}

	public function collect(callable $progress): array
	{
		$this->walk($this->roots['originals'], '', $progress);
		clearstatcache(true);
		foreach ($this->directories as $path => $names) {
			if (@scandir($path) !== $names) throw new RuntimeException('A source folder changed or became inaccessible. Scan again.');
		}
		foreach ($this->files as $name => $item) {
			$file = $this->roots['originals'] . DIRECTORY_SEPARATOR . str_replace('/', DIRECTORY_SEPARATOR, $name);
			if ($this->metadata($file) !== [$item['bytes'], $item['modified']] || @realpath($file) !== $file || is_link($file)) {
				throw new RuntimeException("Source changed while scanning $name. Scan again.");
			}
		}
		return $this->files;
	}

	private function metadata(string $file): array
	{
		$stat = @stat($file);
		if (!$stat) throw new RuntimeException('A source file became unavailable. Check the drive and scan again.');
		return [$stat['size'], $stat['mtime']];
	}

	private function walk(string $directory, string $prefix, callable $progress): void
	{
		$names = @scandir($directory);
		if ($names === false) throw new RuntimeException("Cannot read the source folder $prefix. Check permissions.");
		$this->directories[$directory] = $names;
		foreach ($names as $name) {
			if ($name[0] === '.' || $name[0] === '_') continue;
			$relative = $prefix . $name;
			$file = MediaRoots::child($directory, $name);
			if (!$file) throw new RuntimeException("Cannot safely inspect $relative. Check for links or unavailable files.");
			if (is_dir($file)) {
				$this->walk($file, $relative . '/', $progress);
				continue;
			}
			if (!is_file($file)) throw new RuntimeException("Cannot read $relative as a regular file.");
			$extension = strtolower(pathinfo($name, PATHINFO_EXTENSION));
			if (in_array($extension, self::PHOTOS, true)) $type = 'photo';
			elseif (in_array($extension, self::VIDEOS, true)) $type = 'video';
			else continue;

			$progress(count($this->files), $relative);
			[$bytes, $modified] = $this->metadata($file);
			$old = $this->previous[$relative] ?? null;
			if ($old && $old['bytes'] === $bytes && $old['modified'] === $modified) {
				$digest = $old['digest'];
			} else {
				$stream = @fopen($file, 'rb');
				if (!$stream) throw new RuntimeException("Cannot read $relative. Check permissions.");
				$hash = hash_init('sha256');
				$read = @hash_update_stream($hash, $stream);
				fclose($stream);
				if ($read !== $bytes) throw new RuntimeException("Could not read all of $relative. Check the drive and scan again.");
				$digest = hash_final($hash);
			}
			$media = $prefix . pathinfo($name, PATHINFO_FILENAME) . ($type === 'photo' ? '.jpg' : '.mp4');
			$thumbnail = $media . '.webp';
			$missing = [];
			if (!$this->exists('photos', $media)) $missing[] = 'media';
			if (!$this->exists('thumbnails', $thumbnail)) $missing[] = 'thumbnail';
			$this->files[$relative] = compact('type', 'bytes', 'modified', 'digest', 'media', 'thumbnail', 'missing');
		}
	}

	private function exists(string $root, string $relative): bool
	{
		$parent = $this->roots[$root];
		foreach (explode('/', $relative) as $name) {
			$path = $parent . DIRECTORY_SEPARATOR . $name;
			if (is_link($path)) throw new RuntimeException("Linked output detected at $root/$relative.");
			if (!file_exists($path)) {
				$folder = @opendir($parent);
				if (!$folder) throw new RuntimeException("Cannot inspect $root/$relative.");
				closedir($folder);
				return false;
			}
			$parent = MediaRoots::child($parent, $name);
			if (!$parent) throw new RuntimeException("Cannot safely inspect $root/$relative.");
		}
		if (!is_file($parent) || !($handle = @fopen($parent, 'rb'))) throw new RuntimeException("Invalid file at $root/$relative.");
		fclose($handle);
		return true;
	}
}
