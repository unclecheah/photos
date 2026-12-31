<?php
declare(strict_types=1);

namespace Manager;

use RuntimeException;

final class Profiles
{
	private array $list;
	private string $active;

	public function __construct(private object $data, private string $storage)
	{
		$defaults = ['protocol' => 'ftps', 'port' => 21, 'home' => '/', 'user' => '', 'allowPublish' => false];
		$this->list = [
			'local' => ['name' => 'Local rehearsal', 'protocol' => 'local'],
			'test' => ['name' => 'Test', 'host' => Connection::TEST, 'tlsName' => 'scluster08.stablehost.com'] + $defaults,
			'production' => ['name' => 'Production', 'host' => Destinations::PUBLIC_ROOT, 'site' => Destinations::PUBLIC_ROOT] + $defaults,
		];
		if (isset($data->connection)) $this->list['legacy'] = (array)$data->connection;
		foreach ($data->profiles ?? [] as $key => $profile) {
			if (!in_array($key, ['local', 'legacy'], true)) $this->list[$key] = (array)$profile;
		}
		$this->active = $data->activeProfile ?? (isset($data->connection) ? 'legacy' : 'local');
		if (!isset($this->list[$this->active])) throw new RuntimeException('Unknown active deployment profile.');
	}

	public function connection(): Connection
	{
		return new Connection($this->list[$this->active], $this->storage, $this->active);
	}

	public function view(): array
	{
		$profiles = [];
		foreach ($this->list as $key => $o) {
			$info = (new Connection($o, $this->storage))->summary();
			$row = ['key' => $key, 'name' => $info['name'], 'publicRoot' => $info['publicRoot'], 'privateRoot' => $info['privateRoot'],
				'editable' => !in_array($key, ['legacy','local'], true), 'saved' => isset($o['protectedPassword'])];
			if ($row['editable']) $row += array_intersect_key($o, array_flip(['protocol','host','port','home','user','tlsName','hostKey','allowPublish']));
			$profiles[] = $row;
		}
		return ['active' => $this->active, 'profiles' => $profiles, 'revision' => $this->revision()];
	}

	private function revision(): string
	{
		return hash('sha256', json_encode([$this->active, $this->list], JSON_THROW_ON_ERROR));
	}

	public function change(array $input): void
	{
		if (($input['revision'] ?? '') !== $this->revision()) throw new RuntimeException('Deployment settings changed. Reload before saving.');
		$key = $input['key'] ?? '';
		$new = $key === 'new';
		if (!$new && !isset($this->list[$key])) throw new RuntimeException('Unknown profile.');
		if ($new) $key = 'p-' . bin2hex(random_bytes(8));
		if (!in_array($key, ['local','legacy'], true)) {
			$fields = ['name','protocol','host','home','user','publicRoot','privateRoot'];
			$fields[] = ($input['protocol'] ?? '') === 'sftp' ? 'hostKey' : 'tlsName';
			$o = [];
			foreach ($fields as $field) $o[$field] = trim((string)($input[$field] ?? ''));
			$o['port'] = $input['port'] ?? 0;
			$o['allowPublish'] = ($input['allowPublish'] ?? false) === true;
			if ($o['name'] === '' || mb_strlen($o['name']) > 48 || $o['user'] === '' || preg_match('/[\x00-\x1f\x7f]/', $o['user'] . $o['name']) ||
				!in_array($o['protocol'], ['ftps','sftp'], true) || !is_int($o['port']) || $o['port'] < 1 || $o['port'] > 65535 ||
				!filter_var($o['host'], FILTER_VALIDATE_DOMAIN, FILTER_FLAG_HOSTNAME) ||
				!preg_match('~^/(?:[A-Za-z0-9_-]+/)*[A-Za-z0-9_-]*$~D', $o['home'])) {
				throw new RuntimeException('Check the profile name, hostname, username, port and absolute account home.');
			}
			foreach ($this->list as $id => $entry) {
				if ($id !== $key && strcasecmp($entry['name'] ?? 'Private connection', $o['name']) === 0) throw new RuntimeException('Choose a unique profile name.');
			}
			if (isset($o['tlsName']) && $o['tlsName'] === '') unset($o['tlsName']);
			if (isset($o['tlsName']) && !filter_var($o['tlsName'], FILTER_VALIDATE_DOMAIN, FILTER_FLAG_HOSTNAME)) throw new RuntimeException('Invalid TLS hostname.');
			if (isset($o['hostKey']) && !preg_match('~^(SHA256:)?[A-Za-z0-9+/]{43}=?$~D', $o['hostKey'])) throw new RuntimeException('Enter the verified SFTP SHA256 fingerprint.');
			foreach (['publicRoot','privateRoot'] as $field) $o[$field] = trim($o[$field], '/');
			$id = (new Connection($o, $this->storage))->summary()['id'];
			$old = $this->list[$key] ?? [];
			if (($input['password'] ?? '') !== '') {
				$o['protectedPassword'] = Credentials::seal($input['password'], $id);
			} elseif (isset($old['protectedPassword']) && ($input['forget'] ?? false) !== true) {
				if ($id !== (new Connection($old, $this->storage))->summary()['id']) throw new RuntimeException('The destination changed. Re-enter the password or forget it.');
				$o['protectedPassword'] = $old['protectedPassword'];
			}
			if (!isset($o['protectedPassword'])) $o['allowPublish'] = false;
			$this->data->profiles ??= new \stdClass();
			$this->data->profiles->$key = (object)$o;
		}
		$this->data->activeProfile = $key;
	}
}
