import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { formatTime, startPlayback, VideoPlayer } from '../src/enlarged/VideoPlayer.js';
import { PhotoLoader } from '../src/enlarged/PhotoLoader.js';
import { validateSettings } from '../src/settings.js';

const item = { type: 'video', name: 'Train.mp4', url: 'Train.mp4?v=1', thumbnail: 'Train.mp4.webp?v=1' };
const denied = new DOMException('Autoplay denied', 'NotAllowedError');

test('overlay dimming accepts numeric factors including both endpoints', () => {
	const settings = JSON.parse(readFileSync(new URL('../../photos.unclecheah.com/config/viewer.json', import.meta.url)));
	for (const dimFactor of [0, .82, 1]) {
		settings.overlay.dimFactor = dimFactor;
		assert.equal(validateSettings(settings).overlay.dimFactor, dimFactor);
	}
	for (const invalid of [-.01, 1.01, '82%', null, Infinity]) {
		settings.overlay.dimFactor = invalid;
		assert.throws(() => validateSettings(settings), /dimFactor/);
	}
});

test('playback tries sound first and offers manual playback after two denials', async () => {
	for (const blocks of [0, 1, 2]) {
		const attempts = [];
		const video = {
			muted: false,
			async play() {
				attempts.push(this.muted);
				if (attempts.length <= blocks) throw denied;
			}
		};
		const result = await startPlayback(video, new AbortController().signal);
		assert.deepEqual(attempts, blocks ? [false, true] : [false]);
		assert.equal(video.muted, blocks === 1);
		assert.equal(result, blocks === 2 ? 'blocked' : undefined);
	}
});

test('a discarded video cannot retry and a decoder error is not an autoplay denial', async () => {
	const controller = new AbortController();
	let attempts = 0;
	const video = {
		async play() {
			attempts++;
			controller.abort();
			throw denied;
		}
	};
	await startPlayback(video, controller.signal);
	assert.equal(attempts, 1);
	video.play = async () => { throw new Error('Decoder failed'); };
	await assert.rejects(startPlayback(video, new AbortController().signal), /Decoder failed/);
});

test('mixed navigation preloads adjacent photos and posters without requesting MP4 streams', async t => {
	const urls = [];
	globalThis.Image = class {
		set src(url) { urls.push(url); }
		async decode() {}
		removeAttribute() {}
	};
	t.after(() => { delete globalThis.Image; });
	const loader = new PhotoLoader();
	const photo = { type: 'photo', url: 'Garden.jpg' };
	const other = { ...item, url: 'Falls.mp4', thumbnail: 'Falls.mp4.webp' };
	await loader.load(photo, [item, item]);
	await loader.load(item, [photo, other]);
	assert.deepEqual(urls, [photo.url, item.thumbnail, other.thumbnail]);
	loader.clear();
});

test('time labels cover sub-minute clips, hours and uninitialised media', () => {
	assert.equal(formatTime(NaN), '0:00');
	assert.equal(formatTime(4.8), '0:04');
	assert.equal(formatTime(61), '1:01');
	assert.equal(formatTime(3662), '1:01:02');
});

test('blocked video can play manually, seek, mute and release audio on dismissal', async t => {
	class Control extends EventTarget {
		firstElementChild = {};
		setAttribute(key, value) { this[key] = value; }
		removeAttribute(key) { delete this[key]; }
		get valueAsNumber() { return Number(this.value); }
	}
	const controls = new Map();
	const bar = {
		querySelector(selector) {
			const button = new Control();
			controls.set(selector, button);
			return button;
		}
	};
	const video = Object.assign(new Control(), {
		paused: true, duration: 12, currentTime: 0, muted: false, attempts: 0,
		async play() {
			if (++this.attempts <= 2) throw denied;
			this.paused = false;
			this.dispatchEvent(new Event('playing'));
		},
		pause() { this.paused = true; },
		load() { this.released = !this.src; },
		remove() { this.removed = true; }
	});
	globalThis.document = { createElement: () => video };
	t.after(() => { delete globalThis.document; });
	const player = new VideoPlayer({ replaceChildren() {} }, bar, () => {}, () => assert.fail('unexpected failure'));
	await player.open(item);
	assert.equal(controls.get('.video-start').hidden, false);
	assert.equal(video.poster, item.thumbnail);
	assert.equal(video.playsInline, true);
	await player.toggle();
	assert.equal(controls.get('.video-play').title, 'Pause');
	const seek = controls.get('.video-seek');
	seek.value = 6;
	seek.dispatchEvent(new Event('input'));
	assert.equal(video.currentTime, 6);
	assert.equal(controls.get('.video-time').textContent, '0:06 / 0:12');
	controls.get('.video-sound').dispatchEvent(new Event('click'));
	assert.equal(video.muted, true);
	player.stop();
	assert.ok(video.paused && video.removed && video.released && bar.hidden);
	video.dispatchEvent(new Event('error'));
	assert.equal(player.active, false);
});
