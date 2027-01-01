import 'bootstrap/dist/css/bootstrap.min.css';
import 'bootstrap-icons/font/bootstrap-icons.css';
import $ from 'jquery';
import { WaitOverlay } from '../../../shared/WaitOverlay/WaitOverlay.js';
import { Report } from './Report.js';
import { Settings } from './Settings.js';
import { historyList, overview } from './Dashboard.js';
import { Preview, operations, previewLinks, processing } from './Processing.js';
import { confirmDeployment, mediaActions, transferJobs, transferReport, website, websiteJobs } from './Transfers.js';
import { Profiles } from './Profiles.js';
import { JobProgress, progressText } from './JobProgress.js';
import { reconciliationReport } from './Reconciliation.js';
import { maintenanceJobs, maintenance, maintenanceReport, confirmMaintenance } from './Maintenance.js';
import './manager.css';

const pages = { profiles: 'Deployment Settings', maintenance: 'Maintenance', dashboard: 'Dashboard', scan: 'Scan & Sync', processing: 'Processing', history: 'History', settings: 'Settings', deploy: 'Deploy Website', report: 'Job report' };

class ManagerApp {
	#wait = new WaitOverlay({ logoUrl: '/api/logo', label: 'Loading manager…' });
	#progress = new JobProgress(
		() => this.request('progress'),
		job => {
			const text = progressText(job, operations[job.operation]);
			const notice = $('#notice').prop('hidden', false);
			if (notice.text() !== text) notice.text(text);
			if (job.state === 'running') $('#content .badge-state.queued').removeClass('queued').addClass('running').text('running');
			$('#content [data-checked="' + job.id + '"]').text(job.checked.toLocaleString());
		},
		() => this.refresh(),
		error => {
			$('#notice').prop('hidden', true);
			$('#error').text(error.message + ' Reload to check job progress.').prop('hidden', false);
		}
	);
	#revision = 0;
	#config;
	#selection;
	#plan;

	constructor() {
		new Preview();
		$(window).on('hashchange', () => {
			window.scrollTo(0, 0);
			this.refresh();
		});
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
			const site = target.host + ' · ' + target.publicRoot + '/';
			if (operation === 'reconcile') {
				const previewId = Number(event.currentTarget.dataset.reconcileId);
				if (!window.confirm('Update local records for ' + site + '? Matching files will be managed by future uploads and cleanup. No remote files will change.')) return;
				this.action('process', { operation, config: this.#config, confirm: true, previewId }, '#scan');
				return;
			}
			let confirmedRoot = '';
			if (publishing && operation === 'deploy') {
				if (!confirmDeployment(target, sections)) return;
				confirmedRoot = target.publicRoot;
			} else if (publishing && !window.confirm(operations[operation] + ' on ' + site + '? This writes selected changes and removes obsolete managed files.')) return;
			const page = operation === 'check' && location.hash === '#profiles' ? '#profiles' : websiteJobs.includes(operation) ? '#deploy' : '#scan';
			this.action('process', { operation, sections, confirm: publishing, confirmedRoot, config: this.#config }, page);
		});
		$('#content').on('click', '[data-job]', event => start(event.currentTarget.dataset.job));
		$('#content').on('submit', 'form.rebuild', event => {
			event.preventDefault();
			start(event.currentTarget.querySelector('select').value);
		});
		$('#content').on('click', '[data-collection]', event => {
			this.action('collection', { sample: event.currentTarget.dataset.collection === 'sample' }, '#settings');
		});
		$('#content').on('click', '[data-maintain]', event => {
			const { maintain: operation, preview } = event.currentTarget.dataset;
			if (preview && (!this.#plan || !confirmMaintenance(operation, this.#plan))) return;
			this.action('process', { operation, config: this.#config, previewId: Number(preview || 0), confirm: !!preview }, '#maintenance');
		});
		$('#content').on('submit', 'form.panel:not(.profile-editor)', event => {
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
		this.#progress.stop();
		try {
			await this.request(path, body);
			if (['#profiles', '#maintenance', '#settings'].includes(hash)) window.scrollTo(0, 0);
			if (location.hash !== hash) location.hash = hash;
			else await this.refresh();
		} catch (error) {
			$('#error').text(error.message).prop('hidden', false);
			enabled.prop('disabled', false);
			window.scrollTo(0, 0);
		}
	}

	async refresh() {
		this.#progress.stop();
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
			const target = config.target;
			$('#active-profile').text(target.name + ' · ' + (target.protocol === 'local' ? 'This computer' : target.publicRoot + (target.publish ? ' · Writes enabled' : ' · Read only')))
				.toggleClass('publishing', target.protocol !== 'local' && target.publish);
			const matching = jobs.filter(item => JSON.stringify(item.config) === JSON.stringify(config));
			let job = page === 'report' ? jobs.find(item => item.id === Number(id))
				: matching.find(item => {
					if (page === 'maintenance') return !!maintenanceJobs[item.operation];
					if (page === 'profiles') return item.operation === 'check';
					return !maintenanceJobs[item.operation] && websiteJobs.includes(item.operation) === (page === 'deploy');
				});
			if (page === 'maintenance' && job?.operation.startsWith('plan-') && job.id !== jobs[0]?.id) job = null;
			if (['dashboard', 'scan', 'processing'].includes(page) && job && jobs.some(item =>
				item.id > job.id && ['reset-collection', 'clear-local', 'rebuild-all', 'clear-remote'].includes(item.operation)
				&& JSON.stringify(item.config.paths) === JSON.stringify(config.paths))) job = null;
			const active = jobs.find(item => ['queued', 'running'].includes(item.state));
			const collection = page === 'report' && job ? job.config : config;
			$('.collection').text(collection.sample ? 'Sample collection' : collection.paths.originals || 'Local collection');
			$('#scan').prop('disabled', !!active);
			const settings = new Settings(config);
			let html, report, editor;
			if (page === 'settings') html = settings.render() + `<section class="panel processing connection"><h2>Collection selection</h2>
				<p>Switch collections to manage the sample separately. Your saved folders stay on this computer.</p>
				<button class="btn btn-outline-secondary mt-3" data-collection="${config.sample ? 'external' : 'sample'}" ${active ? 'disabled' : ''}>
					${config.sample ? 'Use saved collection folders' : 'Use sample collection'}</button>
				<p><a href="#profiles">Deployment Settings →</a> &nbsp; <a href="#maintenance">Maintenance →</a></p></section>`;
			else if (page === 'profiles') {
				editor = new Profiles(await this.request('profiles'), target);
				const data = job?.counts ? await this.request('report?id=' + job.id) : null;
				html = transferReport(job, data) + editor.render();
			}
			else if (page === 'maintenance' || (page === 'report' && maintenanceJobs[job?.operation])) {
				const data = job?.counts ? await this.request('report?id=' + job.id) : null;
				if (rev !== this.#revision) return;
				this.#plan = data;
				const current = page === 'maintenance';
				html = maintenanceReport(job, data, current && !active && jobs[0]?.id === job?.id) + (current ? maintenance(config, active) : '');
			}
			else if (page === 'history') html = historyList(jobs);
			else if (page === 'deploy' || (page === 'report' && websiteJobs.includes(job?.operation))) {
				const data = job?.counts ? await this.request('report?id=' + job.id) : null;
				const selected = this.#selection ?? (job?.sections?.length ? job.sections : undefined);
				html = (page === 'deploy' ? website(config.target, selected, active) : '') + transferReport(job, data);
			}
			else if (page === 'report' && !job) html = '<a href="#history">Return to recent scans</a>';
			else {
				const data = job?.counts ? await this.request('report?id=' + job.id) : null;
				if (rev !== this.#revision) return;
				if (['scan', 'report'].includes(page) && ['plan-reconcile', 'reconcile'].includes(job?.operation) && data?.transfers) {
					html = reconciliationReport(job, data, page === 'scan' && !active && jobs[0]?.id === job.id);
				} else {
					if (data) report = new Report(data, previewLinks);
					html = overview(job, report, settings, page === 'dashboard');
					if (page !== 'dashboard' && transferJobs.includes(job?.operation) && data?.transfers) html = transferReport(job, data) + html;
				}
				if (page === 'scan') html = mediaActions(config.target, active) + html;
				if (page === 'processing') html = processing(active, job) + html;
			}
			if (rev !== this.#revision) return;
			$('#content').html(html);
			if (editor) editor.bind(values => this.action('profile', values, '#profiles'));
			if (page === 'settings' || editor) $('#content :input').prop('disabled', !!active);
			if (report && page !== 'dashboard') report.bind();
			if (active) this.#progress.watch(active);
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
