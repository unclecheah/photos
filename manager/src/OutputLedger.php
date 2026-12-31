<?php
declare(strict_types=1);

namespace Manager;

use PDO;
use Throwable;

final class OutputLedger
{
	public function __construct(private PDO $db, private string $collection)
	{
		$db->exec('CREATE TABLE IF NOT EXISTS outputs (
			collection TEXT, target TEXT, verified TEXT, staged TEXT, PRIMARY KEY(collection, target)
		)');
		$db->exec('CREATE TABLE IF NOT EXISTS local_removals (
			collection TEXT, job INTEGER, target TEXT, previous TEXT, removed TEXT
		)');
	}

	public function records(): array
	{
		$select = $this->db->prepare('SELECT target, verified, staged FROM outputs WHERE collection=?');
		$select->execute([$this->collection]);
		$rows = [];
		foreach ($select as $row) {
			foreach (['verified', 'staged'] as $key) {
				$rows[$row['target']][$key] = json_decode($row[$key] ?? 'null', true, 512, JSON_THROW_ON_ERROR);
			}
		}
		return $rows;
	}

	// Persist the intended content before renaming. A retry recognises a committed file after a crash.
	public function stage(string $key, array $record): void
	{
		$this->db->prepare('INSERT INTO outputs (collection,target,staged) VALUES (?,?,?)
			ON CONFLICT(collection,target) DO UPDATE SET staged=excluded.staged')
			->execute([$this->collection, $key, json_encode($record, JSON_THROW_ON_ERROR)]);
	}

	public function accept(string $key): void
	{
		$this->db->prepare('UPDATE outputs SET verified=staged, staged=NULL WHERE collection=? AND target=?')
			->execute([$this->collection, $key]);
	}

	public function forget(int $job, string $key, bool $removed): void
	{
		$this->db->beginTransaction();
		try {
			if ($removed) {
				$this->db->prepare('INSERT INTO local_removals SELECT collection, ?, target, verified, ?
					FROM outputs WHERE collection=? AND target=?')->execute([$job, gmdate('c'), $this->collection, $key]);
			}
			$this->db->prepare('DELETE FROM outputs WHERE collection=? AND target=?')->execute([$this->collection, $key]);
			$this->db->commit();
		} catch (Throwable $error) {
			$this->db->rollBack();
			throw $error;
		}
	}
}
