<?php
declare(strict_types=1);

namespace Manager;

use RuntimeException;

final class Settings
{
	private const DEFAULTS = [
		'photo' => ['longEdge' => 2560, 'quality' => 85],
		'thumbnail' => ['longEdge' => 480, 'quality' => 80],
		'video' => ['height' => 1080, 'posterPercent' => 10],
	];
	private const ROOTS = ['originals', 'photos', 'thumbnails'];

	public function __construct(private string $file, private string $sample, private ?Connection $session = null) {}

	private function read(): object
	{
		if (!file_exists($this->file)) return (object)[];
		$data = json_decode((string)@file_get_contents($this->file), false, 512, JSON_THROW_ON_ERROR);
		if (!is_object($data)) throw new RuntimeException('Expected a JSON object in manager.local.json.');
		return $data;
	}

	// Only these fields are ever sent to the browser or stored with a job.
	private function select(object $data, bool $demo): array
	{
		$paths = [];
		foreach (self::ROOTS as $key) {
			$value = $demo ? $this->sample . '/' . $key : ($data->paths->$key ?? '');
			if (!is_string($value)) throw new RuntimeException("Check paths.$key in manager.local.json.");
			$paths[$key] = str_replace('\\', '/', $value);
		}
		$processing = self::DEFAULTS;
		foreach ($processing as $type => $options) {
			if (isset($data->processing->$type) && !is_object($data->processing->$type)) {
				throw new RuntimeException("Check processing.$type in manager.local.json.");
			}
			foreach ($options as $option => $default) {
				$value = $data->processing->$type->$option ?? $default;
				$max = in_array($option, ['quality', 'posterPercent'], true) ? 100 : 65535;
				$min = $option === 'posterPercent' ? 0 : 1;
				if (!is_int($value) || $value < $min || $value > $max) {
					throw new RuntimeException("Set $type.$option to an integer from $min to $max.");
				}
				$processing[$type][$option] = $value;
			}
		}
		return ['sample' => $demo, 'paths' => $paths, 'processing' => $processing];
	}

	public function load(): array
	{
		clearstatcache();
		$data = $this->read();
		if (isset($data->processing) && !is_object($data->processing)) {
			throw new RuntimeException('Check the processing group in manager.local.json.');
		}
		return $this->select($data, !file_exists($this->file) || ($data->useSample ?? false) === true) + ['target' => $this->connection()->summary()];
	}

	public function connection(): Connection
	{
		return $this->session ?? $this->profiles()->connection();
	}

	public function profiles(): Profiles
	{
		return new Profiles($this->read(), dirname($this->sample));
	}

	public function updateProfile(array $input): void
	{
		$data = $this->read();
		if (!file_exists($this->file)) $data->useSample = true;
		(new Profiles($data, dirname($this->sample)))->change($input);
		$this->write($data);
	}

	public function switchCollection(bool $sample): void
	{
		$data = $this->read();
		Roots::verify($this->select($data, $sample));
		$data->useSample = $sample;
		$this->write($data);
	}

	// Executables are configured locally, never accepted from a browser.
	public function tools(): Tools
	{
		$data = $this->read();
		return new Tools((array)($data->tools ?? []));
	}

	public function save(object $input): void
	{
		$data = $this->read();
		$config = $this->select($input, false);
		Roots::verify($config);
		$data->paths = (object)array_replace((array)($data->paths ?? []), $config['paths']);
		$data->processing ??= new \stdClass();
		foreach ($config['processing'] as $type => $values) {
			$data->processing->$type = (object)array_replace((array)($data->processing->$type ?? []), $values);
		}
		$data->useSample = false;
		$this->write($data);
	}

	private function write(object $data): void
	{
		$json = json_encode($data, JSON_THROW_ON_ERROR | JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
		$temp = $this->file . '.tmp';
		if (@file_put_contents($temp, $json . "\n", LOCK_EX) !== strlen($json) + 1 || !@rename($temp, $this->file)) {
			throw new RuntimeException('Could not save manager.local.json. Check the private config directory.');
		}
	}
}
