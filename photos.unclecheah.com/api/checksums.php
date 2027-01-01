<?php
declare(strict_types=1);

use Photos\ChecksumApi;

ini_set('display_errors', '0');
$review = basename(dirname(__DIR__)) === 'photos-review' && basename(dirname(__DIR__, 2)) === 'test.unclecheah.com';
$private = $review ? dirname(__DIR__, 3) . '/photos-test' : dirname(__DIR__, 2) . '/photos';
require_once $private . '/ChecksumApi.php';

ChecksumApi::respond(dirname(__DIR__));
