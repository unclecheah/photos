<?php
declare(strict_types=1);

namespace Photos;

require_once __DIR__ . '/MediaRoots.php';

final class DirectoryReader
{
	public function __construct(private MediaRoots $roots) {}

	public function listing(string $folder): ?array
	{
		$thumbs = MediaRoots::resolve($this->roots->thumbnails, $folder);
		$photos = MediaRoots::resolve($this->roots->photos, $folder);
		if (!$thumbs || !$photos || !is_dir($thumbs) || !is_dir($photos)) return null;

		$listing = $this->scan($thumbs, $photos, $folder);
		if ($folder !== '' && !$listing['albums'] && !$listing['media']) return null;

		$path = '';
		$breadcrumbs = [];
		foreach ($folder === '' ? [] : explode('/', $folder) as $name) {
			$path = self::join($path, $name);
			$breadcrumbs[] = ['name' => $name, 'path' => $path];
		}
		return ['breadcrumbs' => $breadcrumbs] + $listing;
	}

	private static function join(string $folder, string $name): string
	{
		return $folder === '' ? $name : "$folder/$name";
	}

	private function scan(string $thumbs, string $photos, string $folder): array
	{
		$names = @scandir($thumbs, SCANDIR_SORT_NONE);
		if ($names === false) throw new \RuntimeException('Cannot read folder');
		$albums = $media = [];
		foreach ($names as $name) {
			$thumbnail = MediaRoots::child($thumbs, $name);
			if (!$thumbnail) continue;
			if (is_dir($thumbnail)) {
				$directory = MediaRoots::child($photos, $name);
				if (!$directory || !is_dir($directory)) continue;
				$path = self::join($folder, $name);
				$nested = $this->scan($thumbnail, $directory, $path);
				$album = self::summary($name, $path, $nested);
				if ($album) $albums[] = $album;
			} elseif (str_ends_with($name, '.webp')) {
				$item = self::pair($folder, $photos, substr($name, 0, -5), $thumbnail);
				if ($item) $media[] = $item;
			}
		}
		$compare = static fn($a, $b) => strnatcasecmp($a['name'], $b['name']) ?: strcmp($a['name'], $b['name']);
		usort($albums, $compare);
		usort($media, $compare);
		return compact('albums', 'media');
	}

	private static function summary(string $name, string $path, array $listing): ?array
	{
		$children = $listing['albums'];
		$media = $listing['media'];
		$thumbnail = $media[0]['thumbnail'] ?? $children[0]['thumbnail'] ?? null;
		if (!$thumbnail) return null;
		$albums = count($children);
		$photos = array_sum(array_column($children, 'photos'));
		$videos = array_sum(array_column($children, 'videos'));
		foreach ($media as $item) {
			if ($item['type'] === 'photo') $photos++;
			else $videos++;
		}
		return compact('name', 'path', 'thumbnail', 'albums', 'photos', 'videos');
	}

	private static function pair(string $folder, string $photos, string $name, string $thumb): ?array
	{
		$mime = MediaRoots::mime($name);
		if (!$mime || !is_file($thumb)) return null;
		$file = MediaRoots::child($photos, $name);
		if (!$file || !is_file($file) || !@filesize($file)) return null;
		$stream = @fopen($file, 'rb');
		if (!$stream) return null;
		fclose($stream);

		$size = @getimagesize($thumb);
		if (!$size || $size[2] !== IMAGETYPE_WEBP || !$size[0] || !$size[1]) return null;
		$path = implode('/', array_map('rawurlencode', explode('/', self::join($folder, $name))));
		return [
			'name' => $name,
			'type' => $mime === 'video/mp4' ? 'video' : 'photo',
			'url' => self::asset("/data/photos/$path", $file),
			'thumbnail' => self::asset("/data/thumbnails/$path.webp", $thumb),
			'width' => $size[0],
			'height' => $size[1],
		];
	}

	private static function asset(string $url, string $file): string
	{
		return $url . '?v=' . filemtime($file) . '-' . filesize($file);
	}
}
