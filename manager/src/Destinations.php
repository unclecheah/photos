<?php
declare(strict_types=1);

namespace Manager;

use Photos\MediaRoots;
use RuntimeException;

final class Destinations
{
	public const PUBLIC_ROOT = 'photos.unclecheah.com';
	public const PRIVATE_ROOT = 'photos';
	public const SCOPES = ['frontend', 'backend', 'config', 'branding'];
	public const BACKEND = [
		'photos/MediaRoots.php', 'photos/DirectoryReader.php', 'photos/GalleryApi.php',
		'photos/ChecksumApi.php', 'photos/ChecksumKey.php',
		'photos.unclecheah.com/api/list.php', 'photos.unclecheah.com/api/checksums.php',
	];

	public static function check(string $scope, string $path): void
	{
		foreach (explode('/', $path) as $component) {
			if (!MediaRoots::visible($component)) throw new RuntimeException('Invalid destination path.');
		}
		$public = self::PUBLIC_ROOT;
		$valid = match ($scope) {
			'frontend' => $path === "$public/index.html" || preg_match('~^photos\.unclecheah\.com/assets/[A-Za-z0-9_-]+\.(js|css|woff2?)$~D', $path),
			'backend' => in_array($path, self::BACKEND, true),
			'config' => $path === "$public/config/viewer.json",
			'branding' => $path === "$public/images/uc-marble-sm.png",
			'media' => preg_match('~^photos\.unclecheah\.com/data/(photos/.+\.(jpg|mp4)|thumbnails/.+\.(jpg|mp4)\.webp)$~D', $path),
			default => false,
		};
		if (!$valid) throw new RuntimeException("Destination outside the selected section: $path");
	}

	public static function media(array $roots, array $report): array
	{
		$tree = new OutputTree($roots);
		$entries = [];
		foreach (['media' => 'photos', 'thumbnail' => 'thumbnails'] as $type => $group) {
			foreach ($report['items'] as $item) {
				if ($item['status'] === 'deleted') continue;
				$name = $item[$type];
				$target = self::PUBLIC_ROOT . "/data/$group/$name";
				self::check('media', $target);
				$path = $tree->path($type, $name);
				$hash = $item['outputs'][$type]['hash'] ?? null;
				if (!$hash || !$path || OutputTree::hash($path) !== $hash) {
					throw new RuntimeException("Verify or generate $name before uploading.");
				}
				$entries[$target] = ['scope' => 'media', 'source' => $path, 'hash' => $hash];
				if ($type === 'thumbnail') $entries[$target]['requires'] = self::PUBLIC_ROOT . '/data/photos/' . $item['media'];
			}
		}
		return $entries;
	}
}
