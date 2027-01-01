"""Local TLS terminator and isolated PHP deployment for the transfer tests."""
import asyncio
from contextlib import asynccontextmanager
import json
from pathlib import Path
import re
import secrets
import shutil
import ssl

@asynccontextmanager
async def checksum_server(root):
	project = Path(__file__).resolve().parents[2]
	public = root / 'home/test.unclecheah.com/photos-review'
	private = root / 'home/photos-test'
	(public / 'api').mkdir(parents=True, exist_ok=True)
	for file in ['MediaRoots.php', 'ChecksumApi.php']:
		shutil.copy(project / 'photos' / file, private / file)
	shutil.copy(project / 'photos.unclecheah.com/api/checksums.php', public / 'api')
	key = secrets.token_hex(32)
	(private / 'ChecksumKey.php').write_text(f"<?php return '{key}';\n")
	router = root / 'router.php'
	router.write_text("""<?php
	$_SERVER['HTTPS'] = 'on';
	require $_SERVER['DOCUMENT_ROOT'] . '/api/checksums.php';
	""")
	php = await asyncio.create_subprocess_exec('php', '-S', '127.0.0.1:0', '-t', str(public), str(router),
		stdout=asyncio.subprocess.DEVNULL, stderr=asyncio.subprocess.PIPE)
	sizes = []
	async def forward(reader, writer):
		try:
			header = await reader.readuntil(b'\r\n\r\n')
			length = int(re.search(rb'Content-Length: (\d+)', header, re.I)[1])
			body = await reader.readexactly(length)
			sizes.append(len(json.loads(body)['paths']))
			if b'POST /unavailable ' in header:
				writer.write(b'HTTP/1.1 503 Unavailable\r\nContent-Length: 0\r\nConnection: close\r\n\r\n')
				await writer.drain()
				return
			upstream, send = await asyncio.open_connection('127.0.0.1', port)
			send.write(header + body)
			data = await upstream.read()
			send.close()
			if b'POST /forged ' in header and sizes[-1]:
				data = re.sub(rb'"mac":"[a-f0-9]{64}"', b'"mac":"' + b'0' * 64 + b'"', data)
			writer.write(data)
			await writer.drain()
		finally:
			writer.close()
	drain = None
	try:
		line = await asyncio.wait_for(php.stderr.readline(), 5)
		port = int(re.search(rb'127.0.0.1:(\d+)', line)[1])
		drain = asyncio.create_task(php.stderr.read())
		tls = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
		tls.load_cert_chain(root / 'cert.pem', root / 'private.pem')
		async with await asyncio.start_server(forward, '127.0.0.1', 0, ssl=tls) as server:
			yield dict(testUrl='https://localhost:' + str(server.sockets[0].getsockname()[1]), testKey=key), sizes
		await asyncio.sleep(0)
	finally:
		if php.returncode is None:
			php.kill()
		await php.wait()
		if drain:
			await drain
