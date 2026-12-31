<?php
declare(strict_types=1);

namespace Manager;

use RuntimeException;

final class Connection
{
	public function __construct(private array $options, private string $storage) {}

	public function summary(): array
	{
		$protocol = $this->options['protocol'] ?? 'local';
		$local = $protocol === 'local';
		$host = $local ? 'Local rehearsal' : (string)($this->options['host'] ?? '');
		$port = $this->options['port'] ?? ($protocol === 'sftp' ? 22 : 21);
		$site = $this->options['site'] ?? 'test.unclecheah.com';
		if (!in_array($site, ['test.unclecheah.com', Destinations::PUBLIC_ROOT], true)) throw new RuntimeException('Check connection.site.');
		$identity = [$protocol, $host, $port, $site, $this->options['user'] ?? '', $this->options['home'] ?? '', $this->options['hostKey'] ?? '', $this->options['tlsName'] ?? ''];
		$id = hash('sha256', json_encode($identity, JSON_THROW_ON_ERROR));
		return ['protocol' => $protocol, 'host' => $host, 'id' => $id, 'site' => $site,
			'publish' => $local || ($this->options['allowPublish'] ?? false) === true];
	}

	public function map(string $logical): string
	{
		[$root, $file] = explode('/', $logical, 2);
		if ($this->summary()['site'] === Destinations::PUBLIC_ROOT) return $logical;
		return ($root === Destinations::PUBLIC_ROOT ? 'test.unclecheah.com/photos-review' : 'photos-test') . '/' . $file;
	}

	public function open(): TransferTarget
	{
		$summary = $this->summary();
		if ($summary['protocol'] === 'local') return new LocalTarget($this->storage . '/rehearsal');
		if (!in_array($summary['protocol'], ['sftp', 'ftps'], true)) throw new RuntimeException('Choose sftp, ftps or local in connection.protocol.');
		return new CurlTarget($this->options);
	}
}
