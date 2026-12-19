import { expect } from 'chai';
import { createServer, Server } from 'http';
import { AddressInfo } from 'net';
import { downloadFile } from './download_file';
import * as fs from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

describe('downloadFile function', () => {
	// A local server rather than a public gateway, so the test does not fail
	// whenever the gateway rate-limits or is slow.
	const body = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
	let server: Server;
	let baseUrl: string;

	before(async () => {
		server = createServer((req, res) => {
			if (req.url === '/valid') {
				res.writeHead(200, { 'content-type': 'image/jpeg', 'content-length': body.length });
				res.end(body);
			} else {
				res.writeHead(404);
				res.end();
			}
		});
		await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
		baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	});

	const destinationFileName = 'cat.jpg';
	// Its own folder: temp_folder.test.ts removes the shared one, at the same time when run in parallel
	const tempFolderPath = fs.mkdtempSync(join(tmpdir(), 'ardrive-cli-download-file-'));
	it('downloads a file into the provided folder when given a valid link', async () => {
		const { pathToFile, contentType } = await downloadFile(`${baseUrl}/valid`, tempFolderPath, destinationFileName);
		expect(fs.existsSync(pathToFile)).to.equal(true);
		expect(fs.readFileSync(pathToFile)).to.deep.equal(body);
		expect(contentType).to.equal('image/jpeg');
	});

	it('download throws when given an invalid link', async () => {
		let error;
		try {
			await downloadFile(`${baseUrl}/invalid`, tempFolderPath, destinationFileName);
		} catch (err) {
			error = err;
		}
		expect((error as Error)?.name).to.equal('Error');
		expect((error as Error)?.message).to.equal(
			`Failed to download file from remote path ${baseUrl}/invalid: Request failed with status code 404`
		);
	});

	it('leaves no file behind when the request fails', async () => {
		const name = 'never-written.jpg';
		await downloadFile(`${baseUrl}/invalid`, tempFolderPath, name).catch(() => undefined);
		expect(fs.existsSync(join(tempFolderPath, name))).to.equal(false);
	});

	after(async () => {
		fs.rmSync(tempFolderPath, { recursive: true, force: true });
		await new Promise((resolve) => server.close(resolve));
	});
});
