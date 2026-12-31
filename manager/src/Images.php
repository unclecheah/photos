<?php
declare(strict_types=1);

namespace Manager;

use RuntimeException;

final class Images
{
	private bool $checkedHeic = false;

	public function __construct(private Tools $tools) {}

	public function create(string $source, string $extension, string $target, bool $thumb, array $profile): array
	{
		$format = match (strtolower($extension)) {
			'jpg', 'jpeg' => 'jpeg', 'webp' => 'webp', 'png' => 'png', 'heic' => 'heic',
			default => throw new RuntimeException('Unsupported input image.'),
		};
		if ($format === 'heic' && !$this->checkedHeic) {
			$list = $this->tools->run('magick', ['-list', 'format']);
			if (!preg_match('/^\s*HEIC\*?\s+(?:HEIC\s+)?r/m', $list)) throw new RuntimeException('ImageMagick needs HEIC read support.');
			$this->checkedHeic = true;
		}
		$edge = $profile['longEdge'];
		$args = [$format . ':-[0]', '-auto-orient'];
		if ($icc = $this->tools->profile()) array_push($args, '-profile', $icc);
		array_push($args, '-colorspace', 'sRGB', '-background', 'white', '-alpha', 'remove', '-alpha', 'off',
			'-resize', "{$edge}x{$edge}>", '-strip', '-quality', (string)$profile['quality'], $thumb ? 'webp:-' : 'jpeg:-');
		$this->tools->run('magick', $args, $source, $target);
		return $this->verify($target, $thumb, $edge);
	}

	private function verify(string $path, bool $thumb, int $limit): array
	{
		$size = @getimagesize($path);
		if (!$size || $size[2] !== ($thumb ? IMAGETYPE_WEBP : IMAGETYPE_JPEG) || max($size[0], $size[1]) > $limit) {
			throw new RuntimeException('Invalid image format or dimensions.');
		}
		// Decode the complete file and reject retained EXIF, XMP, ICC, IPTC and comments.
		$output = $this->tools->run('magick', ['-quiet', $thumb ? 'webp:-' : 'jpeg:-', '-format', '%[profiles]%c', 'info:'], $path);
		if (trim($output) !== '') throw new RuntimeException('Generated image retained metadata.');
		return ['width' => $size[0], 'height' => $size[1], 'method' => $thumb ? 'WebP' : 'JPEG'];
	}
}
