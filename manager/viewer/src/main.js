import 'bootstrap/dist/css/bootstrap.min.css';
import 'bootstrap-icons/font/bootstrap-icons.css';
import $ from 'jquery';
import { WaitOverlay } from '../../../shared/WaitOverlay/WaitOverlay.js';
import { Report } from './Report.js';
import { Settings } from './Settings.js';
import { historyList, overview } from './Dashboard.js';
import { Preview, operations, previewLinks, processing } from './Processing.js';
import { destination, mediaActions, transferJobs, transferReport, website, websiteJobs } from './Transfers.js';
import './manager.css';

const pages = { dashboard: 'Dashboard', scan: 'Scan & Sync', processing: 'Processing', history: 'History', settings: 'Settings', deploy: 'Deploy Website', report: 'Job report' };

class ManagerApp {
	#wait = new WaitOverlay({ logoUrl: '/api/logo', label: 'Loading manager…' });
	#timer;
	#revision = 0;
	#config;
	#selection;

	constructor() {
		new Preview();
		$(window).on('hashchange', () => this.refresh());
		$('#scan').on('click', () => this.action('scan', {}, '#scan'));
		const start = operation => this.action('process', { operation, config: this.#config }, '#processing');
		$('#content').on('click', '[data-transfer]', event => {
			const operation = event.currentTarget.dataset.transfer;
			const target = this.#config.target;
			const sections = $('.section-list input:checked').get().map(input => input.value);
			if (websiteJobs.includes(operation)) this.#selection = sections;
			if (['plan-website', 'deploy'].includes(operation) && !sections.length) {
				$('#error').text('Select one or more website sections.').prop('hidden', false);
				return;
			}
			const publishing = ['deploy', 'upload', 'sync'].includes(operation) && target.protocol !== 'local';
			const site = target.site === 'test.unclecheah.com' ? target.site + '/photos-review/' : target.site + '/';
			const scope = operation === 'deploy' ? ' (' + sections.join(', ') + ')' : '';
			if (publishing && !window.confirm(operations[operation] + scope + ' on ' + site + '? This writes selected changes and removes obsolete managed files.')) return;
			this.action('process', { operation, sections, confirm: publishing, config: this.#config }, websiteJobs.includes(operation) ? '#deploy' : '#scan');
		});
		$('#content').on('click', '[data-job]', event => start(event.currentTarget.dataset.job));
		$('#content').on('submit', 'form.rebuild', event => {
			event.preventDefault();
			start(event.currentTarget.querySelector('select').value);
		});
		$('#content').on('submit', 'form.panel', event => {
			event.preventDefault();
			this.action('settings', Settings.values(event.target), '#dashboard');
		});
		this.refresh();
	}

	async request(path, body) {
		const response = await fetch('/api/' + path, {
			method: body ? 'POST' : 'GET',
			headers: { 'X-Photo-Manager': 'local', 'Content-Type': 'application/json' },
			body: body ? JSON.stringify(body) : undefined
		});
		if (!response.headers.get('content-type')?.includes('application/json')) throw new Error('Cannot reach the local Manager. Check the PHP service and reload.');
		const data = await response.json();
		if (!response.ok) throw new Error(data.error || 'Cannot read the local Manager.');
		return data;
	}

	async action(path, body, hash) {
		const enabled = $('#scan:enabled, #content button:enabled').prop('disabled', true);
		clearTimeout(this.#timer);
		try {
			await this.request(path, body);
			if (location.hash !== hash) location.hash = hash;
			else await this.refresh();
		} catch (error) {
			$('#error').text(error.message).prop('hidden', false);
			enabled.prop('disabled', false);
			window.scrollTo(0, 0);
		}
	}

	async refresh() {
		clearTimeout(this.#timer);
		const rev = ++this.#revision;
		let finish;
		const delay = setTimeout(() => { finish = this.#wait.begin(); }, 250);
		const [key, id] = location.hash.slice(1).split('/');
		const page = Object.hasOwn(pages, key) ? key : 'dashboard';
		$('nav a').removeAttr('aria-current').filter('[href="#' + (page === 'report' ? 'history' : page) + '"]').attr('aria-current', 'page');
		$('h1').text(pages[page]);
		$('#scan').prop('hidden', !['dashboard', 'scan'].includes(page)).prop('disabled', true);
		$('#error, #notice').prop('hidden', true);
		try {
			const { config, jobs } = await this.request('status');
			if (rev !== this.#revision) return;
			if (config.target.id !== this.#config?.target.id) this.#selection = undefined;
			this.#config = config;
			const matching = jobs.filter(item => JSON.stringify(item.config) === JSON.stringify(config));
			const job = page === 'report' ? jobs.find(item => item.id === Number(id))
				: matching.find(item => websiteJobs.includes(item.operation) === (page === 'deploy'));
			const active = jobs.find(item => ['queued', 'running'].includes(item.state));
			const collection = page === 'report' && job ? job.config : config;
			$('.collection').text(collection.sample ? 'Sample collection' : collection.paths.originals || 'Local collection');
			$('#scan').prop('disabled', !!active);
			if (active) {
				$('#notice').text(operations[active.operation] + ' · ' + active.checked + ' checked · ' + (active.current || 'Starting…')).prop('hidden', false);
				this.#timer = setTimeout(() => this.refresh(), 650);
			}
			const settings = new Settings(config);
			let html, report;
			if (page === 'settings') html = settings.render() + '<section class="panel processing connection"><h2>Transfer settings</h2>' +
				destination(config.target) + '<p>Edit the connection group in manager/config/manager.local.json. Authentication stays outside the browser.</p></section>';
			else if (page === 'history') html = historyList(jobs);
			else if (page === 'deploy' || (page === 'report' && websiteJobs.includes(job?.operation))) {
				const data = job?.counts ? await this.request('report?id=' + job.id) : null;
				const selected = this.#selection ?? (job?.sections?.length ? job.sections : undefined);
				html = (page === 'deploy' ? website(config.target, selected, active) : '') + transferReport(job, data);
			}
			else if (page === 'report' && !job) html = '<a href="#history">Return to recent scans</a>';
			else {
				if (job?.counts) report = new Report(await this.request('report?id=' + job.id), previewLinks);
				if (rev !== this.#revision) return;
				html = overview(job, report, settings, page === 'dashboard');
				if (page !== 'dashboard' && transferJobs.includes(job?.operation) && report?.report.transfers) html = transferReport(job, report.report) + html;
				if (page === 'scan') html = mediaActions(config.target, active) + html;
				if (page === 'processing') html = processing(active, job) + html;
			}
			if (rev !== this.#revision) return;
			$('#content').html(html);
			if (page === 'settings') $('form :input').prop('disabled', !!active);
			if (report && page !== 'dashboard') report.bind();
		} catch (error) {
			if (rev === this.#revision) {
				$('#content').empty();
				$('#error').text(error.message).prop('hidden', false);
			}
		} finally {
			clearTimeout(delay);
			await finish?.();
		}
	}
}

new ManagerApp();
