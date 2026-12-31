import 'bootstrap/dist/css/bootstrap.min.css';
import 'bootstrap-icons/font/bootstrap-icons.css';
import './viewer.css';
import { WaitOverlay } from '../../shared/WaitOverlay/WaitOverlay.js';
import { loadSettings } from './settings.js';
import { ThemePicker } from './ThemePicker.js';
import { FolderBrowser } from './navigation/FolderBrowser.js';

async function start() {
	const wait = new WaitOverlay({ logoUrl: './images/uc-marble-sm.png' });
	let finish;
	const delay = setTimeout(() => { finish = wait.begin(); }, 200);
	try {
		const settings = await loadSettings();
		wait.logoUrl = settings.branding.logo;
		document.querySelector('.home img').src = settings.branding.logo;
		document.querySelector('link[rel="icon"]').href = settings.branding.logo;
		document.querySelector('footer').textContent = settings.branding.footer;
		for (const name of ['maxWidth', 'gap', 'radius']) {
			document.documentElement.style.setProperty('--' + name, settings.layout[name] + 'px');
		}
		new ThemePicker(settings);
		document.getElementById('viewer').hidden = false;
		const browser = new FolderBrowser(settings, wait);
		await browser.start();
	} catch (error) {
		document.getElementById('viewer').hidden = true;
		const message = document.getElementById('error');
		message.querySelector('p').textContent = error.message;
		message.hidden = false;
	} finally {
		clearTimeout(delay);
		await finish?.();
	}
}

await start();
