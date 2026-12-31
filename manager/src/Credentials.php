<?php
declare(strict_types=1);

namespace Manager;

use RuntimeException;

// Windows DPAPI. Pipe data directly to the child, never through arguments or temporary files.
final class Credentials
{
	public static function seal(string $password, string $identity): string
	{
		if ($password === '' || strlen($password) > 1024 || strpbrk($password, "\0\r\n") !== false) {
			throw new RuntimeException('Enter a valid password.');
		}
		return self::transform('Protect', base64_encode($password), $identity);
	}

	public static function open(string $protected, string $identity): string
	{
		return base64_decode(self::transform('Unprotect', $protected, $identity), true);
	}

	private static function transform(string $method, string $input, string $identity): string
	{
		if (PHP_OS_FAMILY !== 'Windows') throw new RuntimeException('Saved passwords require Windows. Use a private environment profile on other platforms.');
		$exe = getenv('SystemRoot') . '\System32\WindowsPowerShell\v1.0\powershell.exe';
		$script = <<<'PS'
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Security
$entropy = [Convert]::FromBase64String([Console]::ReadLine())
$data = [Convert]::FromBase64String([Console]::ReadLine())
$result = [Security.Cryptography.ProtectedData]::METHOD($data, $entropy, [Security.Cryptography.DataProtectionScope]::CurrentUser)
[Console]::Write([Convert]::ToBase64String($result))
PS;
		$process = @proc_open([$exe, '-NoLogo', '-NonInteractive', '-NoProfile', '-Command', str_replace('METHOD', $method, $script)],
			[['pipe', 'r'], ['pipe', 'w'], ['file', 'NUL', 'a']], $pipes, null, null, ['bypass_shell' => true, 'create_process_group' => true]);
		if (!$process) throw new RuntimeException('Cannot start Windows password protection.');
		fwrite($pipes[0], base64_encode($identity) . "\n" . $input . "\n");
		fclose($pipes[0]);
		$output = stream_get_contents($pipes[1]);
		fclose($pipes[1]);
		if (proc_close($process) !== 0 || !$output || base64_decode($output, true) === false) {
			throw new RuntimeException('Windows could not access the credential. Check the Windows account and save the password again.');
		}
		return $output;
	}
}
