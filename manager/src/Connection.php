<?php
declare(strict_types=1);

namespace Manager;

use RuntimeException;

final class Connection
{
	public const TEST = 'test.unclecheah.com';
	public const REVIEW = self::TEST . '/photos-review';

	public function __construct(private array $options, private string $storage, private string $profile = '',
		private ?ChecksumClient $checksums = null) {}

	public static function paths(array $options): array
	{
		$production = ($options['site'] ?? '') === Destinations::PUBLIC_ROOT;
		$public = $options['publicRoot'] ?? ($production ? Destinations::PUBLIC_ROOT : self::REVIEW);
		$private = $options['privateRoot'] ?? ($production ? Destinations::PRIVATE_ROOT : 'photos-test');
		foreach ([$public, $private] as $root) {
			foreach (explode('/', $root) as $part) {
				if (!preg_match('/^[A-Za-z0-9][A-Za-z0-9._-]*$/D', $part) || str_ends_with($part, '.')) {
					throw new RuntimeException('Use account-relative folder names without leading slashes, links or traversal.');
				}
			}
		}
		$web = strtolower(explode('/', $public)[0]);
		$internal = strtolower(explode('/', $private)[0]);
		if ($internal === $web || str_contains($internal, '.') || in_array($internal, ['public_html','www','public_ftp'], true)) {
			throw new RuntimeException('Use a separate private top-level folder outside all website roots.');
		}
		return [$public, $private];
	}

	public function summary(): array
	{
		$o = $this->options;
		$protocol = $o['protocol'] ?? 'local';
		$local = $protocol === 'local';
		$host = $local ? 'Local rehearsal' : (string)($o['host'] ?? '');
		$port = $o['port'] ?? ($protocol === 'sftp' ? 22 : 21);
		[$publicRoot, $privateRoot] = self::paths($o);
		$site = explode('/', $publicRoot)[0];
		// Preserve the Stage 8 ownership keys for the two original mappings.
		$identity = [$protocol, $host, $port, $site, $o['user'] ?? '', $o['home'] ?? '', $o['hostKey'] ?? '', $o['tlsName'] ?? ''];
		if ([$publicRoot, $privateRoot] !== self::paths(['site' => $site])) array_push($identity, $publicRoot, $privateRoot);
		$id = hash('sha256', json_encode($identity, JSON_THROW_ON_ERROR));
		$name = $o['name'] ?? ($local ? 'Local rehearsal' : 'Private connection');
		$profile = $this->profile;
		return compact('protocol', 'host', 'id', 'site', 'name', 'profile', 'publicRoot', 'privateRoot') +
			['publish' => $local || ($o['allowPublish'] ?? false) === true];
	}

	public function map(string $logical): string
	{
		[$root, $file] = explode('/', $logical, 2);
		[$public, $private] = self::paths($this->options);
		return ($root === Destinations::PUBLIC_ROOT ? $public : $private) . '/' . $file;
	}

	public function checksumKey(): ChecksumKey
	{
		return new ChecksumKey($this->storage, $this->summary()['id']);
	}

	public function open(): TransferTarget
	{
		$summary = $this->summary();
		if ($summary['protocol'] === 'local') return new LocalTarget($this->storage . '/rehearsal');
		if (!in_array($summary['protocol'], ['sftp', 'ftps'], true)) throw new RuntimeException('Choose sftp, ftps or local in connection.protocol.');
		$options = $this->options;
		unset($options['credential']);
		if ($this->profile !== '' && $this->profile !== 'legacy' && !isset($options['protectedPassword'])) {
			throw new RuntimeException('Save the password in Deployment Settings before connecting.');
		}
		if (isset($options['protectedPassword'])) {
			$options['credential'] = Credentials::open($options['protectedPassword'], $summary['id']);
		}
		$key = $this->checksumKey()->read();
		$site = $summary['site'];
		$client = $this->checksums;
		if (!$client && $key && str_contains($site, '.') && filter_var($site, FILTER_VALIDATE_DOMAIN, FILTER_FLAG_HOSTNAME)) {
			$client = new ChecksumClient('https://' . $summary['publicRoot'] . '/api/checksums.php', $key);
		}
		return new CurlTarget($options, $client);
	}
}
