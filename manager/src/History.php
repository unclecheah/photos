<?php
declare(strict_types=1);

namespace Manager;

use PDO;
use RuntimeException;
use Throwable;

final class History
{
	private PDO $db;

	public function __construct(private string $storage)
	{
		$this->db = new PDO('sqlite:' . $storage . '/manager.sqlite', null, null, [
			PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
			PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
		]);
		$this->db->exec('PRAGMA busy_timeout=3000');
		$this->db->exec('CREATE TABLE IF NOT EXISTS jobs (
			id INTEGER PRIMARY KEY, state TEXT NOT NULL, started TEXT NOT NULL, finished TEXT,
			config TEXT NOT NULL, checked INTEGER DEFAULT 0, current TEXT, error TEXT, counts TEXT, report TEXT
		)');
		$this->db->exec('CREATE TABLE IF NOT EXISTS snapshots (
			collection TEXT PRIMARY KEY, job INTEGER NOT NULL, inventory TEXT NOT NULL
		)');
		$fields = $this->db->query('PRAGMA table_info(jobs)')->fetchAll(PDO::FETCH_COLUMN, 1);
		if (!in_array('operation', $fields, true)) {
			$this->db->exec("ALTER TABLE jobs ADD COLUMN operation TEXT NOT NULL DEFAULT 'scan'");
		}
	}

	public function outputs(string $collection): OutputLedger
	{
		return new OutputLedger($this->db, $collection);
	}

	public function publication(string $target): Publication
	{
		return new Publication($this->db, $target);
	}

	private function query(string $sql, array $values = []): \PDOStatement
	{
		$stmt = $this->db->prepare($sql);
		$stmt->execute($values);
		return $stmt;
	}

	public function exclusive(callable $action, bool $background = false): mixed
	{
		$handle = fopen($this->storage . '/manager.lock', 'c');
		if (!$handle) throw new RuntimeException('Cannot open the manager lock.');
		if (!flock($handle, LOCK_EX | LOCK_NB)) {
			fclose($handle);
			if ($background) return null;
			throw new RuntimeException('A manager operation is in progress.');
		}
		try {
			// Holding the worker lock means any previous running process has exited.
			$this->query("UPDATE jobs SET state='failed', finished=?, error='Job interrupted. Run it again.' WHERE state='running'", [gmdate('c')]);
			return $action();
		} finally {
			fclose($handle);
		}
	}

	public function pending(): ?array
	{
		$row = $this->query("SELECT id, operation, config FROM jobs WHERE state='queued' LIMIT 1")->fetch();
		return $row ?: null;
	}

	public function busy(): bool
	{
		return (bool)$this->query("SELECT 1 FROM jobs WHERE state IN ('queued','running') LIMIT 1")->fetchColumn();
	}

	public function active(): ?array
	{
		$row = $this->query("SELECT id,operation,state,checked,current FROM jobs
			WHERE state IN ('queued','running') ORDER BY id DESC LIMIT 1")->fetch();
		return $row ?: null;
	}

	public function enqueue(array $config, string $operation = 'scan'): int
	{
		$this->query("INSERT INTO jobs (state, started, config, operation) VALUES ('queued', ?, ?, ?)", [gmdate('c'), json_encode($config, JSON_THROW_ON_ERROR), $operation]);
		return (int)$this->db->lastInsertId();
	}

	public function progress(int $id, int $checked, string $current): void
	{
		$this->query("UPDATE jobs SET state='running', checked=?, current=? WHERE id=?", [$checked, $current, $id]);
	}

	public function baseline(string $collection): ?array
	{
		$data = $this->query('SELECT inventory FROM snapshots WHERE collection=?', [$collection])->fetchColumn();
		return $data === false ? null : json_decode($data, true, 512, JSON_THROW_ON_ERROR);
	}

	public function saveBaseline(int $id, array $snapshot): void
	{
		$this->query('INSERT OR REPLACE INTO snapshots VALUES (?, ?, ?)', [
			$snapshot['collection'], $id, json_encode($snapshot, JSON_THROW_ON_ERROR),
		]);
	}

	public function finish(int $id, string $state, ?string $message, ?array $report = null, ?array $snapshot = null): void
	{
		$this->db->beginTransaction();
		try {
			if ($snapshot) $this->saveBaseline($id, $snapshot);
			$checked = $report ? ($report['counts']['affected'] ?? count($report['transfers'] ?? [])) : null;
			if (isset($report['counts']['photo']) && !isset($report['transfers'])) {
				$checked = $report['counts']['photo'] + $report['counts']['video'];
			}
			$this->query('UPDATE jobs SET state=?, finished=?, current=NULL, error=?, counts=?, report=?, checked=COALESCE(?,checked) WHERE id=?', [
				$state, gmdate('c'), $message, json_encode($report['counts'] ?? null, JSON_THROW_ON_ERROR),
				json_encode($report, JSON_THROW_ON_ERROR), $checked, $id,
			]);
			$this->db->commit();
		} catch (Throwable $error) {
			$this->db->rollBack();
			throw $error;
		}
	}

	public function previousReports(int $before): array
	{
		return $this->query("SELECT id FROM jobs WHERE id < ? AND state NOT IN ('queued','running') ORDER BY id", [$before])->fetchAll(PDO::FETCH_COLUMN);
	}

	public function clearReports(int $before): void
	{
		$this->query("DELETE FROM jobs WHERE id < ? AND state NOT IN ('queued','running')", [$before]);
	}

	public function resetBaseline(string $collection): void
	{
		$this->query('DELETE FROM snapshots WHERE collection=?', [$collection]);
	}

	public function confirmedPlan(int $id, string $operation, array $config): string
	{
		$row = $this->query("SELECT * FROM jobs WHERE id=? AND state='complete' AND operation=?", [$id, 'plan-' . $operation])->fetch();
		if (!$row || json_decode($row['config'], true, 512, JSON_THROW_ON_ERROR) !== $config
			|| strtotime($row['finished']) < time() - 1800) throw new RuntimeException('Run a new preview for this action and destination.');
		return $this->report($id)['signature'];
	}

	public function recent(): array
	{
		$rows = $this->query('SELECT id, operation, state, started, finished, checked, current, error, counts, config FROM jobs ORDER BY id DESC LIMIT 100')->fetchAll();
		foreach ($rows as &$row) {
			$row['counts'] = json_decode($row['counts'] ?? 'null', true);
			$row['config'] = json_decode($row['config'], true);
			$row['sections'] = $row['config']['sections'] ?? [];
			unset($row['config']['sections'], $row['config']['previewId']);
		}
		return $rows;
	}

	public function report(int $id): array
	{
		$result = $this->query('SELECT report FROM jobs WHERE id=?', [$id])->fetchColumn();
		if (!$result || $result === 'null') throw new RuntimeException('This run has no completed report.');
		return json_decode($result, true, 512, JSON_THROW_ON_ERROR);
	}
}
