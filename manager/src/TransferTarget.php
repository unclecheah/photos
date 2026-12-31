<?php
declare(strict_types=1);

namespace Manager;

use RuntimeException;

abstract class TransferTarget
{
	abstract public function check(): void;
	abstract public function hash(string $path): ?string;
	abstract protected function send(string $source, string $temp): void;
	abstract protected function rename(string $temp, string $path): void;
	abstract protected function delete(string $path): void;

	final public function put(string $source, string $path, string $digest, ?string $previous): void
	{
		$temp = dirname($path) . '/.pm-' . bin2hex(random_bytes(16)) . '.part';
		try {
			$this->send($source, $temp);
			if ($this->hash($temp) !== $digest) throw new RuntimeException("Transfer verification failed for $path.");
			if ($this->hash($path) !== $previous) throw new RuntimeException("Destination changed during transfer: $path");
			try {
				$this->rename($temp, $path);
			} catch (RuntimeException $error) {
				// Some servers refuse rename over an existing file. Keep the old version until verification.
				if (!$previous || $this->hash($path) !== $previous || $this->hash($temp) !== $digest) throw $error;
				$backup = $temp . '.old';
				$this->rename($path, $backup);
				try {
					$this->rename($temp, $path);
					if ($this->hash($path) !== $digest) throw new RuntimeException("Replacement check failed for $path.");
				} catch (\Throwable $failure) {
					if ($this->hash($path) === null) $this->rename($backup, $path);
					throw $failure;
				}
				$this->remove($backup, $previous);
			}
		} catch (\Throwable $error) {
			try {
				$this->delete($temp);
			} catch (\Throwable) {
				// A disconnected target may leave this unique, hidden partial file behind.
			}
			throw $error;
		}
		if ($this->hash($path) !== $digest) throw new RuntimeException("Final verification failed for $path.");
	}

	final public function remove(string $path, string $expected): void
	{
		if ($this->hash($path) !== $expected) throw new RuntimeException("Destination changed before removal: $path");
		$this->delete($path);
		if ($this->hash($path) !== null) throw new RuntimeException("Could not verify removal of $path.");
	}
}
