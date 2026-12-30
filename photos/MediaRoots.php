<?php
declare(strict_types=1);

namespace Photos;

final class MediaRoots
{
	public const TYPES = [
		'jpg' => 'image/jpeg', 'jpeg' => 'image/jpeg',
		'png' => 'image/png', 'webp' => 'image/webp', 'mp4' => 'video/mp4',
	];

	public readonly string $photos;
	public readonly string $thumbnails;

	public function __construct(string $photos, string $thumbnails)
	{
		$this->photos = self::root($photos);
		$this->thumbnails = self::root($thumbnails);
	}

	private static function root(string $path): string
	{
		$root = $path === '' ? false : @realpath($path);
		if (!$root || !is_dir($root)) {
			throw new \RuntimeException('Media root unavailable');
		}
		return $root;
	}

	public static function visible(string $name): bool
	{
		return preg_match('~^[^._/\\\\:\x00-\x1f\x7f][^/\\\\:\x00-\x1f\x7f]*$~uD', $name) === 1
			&& rtrim($name, '. ') === $name;
	}

	// Check each component, including directory links before descending.
	public static function child(string $parent, string $name): ?string
	{
		if (!self::visible($name)) return null;
		$path = $parent . DIRECTORY_SEPARATOR . $name;
		if (@is_link($path) || @realpath($path) !== $path) return null;
		return $path;
	}

	public static function resolve(string $root, string $relative): ?string
	{
		if ($relative === '') return $root;
		foreach (explode('/', $relative) as $part) {
			$root = self::child($root, $part);
			if ($root === null) return null;
		}
		return $root;
	}

	public static function mime(string $name): ?string
	{
		return self::TYPES[strtolower(pathinfo($name, PATHINFO_EXTENSION))] ?? null;
	}
}
