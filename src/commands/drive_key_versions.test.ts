import { expect } from 'chai';
import sinon from 'sinon';
import * as fs from 'fs';
import {
	ArDrive,
	ArFSDAO,
	deriveDriveKey,
	driveEncrypt,
	DriveKey,
	DriveSignatureType,
	GatewayAPI,
	GQLNodeInterface,
	JWKWallet,
	W
} from 'ardrive-core-js';
import { generateWalletSignatureV2 } from 'ardrive-core-js/lib/utils/crypto';
import { clearStretchedPasswordCache, stretchDrivePassword } from 'ardrive-core-js/lib/utils/drive_key_argon2id';
import { clearDriveKeyRingCache } from 'ardrive-core-js/lib/arfs/drive_key_ring_resolver';
import {
	DriveKeyVersion,
	ORIGINAL_DRIVE_KEY_ID,
	driveKeyVersionFromStretched,
	sealDriveKeyRecord
} from 'ardrive-core-js/lib/arfs/drive_key_versions';
import { CLICommand, CommandDescriptor } from '../CLICommand/cli_command';
import { ERROR_EXIT_CODE, SUCCESS_EXIT_CODE } from '../CLICommand/error_codes';

// Importing the real command module registers it with the commander program, as the CLI does.
import './rename_drive';
import './create_snapshot';

// A funds-free fixture wallet used by this repo's other suites. Nothing is posted: the gateway is
// stubbed, and every write below is stubbed before it would sign or send.
const WALLET_FILE = './test_wallet.json';
const wallet = new JWKWallet(JSON.parse(fs.readFileSync(WALLET_FILE, { encoding: 'utf8' })));

const OLD_PASSWORD = 'the password before the change';
const NEW_PASSWORD = 'the password after the change';
const DRIVE_ID = 'dddddddd-1111-4111-8111-dddddddddddd';
const ROOT_FOLDER_ID = 'dddddddd-2222-4222-8222-dddddddddddd';
const KEY_ID = '3f0e6c1a-8d2b-4f57-9a61-0c5d7e2b4a10';

/**
 * A drive whose password was changed in ArDrive web: created under the old password's key (the
 * original), renamed since under the new password's key, which a `drive-key` record names and
 * which holds the original.
 */
interface ChangedDrive {
	original: DriveKeyVersion;
	newest: DriveKeyVersion;
	first: GQLNodeInterface;
	latest: GQLNodeInterface;
	record: GQLNodeInterface;
	data: Map<string, Buffer>;
}

async function makeChangedDrive(owner: string): Promise<ChangedDrive> {
	const data = new Map<string, Buffer>();
	const original = new DriveKeyVersion(
		ORIGINAL_DRIVE_KEY_ID,
		(
			await deriveDriveKey({
				dataEncryptionKey: OLD_PASSWORD,
				driveId: DRIVE_ID,
				walletPrivateKey: JSON.stringify(wallet.getPrivateKey()),
				driveSignatureType: DriveSignatureType.v2
			})
		).keyData
	);
	const signature = await generateWalletSignatureV2(
		wallet.getPrivateKey(),
		Buffer.concat([Buffer.from('drive'), Buffer.from(DRIVE_ID.replace(/-/g, ''), 'hex')])
	);
	const newest = driveKeyVersionFromStretched({
		stretched: await stretchDrivePassword(NEW_PASSWORD, owner),
		walletSignature: signature,
		driveId: DRIVE_ID,
		keyId: KEY_ID
	});

	async function driveNode(id: string, name: string, key: DriveKeyVersion, height: number) {
		const sealed = await driveEncrypt(
			{ keyData: Buffer.from(key.bytes) } as DriveKey,
			Buffer.from(JSON.stringify({ name, rootFolderId: ROOT_FOLDER_ID }))
		);
		data.set(id, sealed.data);
		const tags: Record<string, string> = {
			'App-Name': 'ArDrive-Web',
			ArFS: '0.15',
			'Content-Type': 'application/octet-stream',
			'Drive-Id': DRIVE_ID,
			'Entity-Type': 'drive',
			'Unix-Time': `${1700000000 + height}`,
			'Drive-Privacy': 'private',
			'Drive-Auth-Mode': 'password',
			'Signature-Type': '2',
			Cipher: sealed.cipher,
			'Cipher-IV': sealed.cipherIV
		};
		if (key.id !== ORIGINAL_DRIVE_KEY_ID) {
			tags['Drive-Key-Id'] = key.id;
		}
		return ({
			id,
			owner: { address: owner },
			block: { height },
			tags: Object.entries(tags).map(([n, value]) => ({ name: n, value }))
		} as unknown) as GQLNodeInterface;
	}

	const first = await driveNode('first'.padEnd(43, '0'), 'Changed Drive', original, 100);
	const latest = await driveNode('latest'.padEnd(43, '0'), 'Changed Drive', newest, 200);
	const sealed = sealDriveKeyRecord({ driveId: DRIVE_ID, key: newest, earlier: [original] });
	const recordId = 'record'.padEnd(43, '0');
	data.set(recordId, Buffer.from(sealed.data));
	const record = ({
		id: recordId,
		owner: { address: owner },
		block: { height: 150 },
		tags: [
			{ name: 'Entity-Type', value: 'drive-key' },
			{ name: 'Drive-Id', value: DRIVE_ID },
			{ name: 'Drive-Key-Id', value: KEY_ID },
			{ name: 'Cipher', value: 'AES256-GCM' },
			{ name: 'Cipher-IV', value: Buffer.from(sealed.iv).toString('base64') }
		]
	} as unknown) as GQLNodeInterface;
	return { original, newest, first, latest, record, data };
}

/** Serves the drive from a stubbed gateway: its records, its first and newest metadata, their data. */
function stubGateway(drive: ChangedDrive): void {
	sinon.stub(GatewayAPI.prototype, 'gqlRequest').callsFake(async (query) => {
		const text = JSON.stringify(query);
		const nodes = text.includes('drive-signature')
			? []
			: text.includes('drive-key')
			? [drive.record]
			: [text.includes('HEIGHT_ASC') ? drive.first : drive.latest];
		return {
			edges: nodes.map((node) => ({ cursor: node.id, node })),
			pageInfo: { hasNextPage: false }
		} as never;
	});
	const getData = async (txId: unknown) => {
		const bytes = drive.data.get(`${txId}`);
		if (!bytes) {
			throw new Error(`No fixture data for ${txId}`);
		}
		return bytes;
	};
	sinon.stub(GatewayAPI.prototype, 'getTxData').callsFake(getData);
	sinon.stub(GatewayAPI.prototype, 'getTxDataBounded').callsFake(getData);
}

function command(name: string): CommandDescriptor {
	const descriptor = CLICommand.getAllCommandDescriptors().find((cmd) => cmd.name === name);
	if (!descriptor) {
		throw new Error(`'${name}' command was not registered`);
	}
	return descriptor;
}

const renameDrive = () => command('rename-drive');

function printed(stub: sinon.SinonStub): string {
	return stub
		.getCalls()
		.map((call) => call.args.join(' '))
		.join('\n');
}

describe('a drive whose password was changed in ArDrive web', function () {
	// Real RSA signatures and one Argon2id hash per password.
	this.timeout(60_000);

	let drive: ChangedDrive;

	before(async () => {
		drive = await makeChangedDrive(`${await wallet.getAddress()}`);
	});

	beforeEach(() => {
		clearStretchedPasswordCache();
		clearDriveKeyRingCache();
		stubGateway(drive);
	});

	afterEach(() => {
		sinon.restore();
	});

	it('rename-drive with the new password writes with the newest key', async () => {
		const renamePrivateDrive = sinon
			.stub(ArDrive.prototype, 'renamePrivateDrive')
			.resolves({ created: [], tips: [], fees: {} });
		const consoleLogStub = sinon.stub(console, 'log');

		const exitCode = await renameDrive().action.trigger({
			walletFile: WALLET_FILE,
			driveId: DRIVE_ID,
			driveName: 'Renamed',
			unsafeDrivePassword: NEW_PASSWORD
		});

		expect(exitCode, printed(consoleLogStub)).to.equal(SUCCESS_EXIT_CODE);
		const { driveKey } = renamePrivateDrive.firstCall.args[0] as { driveKey: DriveKey };
		expect(Buffer.from(driveKey.keyData).equals(Buffer.from(drive.newest.bytes))).to.be.true;
	});

	it('rename-drive with the old password is told the password changed, and writes nothing', async () => {
		const renamePrivateDrive = sinon.stub(ArDrive.prototype, 'renamePrivateDrive');
		const consoleErrorStub = sinon.stub(console, 'error');
		const consoleLogStub = sinon.stub(console, 'log');

		const exitCode = await renameDrive().action.trigger({
			walletFile: WALLET_FILE,
			driveId: DRIVE_ID,
			driveName: 'Renamed',
			unsafeDrivePassword: OLD_PASSWORD
		});

		const output = `${printed(consoleLogStub)}\n${printed(consoleErrorStub)}`;
		consoleErrorStub.restore();
		consoleLogStub.restore();
		expect(exitCode).to.equal(ERROR_EXIT_CODE);
		expect(output).to.include('DrivePasswordChangedError');
		expect(renamePrivateDrive.called).to.be.false;
	});

	it('rename-drive with the drive key from before the change is refused before anything is written', async () => {
		const write = sinon.stub(ArFSDAO.prototype, 'renamePrivateDrive').rejects(new Error('must not write'));
		const consoleErrorStub = sinon.stub(console, 'error');
		const consoleLogStub = sinon.stub(console, 'log');

		const exitCode = await renameDrive().action.trigger({
			walletFile: WALLET_FILE,
			driveId: DRIVE_ID,
			driveName: 'Renamed',
			driveKey: Buffer.from(drive.original.bytes).toString('base64')
		});

		const output = `${printed(consoleLogStub)}\n${printed(consoleErrorStub)}`;
		consoleErrorStub.restore();
		consoleLogStub.restore();
		expect(exitCode).to.equal(ERROR_EXIT_CODE);
		expect(output).to.include('DriveKeyOutdatedError');
		expect(write.called).to.be.false;
	});

	it('rename-drive with the old password is told which records it is missing, and how to leave them out', async () => {
		const consoleLogStub = sinon.stub(console, 'log');

		await renameDrive().action.trigger({
			walletFile: WALLET_FILE,
			driveId: DRIVE_ID,
			driveName: 'Renamed',
			unsafeDrivePassword: OLD_PASSWORD
		});

		const output = printed(consoleLogStub);
		consoleLogStub.restore();
		expect(output).to.include(`--ignore-drive-key-records ${drive.record.id}`);
	});
});

describe('a drive with a password change that never finished', function () {
	this.timeout(60_000);

	let drive: ChangedDrive;

	before(async () => {
		// Its record is on chain, but the drive was never written again under the new key
		const changed = await makeChangedDrive(`${await wallet.getAddress()}`);
		drive = { ...changed, latest: changed.first };
	});

	beforeEach(() => {
		clearStretchedPasswordCache();
		clearDriveKeyRingCache();
		stubGateway(drive);
	});

	afterEach(() => {
		sinon.restore();
	});

	async function rename(options: Record<string, unknown>) {
		const write = sinon
			.stub(ArFSDAO.prototype, 'renamePrivateDrive')
			.rejects(new Error('reached the write, which this test stops'));
		// Priced from the network otherwise, for a wallet with no balance
		sinon
			.stub(ArDrive.prototype, 'estimateAndAssertCostOfFolderUpload' as never)
			.resolves({ metaDataBaseReward: W(1) } as never);
		const consoleLogStub = sinon.stub(console, 'log');
		await renameDrive().action.trigger({
			walletFile: WALLET_FILE,
			driveId: DRIVE_ID,
			driveName: 'Renamed',
			...options
		});
		const output = printed(consoleLogStub);
		consoleLogStub.restore();
		return { write, output };
	}

	it('is refused without --ignore-drive-key-records', async () => {
		const { write, output } = await rename({ unsafeDrivePassword: OLD_PASSWORD });

		expect(output).to.include('DrivePasswordChangedError');
		expect(write.called).to.be.false;
	});

	it('is written with its own key when the record is left out, by password', async () => {
		const { write, output } = await rename({
			unsafeDrivePassword: OLD_PASSWORD,
			ignoreDriveKeyRecords: [drive.record.id]
		});

		expect(write.callCount, output).to.equal(1);
		const { driveKey } = write.firstCall.args[0] as { driveKey: DriveKey };
		expect(Buffer.from(driveKey.keyData).equals(Buffer.from(drive.original.bytes))).to.be.true;
	});

	it('is written with its own key when the record is left out, by drive key', async () => {
		const { write, output } = await rename({
			driveKey: Buffer.from(drive.original.bytes).toString('base64'),
			ignoreDriveKeyRecords: [drive.record.id]
		});

		expect(write.callCount, output).to.equal(1);
	});

	it('is still refused when a different record is named', async () => {
		const { write, output } = await rename({
			unsafeDrivePassword: OLD_PASSWORD,
			ignoreDriveKeyRecords: ['other'.padEnd(43, '0')]
		});

		expect(output).to.include('DrivePasswordChangedError');
		expect(write.called).to.be.false;
	});

	it('refuses something that is not a transaction ID', async () => {
		const { write, output } = await rename({
			unsafeDrivePassword: OLD_PASSWORD,
			ignoreDriveKeyRecords: ['not-a-transaction-id']
		});

		expect(output).to.include('Error');
		expect(output).not.to.include('DrivePasswordChangedError');
		expect(write.called).to.be.false;
	});

	describe('create-snapshot', () => {
		/** Runs it up to core's own check of the key a snapshot is sealed under. */
		async function snapshot(options: Record<string, unknown>) {
			sinon
				.stub(ArFSDAO.prototype, 'buildPrivateDriveState')
				.callsFake(async function (this: ArFSDAO, { driveId, driveKey, owner }) {
					await this.driveKeyForWriting(driveId, driveKey, owner);
					throw new Error('reached the build, which this test stops');
				});
			const consoleLogStub = sinon.stub(console, 'log');
			await command('create-snapshot').action.trigger({
				walletFile: WALLET_FILE,
				driveId: DRIVE_ID,
				dryRun: true,
				driveKey: Buffer.from(drive.original.bytes).toString('base64'),
				...options
			});
			const output = printed(consoleLogStub);
			consoleLogStub.restore();
			return output;
		}

		it('is refused without --ignore-drive-key-records', async () => {
			expect(await snapshot({})).to.include('DriveKeyOutdatedError');
		});

		it('is built when the record is left out', async () => {
			const output = await snapshot({ ignoreDriveKeyRecords: [drive.record.id] });

			expect(output).to.include('reached the build');
		});
	});
});
