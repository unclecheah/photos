<?php
declare(strict_types=1);

use Manager\Settings;
use Manager\History;
use Manager\Manager;

require_once dirname(__DIR__, 2) . '/photos/MediaRoots.php';
spl_autoload_register(static function (string $class): void {
	if (str_starts_with($class, 'Manager\\')) require_once __DIR__ . '/' . substr($class, 8) . '.php';
});

function manager(): Manager
{
	$root = dirname(__DIR__);
	$storage = $root . '/storage';
	if (!is_dir($storage) && !@mkdir($storage, 0700, true) && !is_dir($storage)) {
		throw new RuntimeException('Cannot create private manager storage.');
	}
	return new Manager(new Settings($root . '/config/manager.local.json', $storage . '/sample'), new History($storage));
}
