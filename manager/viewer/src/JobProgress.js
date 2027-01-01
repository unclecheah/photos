// Only one outstanding progress request per tab. A navigation cancels the old watch.
export class JobProgress {
	#timer;
	#revision = 0;

	constructor(read, show, finished, failed) {
		this.read = read;
		this.show = show;
		this.finished = finished;
		this.failed = failed;
	}

	stop() {
		++this.#revision;
		clearTimeout(this.#timer);
	}

	watch(job) {
		this.stop();
		const revision = this.#revision;
		this.show(job);
		const schedule = () => {
			this.#timer = setTimeout(poll, globalThis.document?.hidden ? 5000 : 1500);
		};
		const poll = async () => {
			try {
				const { active } = await this.read();
				if (revision !== this.#revision) return;
				if (!active || active.id !== job.id) return this.finished();
				this.show(active);
				schedule();
			} catch (error) {
				if (revision === this.#revision) this.failed(error);
			}
		};
		schedule();
	}
}

export function progressText(job, operation) {
	if (job.state === 'queued') return operation + ' · Queued';
	if (!job.current) return operation + ' · Starting…';
	const numbered = /^(Checking|Uploading|Moving|Retrying|Removing|Verifying) \d+ of \d+\b/.test(job.current);
	if (numbered) return job.current;
	return operation + ' · ' + job.checked + ' checked · ' + job.current;
}
