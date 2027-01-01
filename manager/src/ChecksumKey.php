<?php
declare(strict_types=1);

namespace Manager;

use RuntimeException;

// A destination-specific private backend file, never part of a Viewer build or report.
final class ChecksumKey
{
	private string $file;

	public function __construct(string $storage, string $id)
	{
		$this->file = $storage . '/checksums-' . $id . '.php';
	}

	public function read(): ?string
	{
		if (is_link($this->file) || !is_file($this->file)) return null;
		$content = @file_get_contents($this->file);
		return preg_match("~^<\\?php return '([a-f0-9]{64})';\n$~D", (string)$content, $match) ? $match[1] : null;
	}

	public function prepare(): string
	{
		if (!file_exists($this->file)) {
			$content = "<?php return '" . bin2hex(random_bytes(32)) . "';\n";
			$handle = @fopen($this->file, 'xb');
			if (!$handle) throw new RuntimeException('Cannot create the private checksum key.');
			try {
				if (PHP_OS_FAMILY !== 'Windows' && !chmod($this->file, 0600)) throw new RuntimeException('Cannot protect the checksum key.');
				if (fwrite($handle, $content) !== strlen($content)) throw new RuntimeException('Cannot save the checksum key.');
			} finally {
				fclose($handle);
			}
		}
		if (!$this->read()) throw new RuntimeException('Invalid private checksum key. Restore it from backup.');
		return realpath($this->file);
	}
}
