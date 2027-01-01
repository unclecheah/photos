<?php
declare(strict_types=1);

ini_set('display_errors', '0');
require_once dirname(__DIR__) . '/src/bootstrap.php';

header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
$host = $_SERVER['HTTP_HOST'] ?? '';
$origin = $_SERVER['HTTP_ORIGIN'] ?? '';
if (!in_array($_SERVER['REMOTE_ADDR'], ['127.0.0.1', '::1'], true)
	|| !preg_match('/^(localhost|127\.0\.0\.1):\d+$/D', $host)
	|| ($origin !== '' && $origin !== 'http://' . $host)
	|| ($_SERVER['HTTP_SEC_FETCH_SITE'] ?? 'same-origin') === 'cross-site') {
	http_response_code(403);
	exit;
}
$path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
$method = $_SERVER['REQUEST_METHOD'];
if ($method === 'GET' && $path === '/api/logo') {
	header('Content-Type: image/png');
	readfile(dirname(__DIR__, 2) . '/photos.unclecheah.com/images/uc-marble-sm.png');
	exit;
}
if ($method === 'GET' && $path === '/api/preview' && ($_SERVER['HTTP_SEC_FETCH_SITE'] ?? '') === 'same-origin') {
	try {
		require_once dirname(__DIR__, 2) . '/dev/LocalMedia.php';
		$file = manager()->preview($_GET['kind'] ?? '', $_GET['path'] ?? '', $_GET['hash'] ?? '');
		LocalMedia::stream($file, Photos\MediaRoots::mime($file));
	} catch (Throwable) {
		http_response_code(404);
	}
	exit;
}
header('Content-Type: application/json; charset=utf-8');
if (($_SERVER['HTTP_X_PHOTO_MANAGER'] ?? '') !== 'local') {
	http_response_code(403);
	exit;
}
try {
	$app = manager();
	if ($method === 'GET' && $path === '/api/status') {
		$result = $app->status();
	} elseif ($method === 'GET' && $path === '/api/progress') {
		$result = ['active' => $app->active()];
	} elseif ($method === 'GET' && $path === '/api/profiles') {
		$result = $app->profiles();
	} elseif ($method === 'POST' && in_array($path, ['/api/profile', '/api/collection'], true)) {
		$data = json_decode(file_get_contents('php://input'), true, 512, JSON_THROW_ON_ERROR);
		$app->configure(substr($path, 5), $data);
		$result = ['saved' => true];
	} elseif ($method === 'GET' && $path === '/api/report') {
		$result = $app->report((int)($_GET['id'] ?? 0));
	} elseif ($method === 'POST' && $path === '/api/scan') {
		$result = ['id' => $app->scan(true)];
		http_response_code(202);
	} elseif ($method === 'POST' && $path === '/api/process') {
		$data = json_decode(file_get_contents('php://input'), true, 512, JSON_THROW_ON_ERROR);
		$result = ['id' => $app->start($data['operation'] ?? '', true, $data['config'] ?? [],
			$data['sections'] ?? [], ($data['confirm'] ?? false) === true, $data['previewId'] ?? 0, $data['confirmedRoot'] ?? '')];
		http_response_code(202);
	} elseif ($method === 'POST' && $path === '/api/settings') {
		$data = json_decode(file_get_contents('php://input'), false, 512, JSON_THROW_ON_ERROR);
		if (!is_object($data)) throw new RuntimeException('Expected settings.');
		$app->save($data);
		$result = $app->status();
	} else {
		http_response_code(404);
		exit;
	}
	echo json_encode($result, JSON_THROW_ON_ERROR);
} catch (Throwable $error) {
	http_response_code(400);
	$message = match (true) {
		$error instanceof JsonException => 'Invalid JSON. Check manager.local.json.',
		$error instanceof PDOException => 'Cannot access the manager database. Check PDO SQLite and storage.',
		$error instanceof RuntimeException => $error->getMessage(),
		default => 'Cannot complete the request. Check the local PHP console.',
	};
	echo json_encode(['error' => $message]);
}
