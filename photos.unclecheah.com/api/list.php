<?php
declare(strict_types=1);

use Photos\GalleryApi;
use Photos\MediaRoots;

ini_set('display_errors', '0');
require_once dirname(__DIR__, 2) . '/photos/GalleryApi.php';

GalleryApi::respond(static fn() => new MediaRoots(
	dirname(__DIR__) . '/data/photos',
	dirname(__DIR__) . '/data/thumbnails'
));
