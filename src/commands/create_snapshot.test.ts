import { expect } from 'chai';
import sinon from 'sinon';
import * as fs from 'fs';
import { CLICommand, CommandDescriptor } from '../CLICommand/cli_command';
import { ParametersHelper } from '../CLICommand/parameters_helper';
import { ERROR_EXIT_CODE, SUCCESS_EXIT_CODE } from '../CLICommand/error_codes';
import {
	ADDR,
	ArDrive,
	ArFSDAO,
	DriveStateChain,
	DriveStateLocator,
	GQLNodeInterface,
	JWKWallet,
	readDriveState,
	WalletDAO,
	Winston
} from 'ardrive-core-js';
import { ARDataPriceNetworkEstimator } from 'ardrive-core-js/lib/pricing/ar_data_price_network_estimator';
import { Turbo } from 'ardrive-core-js/lib/arfs/turbo';

// Importing the real command module registers 'create-snapshot' (with the actual commander program
// singleton) as a side effect -- mirrors how the CLI itself discovers commands via `./commands`.
import './create_snapshot';

const DRIVE_ID = 'bc9af866-6421-40f1-ac89-202bddb5c487';
const ROOT_FOLDER_ID = 'bc9af866-0000-40f1-ac89-202bddb5c487';
const FILE_ID = 'bc9af866-1111-40f1-ac89-202bddb5c487';

// A long-established, funds-free test fixture already used by this repo's other test suites to
// exercise REAL wallet signing offline: this command signs a real transaction or data item
// locally, which is what these tests assert against. Nothing is ever posted.
const testWallet = new JWKWallet(JSON.parse(fs.readFileSync('./test_wallet.json', { encoding: 'utf8' })));

function getCreateSnapshotDescriptor(): CommandDescriptor {
	const descriptor = CLICommand.getAllCommandDescriptors().find((cmd) => cmd.name === 'create-snapshot');
	if (!descriptor) {
		throw new Error(`'create-snapshot' command was not registered`);
	}
	return descriptor;
}

/** A 43-character ID that survives a trip through a bundle header's 32 bytes. */
const canonicalId = (seed: string) => {
	const bytes = Buffer.alloc(32);
	Buffer.from(seed).copy(bytes);
	return bytes.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

const DATA_ID = canonicalId('data-tx');

const littleEndian32 = (value: number) => {
	const out = Buffer.alloc(32);
	out.writeUInt32LE(value, 0);
	return out;
};

/**
 * A gateway that has one bundle holding every item except those in [missing]: GraphQL does not index them,
 * as for an item not found yet. Nothing here touches the network.
 */
function stubGateway(ids: string[], missing: string[] = []): DriveStateLocator['transport'] {
	const bundle = canonicalId('the-bundle');
	const inBundle = ids.filter((id) => !missing.includes(id));
	const header = Buffer.concat([
		littleEndian32(inBundle.length),
		...inBundle.map((id) => Buffer.concat([littleEndian32(100), Buffer.from(id, 'base64url')]))
	]);
	return {
		bundledIn: async (asked) => new Map(asked.filter((id) => inBundle.includes(id)).map((id) => [id, bundle])),
		readRange: async (id, start, end) =>
			id === bundle ? new Uint8Array(header.subarray(start, end + 1)) : undefined,
		arioOffsets: async (id) =>
			id === bundle
				? { rootTxId: canonicalId('the-root'), rootDataOffset: 5000, dataArweaveStartOffset: 900000 }
				: undefined,
		txOffset: async () => undefined
	};
}

/**
 * Stubs the chain the producer reads with a small public drive: the drive, its
 * root folder and one file. With `withoutDrive`, the drive entity is missing.
 */
function stubDriveHistory(owner: string, { withoutDrive = false, unlocated = [] as string[], aborted = false } = {}) {
	let n = 0;
	const node = (type: string, unixTime: number, tags: Record<string, string>, json: Record<string, unknown>) => ({
		node: ({
			id: canonicalId(`history-${n++}`),
			owner: { address: owner },
			block: { height: 100 + n },
			tags: Object.entries({
				ArFS: '0.15',
				'Entity-Type': type,
				'Drive-Id': DRIVE_ID,
				'Unix-Time': `${unixTime}`,
				...tags
			}).map(([name, value]) => ({ name, value }))
		} as unknown) as GQLNodeInterface,
		json
	});
	const drive = node(
		'drive',
		1700000000,
		{ 'Drive-Privacy': 'public' },
		{ name: 'My Drive', rootFolderId: ROOT_FOLDER_ID }
	);
	const others = [
		node('folder', 1700000001, { 'Folder-Id': ROOT_FOLDER_ID }, { name: 'My Drive' }),
		node(
			'file',
			1700000002,
			{ 'File-Id': FILE_ID, 'Parent-Folder-Id': ROOT_FOLDER_ID },
			{ name: 'hello.txt', size: 5, dataTxId: DATA_ID, dataContentType: 'text/plain' }
		)
	];
	const byId = new Map([drive, ...others].map((h) => [h.node.id, h.json]));
	const chain: DriveStateChain = {
		currentHeight: async () => 2_000_000,
		driveNodes: async () => (withoutDrive ? [] : [drive.node]),
		folderAndFileNodes: async () => others.map((h) => h.node),
		metadata: async (nd) => byId.get(nd.id)!,
		minedTxIds: async (ids) => new Set(ids)
	};
	sinon
		.stub((ArFSDAO.prototype as unknown) as { driveStateChain: () => DriveStateChain }, 'driveStateChain')
		.returns(chain);

	// The ids the build asks to locate: each item's metadata, and the file's data. Never the real gateway.
	const metadataIds = [drive, ...others].map((h) => h.node.id);
	const controller = new AbortController();
	if (aborted) {
		controller.abort();
	}
	const locatorStub = sinon
		.stub((ArFSDAO.prototype as unknown) as { driveStateLocator: () => DriveStateLocator }, 'driveStateLocator')
		.callsFake(function (this: unknown, options?: unknown) {
			const given = (options ?? {}) as Partial<DriveStateLocator>;
			return {
				...given,
				transport: stubGateway([...metadataIds, DATA_ID], unlocated.length ? unlocated : []),
				signal: aborted ? controller.signal : given.signal,
				retryDelayMs: 0
			};
		} as never);
	return { metadataIds, locatorStub };
}

function printed(consoleLogStub: sinon.SinonStub): string {
	return consoleLogStub
		.getCalls()
		.map((call) => call.args[0])
		.join('\n');
}

function tagsOf(transaction: { tags: { get: (f: string, o: unknown) => string }[] }) {
	return transaction.tags.map((tag) => ({
		name: tag.get('name', { decode: true, string: true }),
		value: tag.get('value', { decode: true, string: true })
	}));
}

describe('create-snapshot command', () => {
	let owner: string;

	before(async () => {
		owner = `${await testWallet.getAddress()}`;
	});

	beforeEach(() => {
		sinon.stub(ParametersHelper.prototype, 'getRequiredWallet').resolves(testWallet);
		sinon.stub(ArDrive.prototype, 'getOwnerForDriveId').callsFake(async () => ADDR(owner));
		sinon.stub(ArFSDAO.prototype, 'isPublicDrive').resolves(true);
	});

	afterEach(() => {
		sinon.restore();
	});

	it('is discoverable via the command registry with the expected params', () => {
		const parameterNames = getCreateSnapshotDescriptor().parameters.map((param) =>
			typeof param === 'string' ? param : param.name
		);

		expect(parameterNames).to.include.members([
			'driveId',
			'driveKey',
			'private',
			'unsafeDrivePassword',
			'boost',
			'dryRun',
			'walletFile',
			'seedPhrase',
			'gateway',
			'turbo',
			'turboUrl'
		]);
	});

	describe('the AR (layer 1) path', () => {
		beforeEach(() => {
			sinon.stub(WalletDAO.prototype, 'walletHasBalance').resolves(true);
			sinon
				.stub(ARDataPriceNetworkEstimator.prototype, 'getBaseWinstonPriceForByteCount')
				.resolves(new Winston('100'));
		});

		it('posts a drive state entity that a reader opens to the drive it was built from', async () => {
			stubDriveHistory(owner);
			const send = sinon.stub(ArFSDAO.prototype, 'sendTransactionsAsChunks').resolves();
			const consoleLogStub = sinon.stub(console, 'log');

			const exitCode = await getCreateSnapshotDescriptor().action.trigger({ driveId: DRIVE_ID });

			expect(exitCode).to.equal(SUCCESS_EXIT_CODE);
			expect(send.calledOnce).to.be.true;
			const [[transaction]] = send.firstCall.args;
			const tags = tagsOf(transaction as never);
			const tag = (name: string) => tags.find((t) => t.name === name)?.value;

			expect(tag('Entity-Type')).to.equal('drive-state');
			expect(tag('Drive-Id')).to.equal(DRIVE_ID);
			expect(tag('ArFS')).to.equal('0.15');
			expect(tag('App-Name')).to.equal('ArDrive-CLI');
			expect(tag('Content-Type')).to.equal('application/octet-stream');
			expect(tag('Block-End')).to.equal('2000000');
			expect(tag('Entity-Count')).to.equal('3');
			expect(tags.map((t) => t.name)).not.to.include('Content-Encoding');
			expect(tags.map((t) => t.name)).not.to.include('Cipher');

			const contents = await readDriveState(
				{
					txId: transaction.id,
					ownerAddress: owner,
					tags: Object.fromEntries(tags.map((t) => [t.name, t.value]))
				},
				Buffer.from(transaction.data),
				{ expectedOwnerAddress: owner, protection: { kind: 'public' } }
			);
			expect(contents.files.map((f) => f.name)).to.deep.equal(['hello.txt']);
			expect(contents.producer).to.match(/^ArDrive-CLI\//);

			expect(printed(consoleLogStub)).to.include('"transport": "arweave"');
			expect(printed(consoleLogStub)).to.include('"posted": true');
		});

		it('--dry-run signs locally, needs no balance, and posts nothing', async () => {
			stubDriveHistory(owner);
			const send = sinon.stub(ArFSDAO.prototype, 'sendTransactionsAsChunks').resolves();
			const consoleLogStub = sinon.stub(console, 'log');

			const exitCode = await getCreateSnapshotDescriptor().action.trigger({ driveId: DRIVE_ID, dryRun: true });

			expect(exitCode).to.equal(SUCCESS_EXIT_CODE);
			expect(send.called).to.be.false;
			expect((WalletDAO.prototype.walletHasBalance as sinon.SinonStub).called).to.be.false;
			expect(printed(consoleLogStub)).to.include('"posted": false');
			expect(printed(consoleLogStub)).to.match(/"txId": "[\w-]{43}"/);
		});

		it('refuses to post when the wallet balance cannot cover the estimated cost', async () => {
			stubDriveHistory(owner);
			(WalletDAO.prototype.walletHasBalance as sinon.SinonStub).resolves(false);
			const send = sinon.stub(ArFSDAO.prototype, 'sendTransactionsAsChunks').resolves();
			const consoleLogStub = sinon.stub(console, 'log');

			const exitCode = await getCreateSnapshotDescriptor().action.trigger({ driveId: DRIVE_ID });

			expect(exitCode).to.equal(ERROR_EXIT_CODE);
			expect(send.called).to.be.false;
			expect(consoleLogStub.calledWithMatch(sinon.match(/Insufficient wallet balance/))).to.be.true;
		});

		it("records where the drive's items live, and says how many are located", async () => {
			const { locatorStub } = stubDriveHistory(owner);
			const send = sinon.stub(ArFSDAO.prototype, 'sendTransactionsAsChunks').resolves();
			const consoleLogStub = sinon.stub(console, 'log');

			const exitCode = await getCreateSnapshotDescriptor().action.trigger({ driveId: DRIVE_ID });

			expect(exitCode).to.equal(SUCCESS_EXIT_CODE);
			// Ctrl-C and progress are wired to the build
			const [given] = (locatorStub.firstCall.args as unknown) as [Partial<DriveStateLocator>];
			expect(given.signal).to.be.instanceOf(AbortSignal);
			expect(given.onProgress).to.be.a('function');
			const [[transaction]] = send.firstCall.args;
			const tags = tagsOf(transaction as never);
			expect(tags.find((t) => t.name === 'State-Version')?.value).to.equal('0.3');
			const contents = await readDriveState(
				{
					txId: transaction.id,
					ownerAddress: owner,
					tags: Object.fromEntries(tags.map((t) => [t.name, t.value]))
				},
				Buffer.from(transaction.data),
				{ expectedOwnerAddress: owner, protection: { kind: 'public' } }
			);
			// The drive, its root folder, the file's metadata and the file's data
			expect(contents.itemLocations).to.have.length(4);
			expect(contents.itemLocations.every((l) => l.verified && l.rootOffset >= 5000)).to.be.true;
			expect(printed(consoleLogStub)).to.include('"itemsLocated": 4');
			expect(printed(consoleLogStub)).to.include('"itemsNotLocated": 0');
		});

		it('still posts, and says so, when some items are not located yet', async () => {
			stubDriveHistory(owner, { unlocated: [canonicalId('history-2')] });
			const send = sinon.stub(ArFSDAO.prototype, 'sendTransactionsAsChunks').resolves();
			const consoleLogStub = sinon.stub(console, 'log');
			const consoleErrorStub = sinon.stub(console, 'error');

			const exitCode = await getCreateSnapshotDescriptor().action.trigger({ driveId: DRIVE_ID });

			expect(exitCode).to.equal(SUCCESS_EXIT_CODE);
			expect(send.calledOnce).to.be.true;
			expect(printed(consoleLogStub)).to.include('"itemsNotLocated": 1');
			expect(consoleErrorStub.calledWithMatch(sinon.match(/1 of 4 items are not located yet/))).to.be.true;
		});

		it('stops without posting when it is interrupted while locating items', async () => {
			stubDriveHistory(owner, { aborted: true });
			const send = sinon.stub(ArFSDAO.prototype, 'sendTransactionsAsChunks').resolves();
			const consoleLogStub = sinon.stub(console, 'log');

			const exitCode = await getCreateSnapshotDescriptor().action.trigger({ driveId: DRIVE_ID });

			expect(exitCode).to.equal(ERROR_EXIT_CODE);
			expect(send.called).to.be.false;
			expect(consoleLogStub.calledWithMatch(sinon.match(/Stopped while locating the drive's items/))).to.be.true;
		});

		it('refuses a drive the wallet does not own, before reading its history', async () => {
			(ArDrive.prototype.getOwnerForDriveId as sinon.SinonStub).callsFake(async () => ADDR('s'.repeat(43)));
			const build = sinon.stub(ArFSDAO.prototype, 'buildPublicDriveState');
			const consoleLogStub = sinon.stub(console, 'log');

			const exitCode = await getCreateSnapshotDescriptor().action.trigger({ driveId: DRIVE_ID });

			expect(exitCode).to.equal(ERROR_EXIT_CODE);
			expect(build.called).to.be.false;
			expect(consoleLogStub.calledWithMatch(sinon.match(/only its owner can create a snapshot/))).to.be.true;
		});

		it('says a private drive needs --private, before reading its history', async () => {
			(ArFSDAO.prototype.isPublicDrive as sinon.SinonStub).resolves(false);
			const build = sinon.stub(ArFSDAO.prototype, 'buildPublicDriveState');
			const consoleLogStub = sinon.stub(console, 'log');

			const exitCode = await getCreateSnapshotDescriptor().action.trigger({ driveId: DRIVE_ID });

			expect(exitCode).to.equal(ERROR_EXIT_CODE);
			expect(build.called).to.be.false;
			expect(consoleLogStub.calledWithMatch(sinon.match(/is private\. Pass --private/))).to.be.true;
		});

		it('says a public drive needs no drive key, before asking for one', async () => {
			const build = sinon.stub(ArFSDAO.prototype, 'buildPrivateDriveState');
			const driveKey = sinon.stub(ParametersHelper.prototype, 'getDriveKey');
			const consoleLogStub = sinon.stub(console, 'log');

			const exitCode = await getCreateSnapshotDescriptor().action.trigger({
				driveId: DRIVE_ID,
				driveKey: Buffer.alloc(32).toString('base64')
			});

			expect(exitCode).to.equal(ERROR_EXIT_CODE);
			expect(build.called).to.be.false;
			expect(driveKey.called).to.be.false;
			expect(consoleLogStub.calledWithMatch(sinon.match(/is public\. Leave out --private/))).to.be.true;
		});

		it('says why when the drive cannot be published as it stands', async () => {
			stubDriveHistory(owner, { withoutDrive: true });
			const send = sinon.stub(ArFSDAO.prototype, 'sendTransactionsAsChunks').resolves();
			const consoleLogStub = sinon.stub(console, 'log');

			const exitCode = await getCreateSnapshotDescriptor().action.trigger({ driveId: DRIVE_ID });

			expect(exitCode).to.equal(ERROR_EXIT_CODE);
			expect(send.called).to.be.false;
			expect(consoleLogStub.calledWithMatch(sinon.match(/Cannot create a snapshot of drive .* \(no-drive\)/))).to
				.be.true;
		});

		it('errors cleanly when --drive-id is not a valid entity ID', async () => {
			const consoleLogStub = sinon.stub(console, 'log');

			const exitCode = await getCreateSnapshotDescriptor().action.trigger({ driveId: 'not-a-drive-id' });

			expect(exitCode).to.equal(ERROR_EXIT_CODE);
			expect(consoleLogStub.calledWithMatch(sinon.match(/Invalid entity ID/))).to.be.true;
		});
	});

	describe('the --turbo path', () => {
		it('sends a drive state data item to Turbo', async () => {
			stubDriveHistory(owner);
			const sendDataItem = sinon.stub(Turbo.prototype, 'sendDataItem').resolves({
				id: 'turbo-response-id',
				owner: 'owner',
				dataCaches: [],
				fastFinalityIndexes: [],
				winc: '0'
			});
			const consoleLogStub = sinon.stub(console, 'log');

			const exitCode = await getCreateSnapshotDescriptor().action.trigger({ driveId: DRIVE_ID, turbo: true });

			expect(exitCode).to.equal(SUCCESS_EXIT_CODE);
			expect(sendDataItem.calledOnce).to.be.true;
			const [dataItem] = sendDataItem.firstCall.args;
			const tag = (name: string) => dataItem.tags.find((t: { name: string }) => t.name === name)?.value;
			expect(tag('Entity-Type')).to.equal('drive-state');
			expect(tag('State-Version')).to.equal('0.3');
			expect(printed(consoleLogStub)).to.include('"transport": "turbo"');
		});

		it('--dry-run sends nothing to Turbo', async () => {
			stubDriveHistory(owner);
			const sendDataItem = sinon.stub(Turbo.prototype, 'sendDataItem').resolves();
			const consoleLogStub = sinon.stub(console, 'log');

			const exitCode = await getCreateSnapshotDescriptor().action.trigger({
				driveId: DRIVE_ID,
				turbo: true,
				dryRun: true
			});

			expect(exitCode).to.equal(SUCCESS_EXIT_CODE);
			expect(sendDataItem.called).to.be.false;
			expect(printed(consoleLogStub)).to.include('"dryRun": true');
		});
	});
});
