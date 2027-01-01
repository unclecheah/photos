<?php
declare(strict_types=1);

namespace Manager;

use RuntimeException;

abstract class TransferTarget
{
	abstract public function check(): void;
	abstract protected function size(string $path): ?int;
	abstract public function hash(string $path): ?string;
	abstract protected function send(string $source, string $temp): void;
	abstract protected function rename(string $temp, string $path): void;
	abstract protected function delete(string $path): void;

	public function reconnect(): void {}

	protected function prepareMove(string $from, string $to): void {}

	final public function move(string $from, string $to, string $digest): void
	{
		$this->prepareMove($from, $to);
		if ($this->hash($from) !== $digest || $this->exists($to)) {
			throw new RuntimeException("Move blocked. Check $from and $to.");
		}
		try {
			$this->rename($from, $to);
			if (!$this->exists($to) || $this->exists($from)) throw new RuntimeException("Move failed for $to.");
		} catch (TransferFailure $error) {
			$error->renameAttempted = true;
			throw $error;
		}
	}

	public function serverChecksums(): bool
	{
		return false;
	}

	public function verificationSummary(): string
	{
		return '';
	}

	public function compare(array $paths, callable $progress): iterable
	{
		foreach ($paths as $index => $path) {
			$progress($index, $path);
			yield $index => $this->hash($path);
		}
	}

	final public function exists(string $path): bool
	{
		return $this->size($path) !== null;
	}

	final public function put(string $source, string $path, string $digest, ?string $previous, string $scope): void
	{
		$media = $scope === 'media';
		if ($media) clearstatcache(true, $source);
		$bytes = $media ? @filesize($source) : null;
		if ($bytes === false) throw new RuntimeException("Cannot check upload size for $path.");
		$temp = dirname($path) . '/.pm-' . bin2hex(random_bytes(16)) . '.part';
		try {
			$this->send($source, $temp);
			if ($this->hash($temp) !== $digest) throw new TransferFailure("Transfer verification failed for $path.");
			if ($this->hash($path) !== $previous) throw new RuntimeException("Destination changed during transfer: $path");
			try {
				$this->rename($temp, $path);
			} catch (TransferFailure $error) {
				// A lost reply may mean the rename already succeeded. Reconcile before retrying.
				$error->renameAttempted = true;
				throw $error;
			} catch (RuntimeException $error) {
				// Some servers refuse rename over an existing file. Keep the old version until verification.
				if (!$previous || $this->hash($path) !== $previous || (!$media && $this->hash($temp) !== $digest)) throw $error;
				try {
					$this->replace($temp, $path, $digest, $previous, $bytes);
				} catch (TransferFailure $failure) {
					// Never replay a two-step replacement with an uncertain backup.
					throw new RuntimeException("Check replacement of $path. " . $failure->getMessage());
				}
			}
		} catch (\Throwable $error) {
			try {
				$this->delete($temp);
			} catch (\Throwable) {
				// A disconnected target may leave this unique, hidden partial file behind.
			}
			throw $error;
		}
		// Media is hashed once while hidden. Confirm the rename using the directory listing.
		try {
			$installed = $media ? $this->size($path) === $bytes && !$this->exists($temp) : $this->hash($path) === $digest;
		} catch (TransferFailure $error) {
			$error->renameAttempted = true;
			throw $error;
		}
		if (!$installed) throw new RuntimeException("Final verification failed for $path.");
	}

	private function replace(string $temp, string $path, string $digest, string $previous, ?int $bytes): void
	{
		$backup = $temp . '.old';
		$this->rename($path, $backup);
		try {
			$this->rename($temp, $path);
			if ($bytes !== null ? $this->size($path) !== $bytes : $this->hash($path) !== $digest) {
				throw new RuntimeException("Replacement check failed for $path.");
			}
		} catch (\Throwable $failure) {
			if ($this->hash($path) === null) $this->rename($backup, $path);
			throw $failure;
		}
		$this->remove($backup, $previous);
	}

	// An interrupted replacement can leave either the verified or staged version.
	final public function remove(string $path, string|array $expected): string
	{
		$actual = $this->hash($path);
		if ($actual === null || !in_array($actual, (array)$expected, true)) {
			throw new RuntimeException("Destination changed before removal: $path. Stopped without deleting this file.");
		}
		$this->delete($path);
		if ($this->exists($path)) throw new RuntimeException("Could not verify removal of $path.");
		return $actual;
	}
}
