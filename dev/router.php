<?php
declare(strict_types=1);

ini_set('display_errors', '0');
require_once dirname(__DIR__) . '/photos/GalleryApi.php';
require_once __DIR__ . '/LocalMedia.php';

$path = rawurldecode(explode('?', $_SERVER['REQUEST_URI'], 2)[0]);
if ($path === '/api/list.php') {
	Photos\GalleryApi::respond([LocalMedia::class, 'roots']);
} else {
	try {
		LocalMedia::serve($path);
	} catch (Throwable $error) {
		error_log($error->getMessage());
		http_response_code(503);
	}
}
