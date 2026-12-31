<?php
declare(strict_types=1);

namespace Manager;

final class Comparison
{
	private array $rows = [];
	private array $counts = [
		'photo' => 0, 'video' => 0, 'added' => 0, 'edited' => 0, 'moved' => 0,
		'deleted' => 0, 'unchanged' => 0, 'media' => 0, 'thumbnail' => 0, 'conflicts' => 0, 'settings' => 0,
	];

	public function __construct(private array $current, private array $processing) {}

	public function compare(?array $baseline): array
	{
		$previous = $baseline['files'] ?? [];
		$old = $baseline['processing'] ?? $this->processing;
		$removed = array_diff_key($previous, $this->current);
		$new = array_diff_key($this->current, $previous);
		$from = $to = $targets = [];
		foreach ($removed as $name => $item) $from[$item['digest']][] = $name;
		foreach ($new as $name => $item) $to[$item['digest']][] = $name;
		foreach ($this->current as $name => $file) {
			$targets[mb_strtolower($file['media'], 'UTF-8')][] = $name;
		}
		foreach ($this->current as $name => $file) {
			$digest = $file['digest'];
			$before = null;
			if (isset($previous[$name])) {
				$status = $previous[$name]['digest'] === $digest ? 'unchanged' : 'edited';
			} elseif (count($from[$digest] ?? []) === 1 && count($to[$digest]) === 1) {
				$before = $from[$digest][0];
				unset($removed[$before]);
				$status = 'moved';
			} else {
				$status = 'added';
			}
			$type = $file['type'];
			$conflicts = array_values(array_diff($targets[mb_strtolower($file['media'], 'UTF-8')], [$name]));
			$affected = [];
			if ($old[$type] !== $this->processing[$type]) {
				if ($type === 'photo' || $old['video']['height'] !== $this->processing['video']['height']) $affected[] = 'media';
			}
			if ($old['thumbnail'] !== $this->processing['thumbnail']
				|| ($type === 'video' && $old['video']['posterPercent'] !== $this->processing['video']['posterPercent'])) {
				$affected[] = 'thumbnail';
			}
			$this->counts[$type]++;
			if ($conflicts) $this->counts['conflicts']++;
			if ($affected) $this->counts['settings']++;
			foreach ($file['missing'] as $missing) $this->counts[$missing]++;
			$this->add($name, $file, $status, $before, $conflicts, $affected);
		}
		foreach ($removed as $name => $file) {
			$file['missing'] = [];
			$this->add($name, $file, 'deleted');
		}
		usort($this->rows, static fn($a, $b) => strnatcasecmp($a['name'], $b['name']));
		return ['initial' => $baseline === null, 'counts' => $this->counts, 'items' => $this->rows];
	}

	private function add(string $name, array $file, string $status, ?string $before = null, array $conflicts = [], array $affected = []): void
	{
		$this->counts[$status]++;
		unset($file['digest']);
		$this->rows[] = compact('name', 'status', 'before', 'conflicts', 'affected') + $file;
	}
}
