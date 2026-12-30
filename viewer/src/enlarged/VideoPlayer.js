export function formatTime(seconds) {
	const whole = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
	const two = number => String(number).padStart(2, '0');
	const hours = Math.floor(whole / 3600);
	const minutes = Math.floor(whole / 60) % 60;
	return (hours ? hours + ':' + two(minutes) : minutes) + ':' + two(whole % 60);
}

// A user pause or navigation can interrupt either play attempt.
export async function startPlayback(video, signal) {
	try {
		await video.play();
	} catch (error) {
		if (signal.aborted || error.name === 'AbortError') return;
		if (error.name !== 'NotAllowedError') throw error;
		video.muted = true;
		try {
			await video.play();
		} catch (mutedError) {
			if (signal.aborted || mutedError.name === 'AbortError') return;
			if (mutedError.name !== 'NotAllowedError') throw mutedError;
			video.muted = false;
			return 'blocked';
		}
	}
}

function setButton(button, label, icon) {
	button.title = label;
	button.setAttribute('aria-label', label);
	button.firstElementChild.className = 'bi bi-' + icon;
}

export class VideoPlayer {
	#stage;
	#controls;
	#play;
	#start;
	#sound;
	#volume;
	#seek;
	#time;
	#wait;
	#timer;
	#video;
	#level = 1;
	#events;
	#reveal;
	#onError;

	constructor(stage, controls, reveal, onError) {
		this.#stage = stage;
		this.#controls = controls;
		this.#reveal = reveal;
		this.#onError = onError;
		this.#play = controls.querySelector('.video-play');
		this.#start = controls.querySelector('.video-start');
		this.#sound = controls.querySelector('.video-sound');
		this.#volume = controls.querySelector('.video-volume');
		this.#seek = controls.querySelector('.video-seek');
		this.#time = controls.querySelector('.video-time');
		this.#wait = controls.querySelector('.video-wait');
		this.#play.addEventListener('click', () => this.toggle());
		this.#start.addEventListener('click', () => this.toggle());
		this.#sound.addEventListener('click', () => {
			const video = this.#video;
			if (video.volume === 0) {
				video.volume = 1;
				video.muted = false;
			} else video.muted = !video.muted;
		});
		this.#volume.addEventListener('input', () => {
			this.#video.volume = this.#volume.valueAsNumber;
			if (this.#video.volume > 0) this.#level = this.#video.volume;
			this.#video.muted = this.#video.volume === 0;
		});
		this.#seek.addEventListener('input', () => {
			this.#video.currentTime = this.#seek.valueAsNumber;
			this.#progress();
		});
	}

	get active() {
		return Boolean(this.#video);
	}

	get keepVisible() {
		return this.active && (this.#video.paused || !this.#wait.hidden || this.#controls.matches(':has(input:active)'));
	}

	async open(item) {
		const video = document.createElement('video');
		this.#video = video;
		this.#events = new AbortController();
		const { signal } = this.#events;
		video.playsInline = true;
		video.volume = this.#level;
		video.poster = item.thumbnail;
		video.setAttribute('aria-label', item.name);
		video.src = item.url;
		this.#stage.replaceChildren(video);
		this.#controls.hidden = false;
		this.#start.hidden = true;
		this.#progress();
		this.#sync();
		this.#buffer(true);

		for (const name of ['timeupdate', 'durationchange', 'loadedmetadata']) {
			video.addEventListener(name, () => this.#progress(), { signal });
		}
		for (const name of ['play', 'playing', 'pause', 'ended', 'seeked', 'volumechange']) {
			video.addEventListener(name, () => {
				if (name === 'playing' || name === 'seeked' || video.paused) this.#buffer(false);
				this.#sync();
			}, { signal });
		}
		video.addEventListener('waiting', () => this.#buffer(true), { signal });
		video.addEventListener('error', () => this.#fail(), { signal });
		try {
			const result = await startPlayback(video, signal);
			if (signal.aborted) return;
			if (result === 'blocked') {
				this.#buffer(false);
				this.#start.hidden = false;
				this.#sync();
			}
		} catch {
			if (!signal.aborted) this.#fail();
		}
	}

	async toggle() {
		const video = this.#video;
		if (!video) return;
		if (!video.paused) {
			video.pause();
			return;
		}
		this.#start.hidden = true;
		if (video.ended) video.currentTime = 0;
		try {
			await video.play();
		} catch (error) {
			if (this.#video !== video || error.name === 'AbortError') return;
			if (error.name === 'NotAllowedError') this.#start.hidden = false;
			else this.#fail();
		}
	}

	#progress() {
		const { currentTime, duration } = this.#video;
		const available = Number.isFinite(duration) && duration > 0;
		this.#seek.disabled = !available;
		this.#seek.max = available ? duration : 0;
		this.#seek.value = currentTime;
		this.#time.textContent = formatTime(currentTime) + ' / ' + (available ? formatTime(duration) : '–:––');
		this.#seek.setAttribute('aria-valuetext', this.#time.textContent);
	}

	#sync() {
		const { paused, ended, muted, volume } = this.#video;
		const silent = muted || !volume;
		if (ended) setButton(this.#play, 'Replay', 'arrow-counterclockwise');
		else if (paused) setButton(this.#play, 'Play', 'play-fill');
		else setButton(this.#play, 'Pause', 'pause-fill');
		setButton(this.#sound, silent ? 'Unmute' : 'Mute', silent ? 'volume-mute-fill' : 'volume-up-fill');
		this.#volume.value = silent ? 0 : volume;
		this.#volume.setAttribute('aria-valuetext', Math.round(this.#volume.valueAsNumber * 100) + '%');
		this.#reveal();
	}

	#buffer(waiting) {
		clearTimeout(this.#timer);
		if (waiting) this.#timer = setTimeout(() => { this.#wait.hidden = false; }, 250);
		else this.#wait.hidden = true;
	}

	#fail() {
		this.stop();
		this.#onError();
	}

	stop() {
		if (!this.#video) return;
		this.#events.abort();
		this.#buffer(false);
		this.#controls.hidden = true;
		this.#video.pause();
		this.#video.removeAttribute('src');
		this.#video.load();
		this.#video.remove();
		this.#video = null;
	}
}
