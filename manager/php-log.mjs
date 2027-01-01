import { createInterface } from 'node:readline';

// Only the built-in server's routine loopback connection messages are noisy.
const connection = /^\[[^\]]+\] 127\.0\.0\.1:\d+ (?:Accepted|Closing)$/;

export function forwardServerLog(input, output = process.stderr) {
	const lines = createInterface({ input, crlfDelay: Infinity });
	lines.on('line', line => {
		if (!connection.test(line)) output.write(line + '\n');
	});
	return lines;
}
