<?php
declare(strict_types=1);

namespace Manager;

use RuntimeException;

final class Videos
{
	private const FLAGS = ['-nostdin', '-hide_banner', '-v', 'error', '-xerror', '-protocol_whitelist', 'file', '-format_whitelist', 'mov,matroska,avi'];

	public function __construct(private Tools $tools, private Images $images) {}

	public function create(string $source, VideoInfo $info, string $target, int $limit): array
	{
		[$width, $height] = $info->fit($limit);
		$video = $info->video;
		$display = [$video['width'], $video['height']];
		if ($info->rotation % 180) $display = array_reverse($display);
		$copy = $video['codec_name'] === 'h264' && $video['pix_fmt'] === 'yuv420p'
			&& $info->aspect === 1.0 && $display === [$width, $height];
		$audio = $info->audio;
		$args = [...self::FLAGS, '-i', $source, '-map', '0:' . $video['index']];
		if ($audio) array_push($args, '-map', '0:' . $audio['index']);
		array_push($args, '-map_metadata', '-1', '-map_metadata:s', '-1', '-map_chapters', '-1', '-sn', '-dn');
		if ($copy) array_push($args, '-c:v', 'copy');
		else array_push($args, '-c:v', 'libx264', '-crf', '20', '-pix_fmt', 'yuv420p', '-vf', "scale=$width:$height:flags=lanczos,setsar=1");
		// Remove camera user data carried inside H.264 SEI as well as container and stream tags.
		array_push($args, '-bsf:v', 'filter_units=remove_types=6', '-metadata:s:v:0', 'handler_name=VideoHandler');
		$method = $copy ? 'Remuxed H.264' : 'Encoded H.264';
		if ($audio) {
			$keep = $audio['codec_name'] === 'aac';
			array_push($args, '-c:a', $keep ? 'copy' : 'aac', '-metadata:s:a:0', 'handler_name=SoundHandler');
			$method .= $keep ? ' · copied AAC' : ' · encoded AAC';
		}
		array_push($args, '-movflags', '+faststart', '-f', 'mp4', '-y', $target);
		$this->tools->run('ffmpeg', $args);
		$result = VideoInfo::read($this->tools, $target);
		$result->check([$width, $height], $info);
		if ($result->rotation !== ($copy ? $info->rotation : 0)) throw new RuntimeException('MP4 rotation was lost.');
		$this->tools->run('ffmpeg', [...self::FLAGS, '-i', $target, '-f', 'null', '-']);
		return compact('width', 'height', 'method');
	}

	public function poster(string $source, VideoInfo $info, string $target, array $profile): array
	{
		$at = max(0, $info->duration * $profile['posterPercent'] / 100);
		$frame = $target . '.png';
		try {
			foreach (array_unique([$at, 0]) as $position) {
				try {
					$this->tools->run('ffmpeg', [...self::FLAGS, '-ss', (string)$position, '-i', $source,
						'-map', '0:' . $info->video['index'], '-frames:v', '1', '-vf', 'scale=round(iw*sar):ih,setsar=1',
						'-f', 'image2pipe', '-c:v', 'png', 'pipe:1'], null, $frame);
					clearstatcache(true, $frame);
					if (@filesize($frame) > 0) return $this->images->create($frame, 'png', $target, true, $profile);
				} catch (RuntimeException $error) {
					if (!$position) throw $error;
				}
			}
			throw new RuntimeException('Could not extract a video frame.');
		} finally {
			if (is_file($frame)) @unlink($frame);
		}
	}
}
