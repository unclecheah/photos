import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('.', import.meta.url));
const sample = join(root, 'storage/sample');

// Create a disposable, independent collection only on first use. Never refill an empty source.
export function prepareSample() {
	if (existsSync(join(root, 'config/manager.local.json')) || existsSync(sample)) return;
	for (const directory of ['originals', 'photos', 'thumbnails']) mkdirSync(join(sample, directory), { recursive: true });
	const albums = {
		'Kyoto': ['bamboo', 'garden', 'gates', 'lanterns', 'koi.mp4', 'pavilion', 'shrine', 'umbrellas'],
		'Tokyo': ['alley', 'ramen', 'tower', 'train.mp4', 'cherry'],
		'Wakayama': ['falls.mp4', 'falls', 'lake', 'torii']
	};
	for (const [album, names] of Object.entries(albums)) {
		const folder = join(sample, 'originals', album);
		mkdirSync(folder);
		for (const name of names) {
			const video = name.endsWith('.mp4');
			const filename = video ? name : name + '.webp';
			const from = video ? '../dev/clips' : '../viewer/src/sample/tiles';
			copyFileSync(join(root, from, filename), join(folder, filename));
		}
	}
}
