import { existsSync, mkdirSync, copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const japan = 'Trips/Japan';
const scenes = [
	['fuji', 'Mount Fuji at dawn'], ['ramen', 'Ramen'], ['garden', 'Garden lantern'],
	['train', 'Spring train'], ['gates', 'Fushimi Inari gates'], ['cherry', 'Cherry blossom walk'],
	['umbrellas', 'Red umbrellas'], ['koi', 'Koi pond'], ['bamboo', 'Bamboo grove'],
	['alley', 'Kyoto at dusk'], ['pavilion', 'Golden Pavilion'], ['falls', 'Nachi Falls'],
	['shrine', 'Shrine by the sea'], ['okinawa', 'Okinawa coast'], ['lanterns', 'Paper lanterns'],
	['tower', 'Tokyo Skytree'], ['lake', 'Lake Kawaguchi'], ['torii', 'Torii at sunset']
];

// Seed only the local example, never a configured media directory.
export function seedSample() {
	const root = join(here, 'sample-data');
	if (existsSync(join(here, '../manager/config/manager.local.json')) || existsSync(root)) return;

	function pair(folder, key, name) {
		const tile = join(here, '../viewer/src/sample/tiles', key + '.webp');
		const clip = join(here, 'clips', key + '.mp4');
		const video = existsSync(clip);
		const file = name + (video ? '.mp4' : '.webp');
		const photos = join(root, 'photos', folder);
		const thumbnails = join(root, 'thumbnails', folder);
		mkdirSync(photos, { recursive: true });
		mkdirSync(thumbnails, { recursive: true });
		copyFileSync(video ? clip : tile, join(photos, file));
		copyFileSync(tile, join(thumbnails, file + '.webp'));
	}

	scenes.forEach(([key, title], i) => pair(japan, key, (i + 1) + ' ' + title));
	for (const city of ['Himeji', 'Kyoto', 'Nara', 'Osaka']) {
		pair(japan + '/' + city, city.toLowerCase(), city);
	}
	for (let day = 1; day <= 12; day++) {
		const [key, title] = scenes[day];
		pair(japan + '/Kyoto/Day ' + day, key, title);
	}
	pair(japan + '/Kyoto/Day 12/Evening walk/Temples & gardens/Along the lantern-lit streets of Higashiyama', 'alley', 'Lanterns #1');
	pair(japan + '/_Private', 'bamboo', 'Hidden');
	pair(japan + '/.Hidden', 'gates', 'Hidden');
}
