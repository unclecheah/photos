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

	// Only a completed audit may invalidate matches. Never adopt externally changed bytes.
	public function reconcile(int $id, array $owned, array $jobs): void
	{
		foreach ($jobs as $job) {
			$path = $job['path'];
			$record = $owned[$path] ?? null;
			if (!$record) continue;
			if ($job['current'] === null) {
				$this->record($id, 'media', $path, 'absent', null);
			} elseif ($job['action'] === 'protected' && !$record['staged']) {
				// Keep the last trusted digest and force a live check on the next attempt.
				$this->stage('media', $path, $record['verified']);
			} elseif ($job['action'] === 'recover') {
				$this->record($id, 'media', $path, 'recover', $job['current']);
			}
		}
	}

	public function stage(string $scope, string $path, string $digest): void
	{
		$this->db->prepare('INSERT INTO publications (target,scope,path,staged) VALUES (?,?,?,?)
			ON CONFLICT(target,scope,path) DO UPDATE SET staged=excluded.staged')
			->execute([$this->target, $scope, $path, $digest]);
	}

	public function otherCollections(): array
	{
		$prefix = explode(':collection:', $this->target, 2)[0] . ':collection:';
		$query = $this->db->prepare("SELECT path FROM publications WHERE scope='media' AND target LIKE ? AND target<>?");
		$query->execute([$prefix . '%', $this->target]);
		return array_fill_keys($query->fetchAll(PDO::FETCH_COLUMN), true);
	}

	// Commit the complete reviewed set together. No remote operations occur here.
	public function register(int $id, array $matches, array $recheck): void
	{
		$this->db->beginTransaction();
		try {
			$save = $this->db->prepare("INSERT INTO publications (target,scope,path,verified) VALUES (?,'media',?,?)
				ON CONFLICT(target,scope,path) DO UPDATE SET verified=excluded.verified, staged=NULL");
			$log = $this->db->prepare("INSERT INTO transfer_log VALUES (?,?,'media',?,'reconcile',?,?)");
			foreach ($matches as $path => $hash) {
				Destinations::check('media', $path);
				$save->execute([$this->target, $path, $hash]);
				$log->execute([$id, $this->target, $path, $hash, gmdate('c')]);
			}
			// An old match that is now missing or different cannot be trusted by offline planning.
			foreach ($recheck as $path => $verified) $this->stage('media', $path, $verified);
			$this->db->commit();
		} catch (\Throwable $error) {
			$this->db->rollBack();
			throw $error;
		}
	}

	public function record(int $id, string $scope, string $path, string $action, ?string $hash, ?string $from = null): void
	{
		$this->db->beginTransaction();
		try {
			if ($from !== null) {
				$this->db->prepare('DELETE FROM publications WHERE target=? AND scope=? AND path=?')
					->execute([$this->target, $scope, $from]);
			}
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
