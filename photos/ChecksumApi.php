<?php
declare(strict_types=1);

namespace Photos;

use RuntimeException;
use Throwable;

require_once __DIR__ . '/MediaRoots.php';

// Read-only Manager API. Authenticate before parsing paths or opening media.
final class ChecksumApi
{
	public static function respond(string $public): void
	{
		header('Cache-Control: no-store');
		header('Content-Type: application/json');
		try {
			if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST' || !in_array($_SERVER['HTTPS'] ?? '', ['on', '1'], true)) {
				throw new RuntimeException();
			}
			$key = require __DIR__ . '/ChecksumKey.php';
			$body = file_get_contents('php://input', false, null, 0, 32769);
			echo self::answer($public, $key, $body, $_SERVER['HTTP_X_PHOTOS_SIGNATURE'] ?? '');
		} catch (Throwable) {
			http_response_code(403);
			echo '{}';
		}
	}

	public static function answer(string $public, string $key, string $body, string $signature): string
	{
		if (!preg_match('/^[a-f0-9]{64}$/D', $key) || strlen($body) > 32768 ||
			!hash_equals(hash_hmac('sha256', "request\n" . $body, $key), $signature)) throw new RuntimeException();
		$request = json_decode($body, true, 4, JSON_THROW_ON_ERROR);
		$paths = $request['paths'] ?? null;
		if (!is_int($request['time'] ?? null) || abs(time() - $request['time']) > 300 ||
			!preg_match('/^[a-f0-9]{32}$/D', $request['nonce'] ?? '') ||
			!is_array($paths) || !array_is_list($paths) || count($paths) > 24) throw new RuntimeException();
		$files = [];
		foreach ($paths as $path) $files[] = self::resolve($public, $path);
		$hashes = [];
		foreach ($files as $file) {
			$digest = @hash_file('sha256', $file);
			if ($digest === false) throw new RuntimeException();
			$hashes[] = $digest;
		}
		$mac = hash_hmac('sha256', "response\n" . $signature . "\n" . implode("\n", $hashes), $key);
		return json_encode(compact('hashes', 'mac'), JSON_THROW_ON_ERROR);
	}

	private static function resolve(string $public, string $relative): string
	{
		$parts = explode('/', $relative);
		$name = array_pop($parts);
		$type = $parts[0] ?? '';
		if (!in_array($type, ['photos', 'thumbnails'], true)) throw new RuntimeException();
		$dir = MediaRoots::resolve($public, 'data/' . implode('/', $parts));
		if (!$dir || !is_dir($dir)) throw new RuntimeException();
		// The only hidden files allowed are Manager uploads and replacement backups.
		if (!preg_match('/^\.pm-[a-f0-9]{32}\.part(?:\.old)?$/D', $name)) {
			$extension = $type === 'photos' ? '/\.(jpg|mp4)$/D' : '/\.(jpg|mp4)\.webp$/D';
			if (!MediaRoots::visible($name) || !preg_match($extension, $name)) throw new RuntimeException();
		}
		$file = $dir . DIRECTORY_SEPARATOR . $name;
		if (is_link($file) || @realpath($file) !== $file || !is_file($file)) throw new RuntimeException();
		return $file;
	}
}
