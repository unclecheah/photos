<?php
declare(strict_types=1);

use Photos\MediaRoots;

final class LocalMedia
{
	public static function roots(): MediaRoots
	{
		$config = dirname(__DIR__) . '/manager/config/manager.local.json';
		if (!file_exists($config)) {
			return new MediaRoots(__DIR__ . '/sample-data/photos', __DIR__ . '/sample-data/thumbnails');
		}
		$settings = json_decode(file_get_contents($config), true, 512, JSON_THROW_ON_ERROR);
		if (($settings['useSample'] ?? false) === true) {
			$sample = dirname(__DIR__) . '/manager/storage/sample';
			return new MediaRoots($sample . '/photos', $sample . '/thumbnails');
		}
		$paths = $settings['paths'] ?? [];
		foreach (['photos', 'thumbnails'] as $key) {
			if (!is_string($paths[$key] ?? null) || !preg_match('~^(?:[A-Za-z]:[/\\\\]|/)~', $paths[$key])) {
				throw new RuntimeException("Check paths.$key in manager.local.json");
			}
		}
		$roots = new MediaRoots($paths['photos'], $paths['thumbnails']);
		$directories = [$roots->photos, $roots->thumbnails];
		if (isset($paths['originals'])) {
			$originals = realpath($paths['originals']);
			if (!$originals) throw new RuntimeException('Check paths.originals in manager.local.json');
			$directories[] = $originals;
		}
		foreach ($directories as $i => $directory) {
			foreach (array_slice($directories, $i + 1) as $other) {
				$a = strtolower($directory) . DIRECTORY_SEPARATOR;
				$b = strtolower($other) . DIRECTORY_SEPARATOR;
				if (str_starts_with($a, $b) || str_starts_with($b, $a)) {
					throw new RuntimeException('Media directories must be separate');
				}
			}
		}
		return $roots;
	}

	public static function serve(string $path): void
	{
		if (!in_array($_SERVER['REQUEST_METHOD'], ['GET', 'HEAD'], true)) {
			header('Allow: GET, HEAD');
			http_response_code(405);
			return;
		}
		$mime = MediaRoots::mime($path);
		$file = null;
		if ($path === '/config/viewer.json') {
			$file = dirname(__DIR__) . '/photos.unclecheah.com/config/viewer.json';
			$mime = 'application/json';
		} elseif (str_starts_with($path, '/images/') && str_starts_with($mime ?? '', 'image/')) {
			$images = realpath(dirname(__DIR__) . '/photos.unclecheah.com/images');
			$file = MediaRoots::resolve($images, substr($path, 8));
		} elseif ($mime && preg_match('~^/data/(photos|thumbnails)/(.+)$~D', $path, $match)) {
			[, $group, $relative] = $match;
			if ($group === 'photos' || str_ends_with($relative, '.webp')) {
				$file = MediaRoots::resolve(self::roots()->$group, $relative);
			}
		}

		if (!$file || !is_file($file)) {
			http_response_code(404);
			return;
		}
		self::stream($file, $mime);
	}

	public static function stream(string $file, string $mime): void
	{
		$size = filesize($file);
		$start = 0;
		$end = $size - 1;
		header('Content-Type: ' . $mime);
		header('X-Content-Type-Options: nosniff');
		header('Accept-Ranges: bytes');
		$range = $_SERVER['HTTP_RANGE'] ?? '';
		if ($range !== '') {
			if (!preg_match('/^bytes=(\d*)-(\d*)$/D', $range, $parts) || $range === 'bytes=-') {
				$start = $size;
			} elseif ($parts[1] === '') {
				$start = max(0, $size - (int) $parts[2]);
			} else {
				$start = (int) $parts[1];
				if ($parts[2] !== '') $end = min($end, (int) $parts[2]);
			}
			if ($start > $end) {
				http_response_code(416);
				header("Content-Range: bytes */$size");
				return;
			}
			http_response_code(206);
			header("Content-Range: bytes $start-$end/$size");
		}
		$left = $end - $start + 1;
		header('Content-Length: ' . $left);
		if ($_SERVER['REQUEST_METHOD'] === 'HEAD') return;
		$input = @fopen($file, 'rb');
		if (!$input) {
			header_remove('Content-Length');
			http_response_code(404);
			return;
		}
		fseek($input, $start);
		while ($left > 0 && !connection_aborted()) {
			$chunk = fread($input, min($left, 65536));
			if ($chunk === false || $chunk === '') break;
			echo $chunk;
			$left -= strlen($chunk);
		}
		fclose($input);
	}
}
