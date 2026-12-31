<?php
declare(strict_types=1);

namespace Manager;

use RuntimeException;

final class Tools
{
	private array $programs = [];

	public function __construct(array $configured = [])
	{
		foreach (['magick', 'ffmpeg', 'ffprobe'] as $name) {
			$local = dirname(__DIR__) . '/storage/tools/' . $name . (PHP_OS_FAMILY === 'Windows' ? '.exe' : '');
			$value = $configured[$name] ?? null;
			if ($value !== null && (!is_string($value) || !preg_match('~^(?:[A-Za-z]:[/\\\\]|/)~', $value))) {
				throw new RuntimeException("Use an absolute path for tools.$name.");
			}
			$this->programs[$name] = $value ?? (is_file($local) ? $local : $name);
		}
	}

	public function profile(): ?string
	{
		$path = dirname($this->programs['magick']) . '/sRGB.icc';
		return is_file($path) ? $path : null;
	}

	// Use argument arrays, and files for both output channels to avoid a full stderr pipe stalling a worker.
	public function run(string $name, array $args, ?string $input = null, ?string $output = null): string
	{
		$log = tmpfile();
		$out = $output === null ? tmpfile() : ['file', $output, 'wb'];
		$null = PHP_OS_FAMILY === 'Windows' ? 'NUL' : '/dev/null';
		$process = @proc_open([$this->programs[$name], ...$args], [
			['file', $input ?? $null, 'rb'], $out, $log
		], $pipes, null, null, ['bypass_shell' => true]);
		if (!$process) throw new RuntimeException("Cannot launch $name. Check tools.$name in manager.local.json.");
		$exit = proc_close($process);
		if ($exit !== 0) {
			rewind($log);
			$message = trim((string)fgets($log, 320));
			if ($exit === 127 || !$message) $message = "Check tools.$name and the input file.";
			throw new RuntimeException("$name failed ($exit). " . mb_scrub($message, 'UTF-8'));
		}
		if ($output !== null) return '';
		rewind($out);
		return stream_get_contents($out);
	}
}
