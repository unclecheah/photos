<?php
declare(strict_types=1);

namespace Manager;

// Only a signed answer to this exact request may verify hosted media.
final class ChecksumClient
{
	private \CurlHandle $http;
	private bool $ready = false;
	private bool $failed = false;

	public function __construct(string $url, private string $key, ?string $caFile = null)
	{
		$this->http = curl_init($url);
		$options = [
			CURLOPT_POST => true, CURLOPT_PROTOCOLS => CURLPROTO_HTTPS, CURLOPT_FOLLOWLOCATION => false,
			CURLOPT_PROXY => '', CURLOPT_SSL_VERIFYHOST => 2, CURLOPT_SSL_VERIFYPEER => true,
			CURLOPT_CONNECTTIMEOUT => 8, CURLOPT_TIMEOUT => 60, CURLOPT_RETURNTRANSFER => true,
		];
		if ($caFile) $options[CURLOPT_CAINFO] = $caFile;
		elseif (PHP_OS_FAMILY === 'Windows' && defined('CURLSSLOPT_NATIVE_CA')) $options[CURLOPT_SSL_OPTIONS] = CURLSSLOPT_NATIVE_CA;
		if (!curl_setopt_array($this->http, $options)) $this->failed = true;
	}

	public function available(): bool
	{
		if ($this->failed) return false;
		// Confirm the private key is installed before sending any filenames.
		if (!$this->ready) {
			$this->ready = $this->request([]) === [];
			$this->failed = !$this->ready;
		}
		return $this->ready;
	}

	public function retry(): void
	{
		if ($this->failed) {
			$this->ready = false;
			$this->failed = false;
		}
	}

	public function fetch(array $paths): ?array
	{
		if (!$this->available()) return null;
		$result = $this->request($paths);
		if ($result === null) $this->failed = true;
		return $result;
	}

	private function request(array $paths): ?array
	{
		$body = json_encode(['time' => time(), 'nonce' => bin2hex(random_bytes(16)), 'paths' => $paths], JSON_UNESCAPED_UNICODE);
		if (!$body || strlen($body) > 32768 || count($paths) > 24) return null;
		$signature = hash_hmac('sha256', "request\n" . $body, $this->key);
		$response = '';
		if (!curl_setopt_array($this->http, [
			CURLOPT_HTTPHEADER => ['Content-Type: application/json', 'X-Photos-Signature: ' . $signature],
			CURLOPT_POSTFIELDS => $body,
			CURLOPT_WRITEFUNCTION => static function ($curl, $bytes) use (&$response) {
				if (strlen($response) + strlen($bytes) > 4096) return 0;
				$response .= $bytes;
				return strlen($bytes);
			},
		])) return null;
		if (curl_exec($this->http) === false || curl_getinfo($this->http, CURLINFO_RESPONSE_CODE) !== 200) return null;
		$data = json_decode($response, true, 4);
		$hashes = $data['hashes'] ?? null;
		if (!is_array($hashes) || !array_is_list($hashes) || count($hashes) !== count($paths) || !is_string($data['mac'] ?? null)) return null;
		foreach ($hashes as $hash) {
			if (!is_string($hash) || !preg_match('/^[a-f0-9]{64}$/D', $hash)) return null;
		}
		$expected = hash_hmac('sha256', "response\n" . $signature . "\n" . implode("\n", $hashes), $this->key);
		return hash_equals($expected, $data['mac']) ? $hashes : null;
	}
}
