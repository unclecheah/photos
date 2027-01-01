import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, randomBytes } from 'node:crypto';
import { mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { collection } from './fixture.js';

function endpoint(t) {
	const { root, run } = collection(t);
	const photos = join(root, 'data', 'photos');
	mkdirSync(photos, { recursive: true });
	writeFileSync(join(photos, 'one.jpg'), 'one');
	writeFileSync(join(photos, '.hidden.jpg'), 'hidden');
	writeFileSync(join(root, 'outside.jpg'), 'outside');
	mkdirSync(join(root, 'other'));
	writeFileSync(join(root, 'other', 'outside.jpg'), 'outside');
	symlinkSync(join(root, 'other'), join(photos, 'linked'), 'junction');
	const key = randomBytes(32).toString('hex');
	const sign = data => createHmac('sha256', key).update(data).digest('hex');
	return (paths, age = 0, forged = false) => {
		const body = JSON.stringify({ time: Math.floor(Date.now() / 1000) - age, nonce: randomBytes(16).toString('hex'), paths });
		const signature = forged ? 'wrong' : sign('request\n' + body);
		const reply = run(`
			require dirname($argv[1], 3) . "/photos/ChecksumApi.php";
			echo Photos\\ChecksumApi::answer($argv[2], '${key}', base64_decode('${Buffer.from(body).toString('base64')}'), '${signature}');`);
		if (reply.hashes) assert.equal(reply.mac, sign('response\n' + signature + '\n' + reply.hashes.join('\n')));
		return reply;
	};
}

test('checksum API signs results and rejects forged, expired, oversized and unauthorised requests', t => {
	const call = endpoint(t);
	const path = 'photos/one.jpg';
	assert.equal(call([path]).hashes[0].length, 64);
	assert.ok('exception' in call([path], 0, true));
	assert.ok('exception' in call([path], 600));
	assert.ok('exception' in call(Array(25).fill(path)));
	for (const bad of ['photos/../../outside.jpg', 'photos/linked/outside.jpg', 'photos/.hidden.jpg',
		'photos/.pm-test.part', 'photos/missing.jpg', 'photos/one.php', 'thumbnails/one.jpg', 'api/list.php']) {
		assert.ok('exception' in call([path, bad]), bad);
	}
});
