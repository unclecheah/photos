"""Optional real protocol checks. Requires asyncssh, pyftpdlib and pyOpenSSL."""
import asyncio
from collections import Counter
import datetime
import json
import logging
import os
from pathlib import Path
import secrets
import tempfile
import threading
import sys
from checksum_server import checksum_server

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'storage' / 'transfer-tests'))
import asyncssh
from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from pyftpdlib.authorizers import DummyAuthorizer
from pyftpdlib.handlers import TLS_FTPHandler
from pyftpdlib.servers import FTPServer

password = secrets.token_urlsafe()

class TestServer(asyncssh.SSHServer):
	def password_auth_supported(self):
		return True

	def validate_password(self, username, value):
		return username == 'tester' and value == password

def start_ftp(home):
	key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
	name = x509.Name([x509.NameAttribute(x509.NameOID.COMMON_NAME, 'localhost')])
	now = datetime.datetime.now(datetime.timezone.utc)
	certificate = (x509.CertificateBuilder().issuer_name(name).subject_name(name)
		.public_key(key.public_key()).serial_number(x509.random_serial_number())
		.not_valid_before(now - datetime.timedelta(minutes=1)).not_valid_after(now + datetime.timedelta(hours=1))
		.add_extension(x509.SubjectAlternativeName([x509.DNSName('localhost')]), False)
		.sign(key, hashes.SHA256()))
	cert = home.parent / 'cert.pem'
	private = home.parent / 'private.pem'
	cert.write_bytes(certificate.public_bytes(serialization.Encoding.PEM))
	private.write_bytes(key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()))
	class Handler(TLS_FTPHandler):
		commands = Counter()
		batch = Counter()
		fail_next_upload = False
		storing = False
		authorizer = DummyAuthorizer()
		certfile = str(cert)
		keyfile = str(private)
		tls_control_required = True
		tls_data_required = True

		def pre_process_command(self, line, cmd, arg):
			self.storing = cmd == 'STOR'
			# A rejected rename during the subsequent replacement can require a new login.
			if cmd == 'STOR' and self.commands['STOR'] == 40:
				self.batch.update(self.commands)
			self.commands[cmd] += 1
			return super().pre_process_command(line, cmd, arg)

		def respond(self, resp, *args, **kwargs):
			if self.storing and self.fail_next_upload and resp.startswith('226 '):
				type(self).fail_next_upload = False
				resp = '426 Transfer aborted for retry test.'
			return super().respond(resp, *args, **kwargs)
	Handler.authorizer.add_user('tester', password, str(home), perm='elradfmwMT')
	server = FTPServer(('127.0.0.1', 0), Handler)
	thread = threading.Thread(target=server.serve_forever, kwargs={'timeout': .1, 'handle_exit': False}, daemon=True)
	thread.start()
	return server, thread, dict(protocol='ftps', port=server.socket.getsockname()[1], caFile=str(cert), tlsName='localhost')

async def php(profile, root, script):
	config = dict(host='127.0.0.1', user='tester', passwordEnv='TEST_PASSWORD', home='/', **profile)
	proc = await asyncio.create_subprocess_exec('php', '-r', script, str(root / 'source'), cwd=Path(__file__).resolve().parents[2],
		env={**os.environ, 'TEST_PASSWORD': password, 'TEST_CONNECTION': json.dumps(config)})
	try:
		await asyncio.wait_for(proc.wait(), 70)
	except asyncio.TimeoutError:
		proc.kill()
		await proc.wait()
		raise
	if proc.returncode:
		raise RuntimeError(profile['protocol'] + ' failed')

async def exercise(profile, root):
	script = r'''
	require "manager/src/bootstrap.php";
	$config = json_decode(getenv("TEST_CONNECTION"), true);
	$config['publicRoot'] = 'test.unclecheah.com/photos-review';
	$config['privateRoot'] = 'photos-test';
	$connection = new Manager\Connection($config, $argv[1]);
	if (PHP_OS_FAMILY === 'Windows') {
		$config['protectedPassword'] = Manager\Credentials::seal(getenv('TEST_PASSWORD'), $connection->summary()['id']);
		unset($config['passwordEnv']);
		$connection = new Manager\Connection($config, $argv[1]);
	}
	$client = new Manager\ChecksumClient($config['testUrl'] . '/api/checksums.php', $config['testKey'], $config['caFile']);
	$remote = (new Manager\Connection($config, dirname($argv[1]), '', $client))->open();
	$remote->check();
	if ($config['protocol'] === 'ftps') {
		foreach (['photos', 'thumbnails'] as $part) {
			for ($i = 1; $i <= 20; $i++) {
				$ext = $part === 'photos' ? '.jpg' : '.jpg.webp';
				$key = "photos.unclecheah.com/data/$part/旅行/File #$i$ext";
				$name = $connection->map($key);
				$bytes = str_repeat(chr($i), ($part === 'photos' ? 300000 : 4000) + $i);
				file_put_contents($argv[1], $bytes);
				$published[$key] = hash('sha256', $bytes);
				$remote->put($argv[1], $name, $published[$key], null, 'media');
			}
		}
		file_put_contents(dirname($argv[1]) . '/published.json', json_encode($published));
	}
	$path = $connection->map("photos.unclecheah.com/data/photos/旅行/Tester #1.jpg");
	foreach (["one", "two"] as $value) {
		$before = $remote->hash($path);
		file_put_contents($argv[1], $value);
		$hash = hash_file("sha256", $argv[1]);
		$remote->put($argv[1], $path, $hash, $before, 'media');
	}
	$remote->remove($path, $hash);
	'''
	await php(profile, root, script)
	print(profile['protocol'], 'verified upload, replacement, readback and removal')

async def check_hashes(profile, root, commands):
	async with checksum_server(root) as (https, sizes):
		secure = {**profile, **https}
		commands.clear()
		await exercise(secure, root)
		if commands['RETR'] or sizes[:41] != [0] + [1] * 40:
			raise RuntimeError(f'Expected one staged hash per upload without downloads: {commands}')
		sizes.clear()
		setup = r'''
		require "manager/src/bootstrap.php";
		$c = json_decode(getenv("TEST_CONNECTION"), true);
		$connection = new Manager\Connection($c, dirname($argv[1]));
		$published = json_decode(file_get_contents(dirname($argv[1]) . '/published.json'), true);
		$paths = array_map($connection->map(...), array_keys($published));
		$open = fn($route) => new Manager\CurlTarget($c,
			new Manager\ChecksumClient($c['testUrl'] . $route, $c['testKey'], $c['caFile']));
		'''
		await php(secure, root, setup + r'''
		$target = $open('/api/checksums.php');
		$digests = iterator_to_array($target->compare($paths, static function () {}));
		if ($digests !== array_values($published)) throw new Exception('Wrong batch results');
		try {
			$target->remove($paths[1], $digests[0]);
			throw new Exception('Accepted a mismatched checksum');
		} catch (RuntimeException $error) {
			if (!str_contains($error->getMessage(), 'Destination changed')) throw $error;
		}
		''')
		if commands['RETR'] or sizes != [0, 24, 16, 1]:
			raise RuntimeError(f'Unexpected server-side checksum batches: {sizes}')
		await php(secure, root, setup + r'''
		foreach (['/forged', '/unavailable'] as $route) {
			$target = $open($route);
			try {
				$target->hash($paths[1]);
				throw new Exception('Invalid response accepted');
			} catch (Manager\TransferFailure $error) {
				if (!str_contains($error->getMessage(), 'SHA-256')) throw $error;
			}
		}
		''')
		if commands['RETR']:
			raise RuntimeError('Media must never be downloaded')
		print('Signed HTTPS verified 40 new uploads, replacements, batches of 24 + 16 and removal without downloads. Forged and unavailable responses were rejected.')

async def cleanup(profile, root, commands):
	for name in ['originals', 'photos', 'thumbnails']:
		(root / 'sample' / name).mkdir(parents=True)
	setup = r'''
	require "manager/src/bootstrap.php";
	$root = dirname($argv[1]);
	$config = json_decode(getenv("TEST_CONNECTION"), true) + ['allowPublish' => true];
	$settings = new Manager\Settings("$root/settings.json", "$root/sample", new Manager\Connection($config, $root, '',
		new Manager\ChecksumClient($config['testUrl'] . '/api/checksums.php', $config['testKey'], $config['caFile'])));
	$history = new Manager\History($root);
	$app = new Manager\Manager($settings, $history);
	'''
	commands.clear()
	await php(profile, root, setup + r'''
	[, $collection] = Manager\Roots::verify($settings->load());
	$ledger = $history->publication($settings->connection()->summary()['id'] . ':collection:' . $collection);
	foreach (json_decode(file_get_contents("$root/published.json"), true) as $key => $digest) {
		$ledger->stage('media', $key, $digest);
		$ledger->record(0, 'media', $key, 'upload', $digest);
	}
	$id = $app->start('plan-clear-remote');
	if ($app->report($id)['counts']['affected'] !== 40) throw new Exception('Incorrect remote preview');
	''')
	if not commands['LIST'] or commands['RETR'] or commands['DELE']:
		raise RuntimeError(f'Expected listing-only preview: {commands}')
	await php(profile, root, setup + r'''
	$id = $app->start('clear-remote', false, null, [], true, $app->status()['jobs'][0]['id']);
	if ($app->report($id)['counts']['completed'] !== 40) throw new Exception('Incomplete cleanup');
	''')
	if commands['RETR'] or commands['DELE'] != 40 or list((root / 'home').rglob('File #*')):
		raise RuntimeError(f'Unexpected remote cleanup: {commands}')
	print('FTPS cleanup verified zero downloads and 40 signed hashes for 40 removals')

async def retry_upload(profile, root, handler):
	handler.commands.clear()
	handler.fail_next_upload = True
	setup = r'''
	require "manager/src/bootstrap.php";
	$root = dirname($argv[1]);
	$config = json_decode(getenv("TEST_CONNECTION"), true) + ['allowPublish' => true];
	$settings = new Manager\Settings("$root/settings.json", "$root/sample", new Manager\Connection($config, $root, '',
		new Manager\ChecksumClient($config['testUrl'] . '/api/checksums.php', $config['testKey'], $config['caFile'])));
	$app = new Manager\Manager($settings, new Manager\History($root));
	'''
	await php(profile, root, setup.replace('/api/checksums.php', '/unavailable') + r'''
	foreach (['a','b'] as $file) copy('viewer/src/sample/tiles/kyoto.webp', "$root/sample/originals/$file.webp");
	$app->start('sync', false, null, [], true);
	$job = $app->status()['jobs'][0];
	if ($job['state'] !== 'failed' || !str_contains($job['error'], 'SHA-256')) throw new Exception('Missing service did not stop Sync');
	''')
	if any(handler.commands[c] for c in ['STOR', 'RETR', 'DELE', 'RNTO']):
		raise RuntimeError('Missing service allowed media transfers')
	handler.commands.clear()
	await php(profile, root, setup + r'''
	$id = $app->start('upload', false, null, [], true);
	$job = $app->status()['jobs'][0];
	if ($job['state'] !== 'complete') throw new Exception($job['error']);
	$r = $app->report($id);
	$error = $r['transfers'][0]['errors'][0] ?? '';
	if ($r['counts']['uploaded'] !== 4 || $r['counts']['recovered'] !== 1 ||
		!str_contains($error, 'Server reply 426') || !str_contains($error, 'bytes')) throw new Exception("Retry failed. $error");
	echo $error . " · Recovered\n";
	''')
	if handler.commands['STOR'] != 5 or handler.commands['USER'] < 6:
		raise RuntimeError(f'Expected fresh connections for retry: {handler.commands}')
	print('FTPS recovered one failed upload and published both media pairs')
	handler.commands.clear()
	await php(profile, root, setup + r'''
	foreach (['upload','plan-upload','sync'] as $operation) {
		$id = $app->start($operation, false, null, [], true);
		if ($app->report($id)['counts']['matched'] !== 4) throw new Exception("Unexpected $operation plan");
	}
	''')
	if handler.commands:
		raise RuntimeError(f'Unchanged runs contacted FTP: {handler.commands}')
	print('No FTP commands for unchanged Upload, Preview or Sync')
	await php(profile, root, setup + r'''
	mkdir("$root/sample/originals/album");
	rename("$root/sample/originals/a.webp", "$root/sample/originals/album/new.webp");
	$id = $app->start('sync', false, null, [], true);
	$job = $app->status()['jobs'][0];
	if ($job['state'] !== 'complete') throw new Exception($job['error']);
	if ($app->report($id)['counts']['relocated'] !== 2) throw new Exception('Move did not complete');
	''')
	if handler.commands['RNTO'] != 2 or any(handler.commands[c] for c in ['RETR','STOR','DELE']):
		raise RuntimeError(f'Expected two in-place moves: {handler.commands}')
	print('Renamed the media pair across directories without transfers')
	handler.commands.clear()
	await php(profile, root, setup + r'''
	copy('viewer/src/sample/tiles/kyoto.webp', "$root/sample/originals/manual.webp");
	$app->start('generate');
	$dest = "$root/home/test.unclecheah.com/photos-review/data";
	foreach (['photos/manual.jpg', 'thumbnails/manual.jpg.webp'] as $name) copy("$root/sample/$name", "$dest/$name");
	$id = $app->start('plan-reconcile');
	$counts = $app->report($id)['counts'];
	if ($counts['eligible'] !== 2 || $counts['managed'] !== 4) throw new Exception('Wrong manual matches');
	$id = $app->start('reconcile', false, null, [], true, $id);
	if ($app->report($id)['counts']['registered'] !== 2) throw new Exception('Could not register manual pair');
	''')
	if any(handler.commands[c] for c in ['STOR', 'RETR', 'DELE', 'RNFR', 'RNTO', 'MKD']):
		raise RuntimeError(f'Reconciliation must be read-only on the destination: {handler.commands}')
	print('Reconciled manual media via signed server hashes without transferring or modifying files')
	handler.commands.clear()
	await php(profile, root, setup + r'''
	$id = $app->start('upload', false, null, [], true);
	if ($app->report($id)['counts']['matched'] !== 6) throw new Exception('Registered pair not recognised');
	''')
	if handler.commands:
		raise RuntimeError(f'Upload connected after reconciliation: {handler.commands}')

async def main():
	logging.disable(logging.INFO)
	with tempfile.TemporaryDirectory() as folder:
		root = Path(folder)
		home = root / 'home'
		(home / 'test.unclecheah.com').mkdir(parents=True)
		(home / 'photos-test').mkdir()
		server, thread, profile = start_ftp(home)
		try:
			await check_hashes(profile, root, server.handler.commands)
			counts = server.handler.batch
			if counts['USER'] != 2 or counts['CWD'] >= 40 or counts['STOR'] != 40 or counts['RETR'] != 0:
				raise RuntimeError(f'Unexpected FTPS session, directory or verification counts: {counts}')
			print(f"FTPS used {counts['USER']} logins and {counts['RETR']} verification downloads for {counts['STOR']} uploads")
			async with checksum_server(root) as (https, sizes):
				secure = {**profile, **https}
				await cleanup(secure, root, server.handler.commands)
				if sizes != [0] + [1] * 40:
					raise RuntimeError(f'Unexpected cleanup hashes: {sizes}')
				sizes.clear()
				await retry_upload(secure, root, server.handler)
				if sizes != [0, 0, 1, 1, 1, 1, 0, 1, 1, 0, 6, 6]:
					raise RuntimeError(f'Unexpected upload or move hashes: {sizes}')
		finally:
			server.close_all()
			thread.join(2)
		key = asyncssh.generate_private_key('ssh-ed25519')
		async with await asyncssh.create_server(TestServer, '127.0.0.1', 0, server_host_keys=[key],
				sftp_factory=lambda chan: asyncssh.SFTPServer(chan, chroot=str(home))) as listener:
			async with checksum_server(root) as (https, sizes):
				await exercise(dict(protocol='sftp', port=listener.get_port(), hostKey=key.get_fingerprint(), caFile=profile["caFile"], **https), root)

if __name__ == '__main__':
	asyncio.run(main())
