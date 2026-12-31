<?php
declare(strict_types=1);

namespace Manager;

use PDO;

// Separate ownership for each destination, collection and website section.
final class Publication
{
	public function __construct(private PDO $db, private string $target)
	{
		$db->exec('CREATE TABLE IF NOT EXISTS publications (
			target TEXT, scope TEXT, path TEXT, verified TEXT, staged TEXT, PRIMARY KEY(target,scope,path)
		)');
		$db->exec('CREATE TABLE IF NOT EXISTS transfer_log (
			job INTEGER, target TEXT, scope TEXT, path TEXT, action TEXT, digest TEXT, completed TEXT
		)');
	}

	public function files(array $scopes): array
	{
		$query = $this->db->prepare('SELECT scope,path,verified,staged FROM publications WHERE target=?');
		$query->execute([$this->target]);
		$files = [];
		foreach ($query as $row) {
			if (!in_array($row['scope'], $scopes, true)) continue;
			Destinations::check($row['scope'], $row['path']);
			$files[$row['path']] = $row;
		}
		return $files;
	}

	public function stage(string $scope, string $path, string $digest): void
	{
		$this->db->prepare('INSERT INTO publications (target,scope,path,staged) VALUES (?,?,?,?)
			ON CONFLICT(target,scope,path) DO UPDATE SET staged=excluded.staged')
			->execute([$this->target, $scope, $path, $digest]);
	}

	public function record(int $id, string $scope, string $path, string $action, ?string $hash): void
	{
		$this->db->beginTransaction();
		try {
			if ($action === 'remove' || $action === 'absent') {
				$this->db->prepare('DELETE FROM publications WHERE target=? AND scope=? AND path=?')
					->execute([$this->target, $scope, $path]);
			} else {
				$this->db->prepare('UPDATE publications SET verified=?, staged=NULL WHERE target=? AND scope=? AND path=?')
					->execute([$hash, $this->target, $scope, $path]);
			}
			$this->db->prepare('INSERT INTO transfer_log VALUES (?,?,?,?,?,?,?)')
				->execute([$id, $this->target, $scope, $path, $action, $hash, gmdate('c')]);
			$this->db->commit();
		} catch (\Throwable $e) {
			$this->db->rollBack();
			throw $e;
		}
	}
}
