<?php
declare(strict_types=1);

namespace Manager;

use RuntimeException;

final class LocalTarget extends TransferTarget
{
	public function __construct(private string $root)
	{
		$this->root = str_replace(['/', '\\'], DIRECTORY_SEPARATOR, $root);
	}

	private function resolve(string $path, bool $create = false): string
	{
		clearstatcache(true);
		$location = $this->root;
		$parts = explode('/', $path);
		$name = array_pop($parts);
		foreach (['', ...$parts] as $part) {
			if ($part === '.' || $part === '..' || str_contains($part, '\\')) throw new RuntimeException('Invalid rehearsal folder.');
			if ($part !== '') $location .= DIRECTORY_SEPARATOR . $part;
			if ($create && !file_exists($location) && !@mkdir($location, 0700)) throw new RuntimeException('Cannot prepare the local target.');
			if (is_link($location) || (file_exists($location) && (!is_dir($location) || realpath($location) !== $location))) {
				throw new RuntimeException('Unsafe local target directory.');
			}
		}
		if (in_array($name, ['', '.', '..'], true) || str_contains($name, '\\')) throw new RuntimeException('Invalid target name.');
		$file = $location . DIRECTORY_SEPARATOR . $name;
		if (is_link($file) || (file_exists($file) && (!is_file($file) || realpath($file) !== $file))) throw new RuntimeException("Unsafe target $path.");
		return $file;
	}

	public function check(): void
	{
		foreach ([Destinations::PUBLIC_ROOT, Destinations::PRIVATE_ROOT] as $root) $this->resolve("$root/check");
	}

	protected function size(string $path): ?int
	{
		$file = $this->resolve($path);
		if (!is_file($file)) return null;
		$bytes = @filesize($file);
		if ($bytes === false) throw new RuntimeException("Cannot read size of $path.");
		return $bytes;
	}

	public function hash(string $path): ?string
	{
		return OutputTree::hash($this->resolve($path));
	}

	protected function send(string $source, string $temp): void
	{
		if (!@copy($source, $this->resolve($temp, true))) throw new RuntimeException('Local staging failed.');
	}

	protected function prepareMove(string $from, string $to): void
	{
		$this->resolve($to, true);
	}

	protected function rename(string $temp, string $path): void
	{
		if (!@rename($this->resolve($temp), $this->resolve($path))) throw new RuntimeException("Could not install $path.");
	}

	protected function delete(string $path): void
	{
		if (!@unlink($this->resolve($path))) throw new RuntimeException("Could not remove $path.");
	}
}
