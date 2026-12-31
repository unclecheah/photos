<?php
declare(strict_types=1);

namespace Manager;

use RuntimeException;

final class VideoInfo
{
	public readonly array $video;
	public readonly ?array $audio;
	public readonly float $duration;
	public readonly int $rotation;
	public readonly float $aspect;

	private function __construct(private array $data)
	{
		$video = $audio = null;
		foreach ($data['streams'] as $stream) {
			if ($stream['codec_type'] === 'video' && empty($stream['disposition']['attached_pic'])) $video ??= $stream;
			if ($stream['codec_type'] === 'audio') $audio ??= $stream;
		}
		if (empty($video['width']) || empty($video['height'])) throw new RuntimeException('No playable video stream found.');
		$this->video = $video;
		$this->audio = $audio;
		$this->duration = (float)($data['format']['duration'] ?? 0);
		$rotation = (int)($video['tags']['rotate'] ?? 0);
		foreach ($video['side_data_list'] ?? [] as $side) $rotation = (int)($side['rotation'] ?? $rotation);
		$this->rotation = ($rotation % 360 + 360) % 360;
		if ($this->rotation % 90) throw new RuntimeException('Unsupported video rotation.');
		$ratio = explode(':', $video['sample_aspect_ratio'] ?? '1:1');
		$this->aspect = (int)$ratio[0] > 0 && (int)($ratio[1] ?? 0) > 0 ? (float)$ratio[0] / (float)$ratio[1] : 1.0;
	}

	public static function read(Tools $tools, string $source): self
	{
		$output = $tools->run('ffprobe', ['-v', 'error', '-protocol_whitelist', 'file', '-format_whitelist', 'mov,matroska,avi',
			'-show_format', '-show_streams', '-of', 'json', $source]);
		return new self(json_decode($output, true, 512, JSON_THROW_ON_ERROR));
	}

	// Fit either orientation into a 16:9 landscape or 9:16 portrait box.
	public function fit(int $height): array
	{
		$w = $this->video['width'] * $this->aspect;
		$h = $this->video['height'];
		if ($this->rotation % 180) [$w, $h] = [$h, $w];
		$scale = min(1, $height / min($w, $h), $height * 16 / 9 / max($w, $h));
		$width = (int)floor($w * $scale / 2) * 2;
		$height = (int)floor($h * $scale / 2) * 2;
		if (!$width || !$height) throw new RuntimeException('Video dimensions are too small for H.264.');
		return [$width, $height];
	}

	public function check(array $size, self $original): void
	{
		$video = $this->video;
		$display = [$video['width'], $video['height']];
		if ($this->rotation % 180) $display = array_reverse($display);
		if ($size !== $display || $this->aspect !== 1.0 || $video['codec_name'] !== 'h264'
			|| $video['pix_fmt'] !== 'yuv420p' || ($original->audio ? ($this->audio['codec_name'] ?? '') !== 'aac' : $this->audio !== null)
			|| count($this->data['streams']) !== ($this->audio ? 2 : 1) || $this->duration <= 0
			|| ($original->duration > 0 && $this->duration + 1 < $original->duration)) {
			throw new RuntimeException('The MP4 failed its stream, duration or dimension check.');
		}
		foreach ([$this->data['format'], ...$this->data['streams']] as $part) {
			foreach ($part['tags'] ?? [] as $key => $value) {
				$allowed = match (strtolower($key)) {
					'major_brand', 'minor_version', 'compatible_brands' => true,
					'language' => $value === 'und',
					'encoder' => (bool)preg_match('/^Lav[fc][0-9.]+( libx264| aac)?$/D', $value),
					'handler_name' => in_array($value, ['VideoHandler', 'SoundHandler'], true),
					'vendor_id' => $value === '[0][0][0][0]',
					default => false,
				};
				if (!$allowed) throw new RuntimeException("Unexpected MP4 metadata field $key.");
			}
		}
	}
}
