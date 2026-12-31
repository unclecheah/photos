import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { seedSample } from '../dev/seed.mjs';

const publicRoot = fileURLToPath(new URL('../photos.unclecheah.com/', import.meta.url));
const runtime = '127.0.0.1:8000';
const router = fileURLToPath(new URL('../dev/router.php', import.meta.url));

// Only public runtime files live in PHP's document root. Vite owns its dist/ alone.
function startRuntime(server) {
	seedSample();
	const php = spawn('php', ['-S', runtime, '-t', publicRoot, router], {
		stdio: 'inherit',
		windowsHide: true
	});
	const stop = () => php.kill();
	process.once('exit', stop);
	server.httpServer.once('close', stop);
	php.once('error', error => server.config.logger.error(error.message));
	php.once('exit', () => {
		process.off('exit', stop);
		if (!php.killed) {
			server.config.logger.error('PHP stopped. Check that PHP is available and port 8000 is free.');
			server.httpServer.close();
		}
	});
}

export default defineConfig({
	base: './',
	publicDir: false,
	plugins: [{
		name: 'local-viewer-runtime',
		configureServer: startRuntime,
		configurePreviewServer: startRuntime
	}],
	server: {
		host: 'localhost',
		port: 5173,
		strictPort: true,
		fs: { allow: ['.', '../shared'] },
		proxy: {
			'/api/': 'http://' + runtime,
			'/data/': 'http://' + runtime,
			'/config/': 'http://' + runtime,
			'/images/': 'http://' + runtime
		}
	},
	preview: { host: 'localhost', port: 4173, strictPort: true }
});
