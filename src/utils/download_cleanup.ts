import { removeDownloadsInProgress } from 'ardrive-core-js';

type CleanupProcess = Pick<NodeJS.Process, 'pid' | 'on' | 'once' | 'kill'>;

/**
 * Removes the temporary files (`.ardrive-<random>.download`) of downloads still being written when the
 * CLI is interrupted (Ctrl+C) or asked to stop. For a private file, that is decrypted data that hasn't
 * been checked yet. A process killed outright (SIGKILL) can't clean up.
 */
export function cleanUpDownloadsOnExit(cliProcess: CleanupProcess = process): void {
	// Also tries again for a file the system refused to remove when its download failed
	cliProcess.on('exit', () => removeDownloadsInProgress());

	for (const signal of ['SIGINT', 'SIGTERM'] as const) {
		cliProcess.once(signal, () => {
			removeDownloadsInProgress();
			// This listener is gone by now, so the signal ends the process as it would have without it:
			// a shell script running the CLI sees that it was interrupted, and stops too.
			cliProcess.kill(cliProcess.pid, signal);
		});
	}
}
