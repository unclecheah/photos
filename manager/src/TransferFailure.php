<?php
declare(strict_types=1);

namespace Manager;

use RuntimeException;

// Only a recoverable transfer error may join the media retry queue.
final class TransferFailure extends RuntimeException
{
	public bool $renameAttempted = false;
}
