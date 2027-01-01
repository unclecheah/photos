<?php
declare(strict_types=1);

namespace Manager;

use RuntimeException;

// Keep FTPS uploads separate from listings and readback, reusing both sessions for this job.
final class CurlTarget extends TransferTarget
{
	private \CurlHandle $handle;
	private ?\CurlHandle $uploader = null;
	private array $options;
	private string $base;
	private string $home;
	private bool $ssh;
	private array $folders = [];
	private array $roots;
	private array $paths;
	private int $serverReads = 0;
	private int $downloads = 0;

	public function __construct(array $config, private ?ChecksumClient $checksums = null)
	{
		$this->ssh = $config['protocol'] === 'sftp';
		$this->paths = Connection::paths($config);
		$this->roots = array_map(static fn($path) => explode('/', $path)[0], $this->paths);
		$host = $config['host'] ?? '';
		$port = $config['port'] ?? ($this->ssh ? 22 : 21);
		$home = $config['home'] ?? '';
		$user = $config['user'] ?? '';
		if (!extension_loaded('curl')) throw new RuntimeException('Enable PHP cURL for file transfers.');
		if (!filter_var($host, FILTER_VALIDATE_DOMAIN, FILTER_FLAG_HOSTNAME) || !is_int($port) || $port < 1 || $port > 65535
			|| !preg_match('~^/(?:[A-Za-z0-9_-]+/)*[A-Za-z0-9_-]*$~D', $home) || !is_string($user) || $user === '') {
			throw new RuntimeException('Check the private connection host, port, user and absolute account home.');
		}
		$this->home = rtrim($home, '/');
		$name = $this->ssh ? $host : ($config['tlsName'] ?? $host);
		if (!filter_var($name, FILTER_VALIDATE_DOMAIN, FILTER_FLAG_HOSTNAME)) throw new RuntimeException('Invalid TLS hostname.');
		$this->base = ($this->ssh ? 'sftp://' : 'ftp://') . $name . ':' . $port . ($this->ssh ? '' : '/');
		$this->handle = curl_init();
		$this->options = [
			CURLOPT_USERNAME => $user, CURLOPT_CONNECTTIMEOUT => 15, CURLOPT_LOW_SPEED_LIMIT => 1, CURLOPT_LOW_SPEED_TIME => 60,
			CURLOPT_PROTOCOLS => $this->ssh ? CURLPROTO_SFTP : CURLPROTO_FTP, CURLOPT_FOLLOWLOCATION => false,
			CURLOPT_RETURNTRANSFER => true, CURLOPT_PROXY => '',
		];
		if ($name !== $host) $this->options[CURLOPT_CONNECT_TO] = ["$name:$port:$host:$port"];
		if ($this->ssh) {
			$pin = rtrim(preg_replace('/^SHA256:/', '', $config['hostKey'] ?? ''), '=');
			if (!defined('CURLOPT_SSH_HOST_PUBLIC_KEY_SHA256') || !preg_match('~^[A-Za-z0-9+/]{43}$~D', $pin)) {
				throw new RuntimeException('Set connection.hostKey to the verified SHA256 SFTP host fingerprint.');
			}
			$this->options[CURLOPT_SSH_HOST_PUBLIC_KEY_SHA256] = $pin . '=';
			if (isset($config['privateKey'])) {
				if (!is_file($config['privateKey'])) throw new RuntimeException('Check the SSH private key reference.');
				$this->options[CURLOPT_SSH_AUTH_TYPES] = CURLSSH_AUTH_PUBLICKEY;
				$this->options[CURLOPT_SSH_PRIVATE_KEYFILE] = $config['privateKey'];
				if (isset($config['passphraseEnv'])) $this->options[CURLOPT_KEYPASSWD] = self::secret($config['passphraseEnv']);
			} else {
				$this->options[CURLOPT_SSH_AUTH_TYPES] = CURLSSH_AUTH_PASSWORD;
			}
		} else {
			$this->options += [
				CURLOPT_USE_SSL => CURLUSESSL_ALL, CURLOPT_FTPSSLAUTH => CURLFTPAUTH_TLS,
				CURLOPT_FTP_FILEMETHOD => CURLFTPMETHOD_SINGLECWD,
				CURLOPT_SSL_VERIFYHOST => 2, CURLOPT_SSL_VERIFYPEER => true, CURLOPT_FTP_SKIP_PASV_IP => true,
			];
			if (isset($config['caFile'])) $this->options[CURLOPT_CAINFO] = $config['caFile'];
			elseif (PHP_OS_FAMILY === 'Windows' && defined('CURLSSLOPT_NATIVE_CA')) $this->options[CURLOPT_SSL_OPTIONS] = CURLSSLOPT_NATIVE_CA;
		}
		if (!isset($this->options[CURLOPT_SSH_PRIVATE_KEYFILE])) {
			$this->options[CURLOPT_PASSWORD] = $config['credential'] ?? self::secret($config['passwordEnv'] ?? '');
		}
	}

	private static function secret(string $key): string
	{
		if (!preg_match('/^[A-Z_][A-Z0-9_]*$/iD', $key) || (string)getenv($key) === '') {
			throw new RuntimeException('The configured credential environment variable is unavailable.');
		}
		return getenv($key);
	}

	public function reconnect(): void
	{
		$this->handle = curl_init();
		$this->uploader = null;
		$this->folders = [];
		$this->checksums?->retry();
	}

	private function request(string $relative, array $options = [], ?\CurlHandle $handle = null): string
	{
		$url = $this->base . implode('/', array_map('rawurlencode', explode('/', $this->home . '/' . $relative)));
		$handle ??= $this->handle;
		curl_reset($handle);
		if (!curl_setopt_array($handle, $this->options + [CURLOPT_URL => $url]) || !curl_setopt_array($handle, $options)) {
			throw new RuntimeException('Transfer options unavailable. Check the PHP cURL build.');
		}
		$result = curl_exec($handle);
		if ($result === false) {
			$code = curl_errno($handle);
			$status = curl_getinfo($handle, CURLINFO_RESPONSE_CODE);
			$operation = isset($options[CURLOPT_UPLOAD]) ? 'Upload' : (isset($options[CURLOPT_WRITEFUNCTION]) ? 'Readback' :
				(isset($options[CURLOPT_QUOTE]) ? 'Command' : 'Listing'));
			// Keep server text, connection options and credentials out of saved reports.
			$message = "$operation failed ($code). " . curl_strerror($code);
			if ($status) $message .= " · Server reply $status";
			if (isset($options[CURLOPT_UPLOAD])) {
				$message .= ' · Sent ' . curl_getinfo($handle, CURLINFO_SIZE_UPLOAD_T) . ' of ' . $options[CURLOPT_INFILESIZE] . ' bytes';
			} elseif (isset($options[CURLOPT_WRITEFUNCTION])) {
				$message .= ' · Received ' . curl_getinfo($handle, CURLINFO_SIZE_DOWNLOAD_T) . ' bytes';
			}
			// Disconnects, incomplete data, timeouts and temporary FTP data-channel errors.
			if (in_array($code, [6, 7, 18, 28, 30, 52, 55, 56], true) || in_array($status, [421, 425, 426, 450, 451], true)) {
				throw new TransferFailure($message, $code);
			}
			throw new RuntimeException($message);
		}
		return (string)$result;
	}

	private function listing(string $dir): array
	{
		if (isset($this->folders[$dir])) return $this->folders[$dir];
		$text = $this->request($dir === '' ? '' : "$dir/", $this->ssh ? [] : [CURLOPT_CUSTOMREQUEST => 'LIST -a']);
		$files = [];
		foreach (explode("\n", $text) as $line) {
			$line = rtrim($line, "\r");
			if ($line === '' || preg_match('/^total \d+$/D', $line)) continue;
			if (!preg_match('/^([dl-])\S*\s+(?:\d+\s+)?\S+\s+\S+\s+(\d+)\s+\S+\s+\d+\s+(?:\d+:\d+|\d{4})\s(.*)$/D', $line, $match)) {
				throw new RuntimeException('The transfer server returned an unsupported directory listing.');
			}
			$name = $match[1] === 'l' ? explode(' -> ', $match[3], 2)[0] : $match[3];
			$files[$name] = ['type' => $match[1], 'size' => (int)$match[2]];
		}
		return $this->folders[$dir] = $files;
	}

	public function check(): void
	{
		foreach ($this->roots as $i => $name) {
			if ($i === 1 && !isset($this->listing('')[$name])) continue;
			if (($this->listing('')[$name]['type'] ?? '') !== 'd') throw new RuntimeException("Expected an existing directory named $name in the configured account home.");
			$this->listing($name);
			$this->directory($this->paths[$i] . '/check', false);
		}
	}

	private function argument(string $path): string
	{
		$name = $this->home . '/' . $path;
		if (preg_match('/[\x00-\x1f\x7f]/', $name)) throw new RuntimeException('Invalid transfer name.');
		return $this->ssh ? '"' . addcslashes($name, "\\\"") . '"' : $name;
	}

	private function command(array $commands, string $parent): void
	{
		unset($this->folders[$parent]);
		// Commands use absolute paths. Stay in the parent for the next FTPS listing.
		$dir = $this->ssh || $parent === '' ? '' : "$parent/";
		$this->request($dir, [CURLOPT_NOBODY => true, CURLOPT_QUOTE => $commands]);
	}

	private function directory(string $path, bool $create): bool
	{
		$at = '';
		foreach (explode('/', dirname($path)) as $part) {
			$dir = $at === '' ? $part : "$at/$part";
			$type = $this->listing($at)[$part]['type'] ?? null;
			if (!$type && !$create) return false;
			if (!$type && ($at !== '' || $part === $this->roots[1])) {
				$this->command([($this->ssh ? 'mkdir ' : 'MKD ') . $this->argument($dir)], $at);
				$type = $this->listing($at)[$part]['type'] ?? null;
			}
			if ($type !== 'd') throw new RuntimeException("Missing or unsafe directory $dir.");
			$at = $dir;
		}
		return true;
	}

	protected function size(string $path): ?int
	{
		if (!$this->directory($path, false)) return null;
		$file = $this->listing(dirname($path))[basename($path)] ?? null;
		if (!$file) return null;
		if ($file['type'] !== '-') throw new RuntimeException("Not a regular remote file: $path");
		return $file['size'];
	}

	public function serverChecksums(): bool
	{
		return $this->checksums?->available() ?? false;
	}

	public function verificationSummary(): string
	{
		if (!$this->serverReads && !$this->downloads) return '';
		return "SHA-256 checks · $this->serverReads on server · $this->downloads by download";
	}

	private function relative(string $path): ?string
	{
		$prefix = $this->paths[0] . '/data/';
		return str_starts_with($path, $prefix) ? substr($path, strlen($prefix)) : null;
	}

	// Batch independent comparisons only. Never reuse results for a subsequent write or removal.
	public function compare(array $paths, callable $progress): iterable
	{
		if (!$paths || $this->relative(reset($paths)) === null) {
			yield from parent::compare($paths, $progress);
			return;
		}
		foreach (array_chunk($paths, 24, true) as $chunk) {
			$pending = [];
			$bytes = 0;
			foreach ($chunk as $index => $path) {
				$progress($index, $path);
				$size = $this->size($path);
				if ($pending && $bytes + $size > 67108864) {
					yield from $this->batch($pending);
					$pending = [];
					$bytes = 0;
				}
				$pending[$index] = $size === null ? null : $path;
				$bytes += $size;
			}
			if ($pending) yield from $this->batch($pending);
		}
	}

	private function batch(array $paths): iterable
	{
		$relative = array_map($this->relative(...), array_values(array_filter($paths)));
		$results = $relative ? $this->remoteHashes($relative) : [];
		$i = 0;
		foreach ($paths as $index => $path) {
			yield $index => $path === null ? null : $results[$i++];
		}
	}

	private function remoteHashes(array $paths): array
	{
		$results = $this->checksums?->fetch($paths);
		if ($results === null) throw new TransferFailure('Server-side SHA-256 unavailable. Check the PHP backend and HTTPS address. No media downloaded.');
		$this->serverReads += count($results);
		return $results;
	}

	public function hash(string $path): ?string
	{
		if (!$this->exists($path)) return null;
		$relative = $this->relative($path);
		if ($relative !== null) return $this->remoteHashes([$relative])[0];
		return $this->download($path);
	}

	private function download(string $path): string
	{
		$this->downloads++;
		$hash = hash_init('sha256');
		$this->request($path, [CURLOPT_WRITEFUNCTION => static function ($curl, $bytes) use ($hash) {
			hash_update($hash, $bytes);
			return strlen($bytes);
		}]);
		return hash_final($hash);
	}

	protected function send(string $source, string $temp): void
	{
		if ($this->relative($temp) !== null && !$this->serverChecksums()) {
			throw new TransferFailure('Server-side SHA-256 unavailable. Media upload deferred.');
		}
		$this->directory($temp, true);
		$file = @fopen($source, 'rb');
		if (!$file) throw new RuntimeException('Cannot open verified local file.');
		try {
			$upload = $this->ssh ? curl_init() : ($this->uploader ??= curl_init());
			// On Windows, tiny writes can finish before the FTPS peer completes its
			// data-channel setup, stalling TLS shutdown. Pace only the first read.
			$pace = !$this->ssh && PHP_OS_FAMILY === 'Windows';
			$this->request($temp, [CURLOPT_UPLOAD => true, CURLOPT_INFILESIZE => fstat($file)['size'],
				CURLOPT_READFUNCTION => static function ($curl, $unused, $size) use ($file, &$pace) {
					if ($pace) {
						usleep(10000);
						$pace = false;
					}
					return fread($file, $size);
				}], $upload);
		} finally {
			fclose($file);
			unset($this->folders[dirname($temp)]);
		}
	}

	protected function prepareMove(string $from, string $to): void
	{
		$this->directory($to, true);
		unset($this->folders[dirname($from)], $this->folders[dirname($to)]);
	}

	protected function rename(string $temp, string $path): void
	{
		unset($this->folders[dirname($temp)]);
		$from = $this->argument($temp);
		$to = $this->argument($path);
		$this->command($this->ssh ? ["rename $from $to"] : ["RNFR $from", "RNTO $to"], dirname($path));
	}

	protected function delete(string $path): void
	{
		$this->command([($this->ssh ? 'rm ' : 'DELE ') . $this->argument($path)], dirname($path));
	}
}
