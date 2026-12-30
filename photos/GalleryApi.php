<?php
declare(strict_types=1);

namespace Photos;

require_once __DIR__ . '/DirectoryReader.php';

final class GalleryApi
{
	public static function respond(callable $getRoots): void
	{
		header('Content-Type: application/json; charset=utf-8');
		header('Cache-Control: no-store');
		if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
			header('Allow: GET');
			self::error(405, 'Only GET is supported.');
			return;
		}
		try {
			$folder = $_GET['folder'] ?? '';
			$listing = is_string($folder) ? (new DirectoryReader($getRoots()))->listing($folder) : null;
			if ($listing === null) {
				self::error(404, 'This folder is unavailable.');
				return;
			}
			echo json_encode($listing, JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES);
		} catch (\Throwable $error) {
			error_log($error->getMessage());
			self::error(503, 'The gallery is temporarily unavailable.');
		}
	}

	private static function error(int $status, string $message): void
	{
		http_response_code($status);
		echo json_encode(['error' => $message]);
	}
}
