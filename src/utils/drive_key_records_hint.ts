import { DriveKeyOutdatedError, DrivePasswordChangedError } from 'ardrive-core-js';

/**
 * What to do about a drive whose password change records (`drive-key` entities) the given password or drive
 * key doesn't open. Undefined for any other error.
 */
export function driveKeyRecordsHint(err: unknown): string | undefined {
	if (!(err instanceof DrivePasswordChangedError || err instanceof DriveKeyOutdatedError)) {
		return undefined;
	}
	if (err.unopenedTxIds.length === 0) {
		return undefined;
	}
	return [
		`Password change records that what you gave doesn't open: ${err.unopenedTxIds.join(' ')}`,
		`If you changed this drive's password, use the newest one. If you are sure these are not changes you made, or are changes that never finished, leave them out with:`,
		`  --ignore-drive-key-records ${err.unopenedTxIds.join(' ')}`,
		`Don't ignore a real change: what you write would be readable with the old password.`
	].join('\n');
}
