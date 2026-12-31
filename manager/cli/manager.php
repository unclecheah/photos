<?php
declare(strict_types=1);

require_once dirname(__DIR__) . '/src/bootstrap.php';

try {
	$app = manager();
	$command = $argv[1] ?? 'help';
	if ($command === 'worker') {
		while (true) {
			try {
				$app->work();
			} catch (RuntimeException $error) {
				fwrite(STDERR, $error->getMessage() . PHP_EOL);
			}
			usleep(300000);
		}
	}
	$code = 0;
	if (in_array($command, ['scan', 'generate', 'verify', 'rebuild-media', 'rebuild-thumbnail',
		...Manager\Manager::WEBSITE, ...Manager\Manager::MEDIA], true)) {
		$sections = array_values(array_diff(array_slice($argv, 2), ['--publish']));
		$id = $app->start($command, false, null, $sections, in_array('--publish', $argv, true));
		$result = array_column($app->status()['jobs'], null, 'id')[$id];
		if ($result['counts'] !== null) $result['report'] = $app->report($id);
		if ($result['state'] !== 'complete') $code = 1;
	} elseif ($command === 'status') {
		$result = $app->status();
	} elseif ($command === 'report') {
		$result = $app->report((int)($argv[2] ?? 0));
	} else {
		echo "Usage: php manager/cli/manager.php <command> [sections] [--publish]\n";
		echo "Media: scan generate verify rebuild-media rebuild-thumbnail plan-upload upload sync verify-remote\n";
		echo "Website: check build plan-website deploy (select frontend backend config branding)\n";
		echo "Other: status report <id> worker\n";
		exit($command === 'help' ? 0 : 1);
	}
	echo json_encode($result, JSON_THROW_ON_ERROR | JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE) . PHP_EOL;
	exit($code);
} catch (Throwable $error) {
	fwrite(STDERR, $error->getMessage() . PHP_EOL);
	exit(1);
}
