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
	if (Manager\Maintenance::action($command) || in_array($command, ['scan', 'generate', 'verify', 'rebuild-media', 'rebuild-thumbnail',
		...Manager\Manager::WEBSITE, ...Manager\Manager::MEDIA], true)) {
		$sections = array_values(array_diff(array_slice($argv, 2), ['--publish']));
		$confirmedRoot = '';
		if ($command === 'deploy') {
			foreach ($sections as $index => $arg) {
				if (!str_starts_with($arg, '--confirm-root=')) continue;
				$confirmedRoot = rtrim(substr($arg, strlen('--confirm-root=')), '/');
				unset($sections[$index]);
			}
		}
		$publish = in_array('--publish', $argv, true);
		$preview = 0;
		if (Manager\Maintenance::action($command) || $command === 'reconcile') {
			foreach ($sections as $arg) {
				if (preg_match('/^--confirm=(\d+)$/D', $arg, $match)) $preview = (int)$match[1];
			}
			if (in_array($command, Manager\Maintenance::REMOTE, true) && $app->status()['config']['target']['protocol'] !== 'local' && !$publish) {
				throw new RuntimeException('Add --publish for confirmed remote maintenance.');
			}
			$publish = $preview > 0;
		}
		$id = $app->start($command, false, null, $sections, $publish, $preview, $confirmedRoot);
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
		echo "Manual uploads: plan-reconcile then reconcile --confirm=<preview job id> (local records only)\n";
		echo "Website: check build plan-website deploy (select frontend backend config branding)\n";
		echo "Deploying to a hosted top-level folder also requires --confirm-root=<public-folder>\n";
		echo "Maintenance: plan-<action> then <action> --confirm=<preview job id> [--publish]\n";
		echo "Actions: clear-local clear-remote reset-collection rebuild-all clear-history\n";
		echo "Other: status report <id> worker\n";
		exit($command === 'help' ? 0 : 1);
	}
	echo json_encode($result, JSON_THROW_ON_ERROR | JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE) . PHP_EOL;
	exit($code);
} catch (Throwable $error) {
	fwrite(STDERR, $error->getMessage() . PHP_EOL);
	exit(1);
}
