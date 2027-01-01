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
		authorizer = DummyAuthorizer()
		certfile = str(cert)
		keyfile = str(private)
		tls_control_required = True
		tls_data_required = True

		def pre_process_command(self, line, cmd, arg):
			# A rejected rename during the subsequent replacement can require a new login.
			if cmd == 'STOR' and self.commands['STOR'] == 40:
				self.batch.update(self.commands)
			self.commands[cmd] += 1
			return super().pre_process_command(line, cmd, arg)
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
	$remote = $connection->open();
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
				$remote->put($argv[1], $name, $published[$key], null);
			}
		}
		file_put_contents(dirname($argv[1]) . '/published.json', json_encode($published));
	}
	$path = $connection->map("photos.unclecheah.com/data/photos/旅行/Tester #1.jpg");
	foreach (["one", "two"] as $value) {
		$before = $remote->hash($path);
		file_put_contents($argv[1], $value);
		$hash = hash_file("sha256", $argv[1]);
		$remote->put($argv[1], $path, $hash, $before);
	}
	$remote->remove($path, $hash);
	'''
	await php(profile, root, script)
	print(profile['protocol'], 'verified upload, replacement, readback and removal')

async def cleanup(profile, root, commands):
	for name in ['originals', 'photos', 'thumbnails']:
		(root / 'sample' / name).mkdir(parents=True)
	setup = r'''
	require "manager/src/bootstrap.php";
	$root = dirname($argv[1]);
	$config = json_decode(getenv("TEST_CONNECTION"), true) + ['allowPublish' => true];
	$settings = new Manager\Settings("$root/settings.json", "$root/sample", new Manager\Connection($config, $root));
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
	if commands['RETR'] != 40 or commands['DELE'] != 40 or list((root / 'home').rglob('File #*')):
		raise RuntimeError(f'Unexpected remote cleanup: {commands}')
	print('FTPS cleanup verified 0 preview downloads and 40 reads for 40 removals')

async def main():
	logging.disable(logging.INFO)
	with tempfile.TemporaryDirectory() as folder:
		root = Path(folder)
		home = root / 'home'
		(home / 'test.unclecheah.com').mkdir(parents=True)
		(home / 'photos-test').mkdir()
		server, thread, profile = start_ftp(home)
		try:
			await exercise(profile, root)
			counts = server.handler.batch
			if counts['USER'] != 2 or counts['CWD'] >= 40 or counts['STOR'] != 40 or counts['RETR'] != 80:
				raise RuntimeError(f'Unexpected FTPS session, directory or verification counts: {counts}')
			print(f"FTPS used {counts['USER']} logins and {counts['CWD']} folder changes for {counts['STOR']} uploads")
			await cleanup(profile, root, server.handler.commands)
		finally:
			server.close_all()
			thread.join(2)
		key = asyncssh.generate_private_key('ssh-ed25519')
		async with await asyncssh.create_server(TestServer, '127.0.0.1', 0, server_host_keys=[key],
				sftp_factory=lambda chan: asyncssh.SFTPServer(chan, chroot=str(home))) as listener:
			await exercise(dict(protocol='sftp', port=listener.get_port(), hostKey=key.get_fingerprint()), root)

if __name__ == '__main__':
	asyncio.run(main())
