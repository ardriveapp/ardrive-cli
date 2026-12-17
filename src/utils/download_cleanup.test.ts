import { expect } from 'chai';
import { spawn } from 'child_process';
import { mkdtempSync, readdirSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

/** Interrupts a process mid-download, and returns how it ended and what it left in its folder. */
async function interrupt(
	signal: NodeJS.Signals,
	mode: 'clean-up' | 'no-clean-up'
): Promise<{ endedBy: NodeJS.Signals | null; during: string[]; left: string[] }> {
	const folder = mkdtempSync(join(tmpdir(), 'ardrive-cli-download-'));
	try {
		const child = spawn(
			process.execPath,
			[
				'--no-experimental-strip-types',
				'-r',
				'ts-node/register/transpile-only',
				'tests/stub_files/interrupted_download.ts',
				folder,
				mode
			],
			{ stdio: ['ignore', 'pipe', 'inherit'] }
		);
		const ended = new Promise<NodeJS.Signals | null>((resolve) => child.once('exit', (_code, by) => resolve(by)));
		await Promise.race([new Promise((resolve) => child.stdout.once('data', resolve)), ended]);
		const during = readdirSync(folder);
		child.kill(signal);
		const endedBy = await ended;
		return { endedBy, during, left: readdirSync(folder) };
	} finally {
		rmSync(folder, { recursive: true, force: true });
	}
}

describe('cleanUpDownloadsOnExit', function () {
	this.timeout(120_000);

	before(function () {
		// On Windows a signal from another process ends it at once, whatever it listens for
		if (process.platform === 'win32') {
			this.skip();
		}
	});

	for (const signal of ['SIGINT', 'SIGTERM'] as const) {
		it(`removes the unfinished file on ${signal}, and still ends by that signal`, async () => {
			const { endedBy, during, left } = await interrupt(signal, 'clean-up');

			expect(during).to.have.length(1);
			expect(during[0]).to.match(/^\.ardrive-.*\.download$/);
			expect(left).to.deep.equal([]);
			expect(endedBy).to.equal(signal);
		});
	}

	it('leaves the unfinished file without it', async () => {
		const { left } = await interrupt('SIGINT', 'no-clean-up');

		expect(left).to.have.length(1);
	});
});
