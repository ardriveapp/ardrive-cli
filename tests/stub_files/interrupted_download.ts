// Run by src/utils/download_cleanup.test.ts as a process of its own: starts a download that never
// finishes, into the folder given, and says so on stdout.
import { PassThrough } from 'stream';
import { join } from 'path';
import { ArFSPublicFile, ArFSPublicFileToDownload } from 'ardrive-core-js';
import { cleanUpDownloadsOnExit } from '../../src/utils/download_cleanup';

const [folder, cleanUp] = process.argv.slice(2);
if (cleanUp === 'clean-up') {
	cleanUpDownloadsOnExit();
}

const data = new PassThrough();
data.write('the first part');
void new ArFSPublicFileToDownload({} as ArFSPublicFile, data, join(folder, 'file.txt')).write();
setInterval(() => undefined, 1000);
setTimeout(() => process.stdout.write('downloading'), 100);
