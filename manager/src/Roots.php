<?php
declare(strict_types=1);

namespace Manager;

use RuntimeException;

final class Roots
{
	private static function key(string $path): string
	{
		return mb_strtolower(rtrim(str_replace('\\', '/', $path), '/') . '/', 'UTF-8');
	}

	private static function overlaps(string $a, string $b): bool
	{
		return str_starts_with($a, $b) || str_starts_with($b, $a);
	}

	public static function verify(array $config): array
	{
		clearstatcache(true);
		$paths = $identities = [];
		$project = self::key(dirname(__DIR__, 2));
		foreach ($config['paths'] as $name => $value) {
			if (!preg_match('~^(?:[A-Za-z]:/|/)~', $value) || str_contains($value, "\0")) {
				throw new RuntimeException("Choose an absolute path for $name in Settings.");
			}
			$root = @realpath($value);
			if (!$root || !is_dir($root) || !($stat = @stat($root)) || !($handle = @opendir($root))) {
				throw new RuntimeException("The $name folder is unavailable. Check the drive and folder permissions.");
			}
			closedir($handle);
			$key = self::key($root);
			if (dirname($root) === $root || (!$config['sample'] && self::overlaps($key, $project))) {
				throw new RuntimeException("Choose a dedicated $name folder outside the project and below a drive root.");
			}
			if (is_link($value) || self::key($value) !== $key) {
				throw new RuntimeException("Use the real $name folder path without links or relative segments.");
			}
			foreach ($paths as $other => $path) {
				if (self::overlaps($key, self::key($path))) {
					throw new RuntimeException("The $name and $other folders must be separate and cannot be nested.");
				}
			}
			$paths[$name] = $root;
			// Windows exposes creation time through ctime. Unix directory ctime changes with contents.
			$identities[$name] = [$key, $stat['dev'], $stat['ino'], PHP_OS_FAMILY === 'Windows' ? $stat['ctime'] : null];
		}
		return [$paths, hash('sha256', json_encode($identities, JSON_THROW_ON_ERROR))];
	}
}
