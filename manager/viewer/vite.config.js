import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { prepareSample } from '../sample.mjs';
import { forwardServerLog } from '../php-log.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const phpPort = Number(process.env.MANAGER_PHP_PORT || 8001);
if (!Number.isInteger(phpPort) || phpPort < 1 || phpPort > 65535) throw new Error('Invalid MANAGER_PHP_PORT');
const address = '127.0.0.1:' + phpPort;

function start(server) {
	prepareSample();
	const children = [];
	const stop = () => {
		process.off('exit', stop);
		for (const child of children) child.kill();
	};
	process.once('exit', stop);
	server.httpServer.once('close', stop);
	for (const args of [['-S', address, '-t', 'public', 'public/index.php'], ['cli/manager.php', 'worker']]) {
		// Filter only the HTTP server's routine connections. Leave the worker console intact.
		const stdio = args[0] === '-S' ? ['inherit', 'inherit', 'pipe'] : 'inherit';
		const child = spawn('php', args, { cwd: root, stdio, windowsHide: true });
		if (child.stderr) forwardServerLog(child.stderr);
		children.push(child);
		child.once('error', error => server.config.logger.error(error.message));
		child.once('exit', () => {
			if (!child.killed) {
				server.config.logger.error('Manager PHP stopped. Check PHP, SQLite and port ' + address);
				stop();
				server.httpServer.close();
			}
		});
	}
}

const local = {
	host: 'localhost', strictPort: true, cors: false,
	headers: {
		'Content-Security-Policy': "frame-ancestors 'none'; form-action 'self'; base-uri 'self'",
		'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store'
	},
	// Preserve the browser's Host so PHP can compare it with the request Origin.
	proxy: { '/api/': { target: 'http://' + address, changeOrigin: false } }
};

export default defineConfig({
	publicDir: false,
	plugins: [{ name: 'photo-manager-runtime', configureServer: start, configurePreviewServer: start }],
	server: { ...local, port: 5174, fs: { allow: ['.', '../../shared'] } },
	preview: { ...local, port: 4174 }
});
