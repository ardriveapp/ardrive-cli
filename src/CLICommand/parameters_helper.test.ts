import { expect } from 'chai';
import { Command } from 'commander';
import { ActionReturnType, CliApiObject, ParsedParameters } from './cli';
import { CLICommand, CommandDescriptor } from './cli_command';
import { Parameter, ParameterName } from './parameter';
import {
	arrayParameter,
	arrayParameterName,
	baseArgv,
	booleanParameter,
	booleanParameterName,
	requiredParameter,
	requiredParameterName,
	singleValueParameter,
	singleValueParameterName,
	testCommandName
} from './test_constants';
import { ParametersHelper } from './parameters_helper';
import {
	AddressParameter,
	DriveKeyParameter,
	UnsafeDrivePasswordParameter,
	SeedPhraseParameter,
	WalletFileParameter,
	MaxDepthParameter,
	AllParameter,
	GatewayParameter,
	DryRunParameter,
	MetaDataFileParameter,
	MetaDataGqlTagsParameter,
	MetadataJsonParameter,
	IPFSParameter,
	DataGqlTagsParameter
} from '../parameter_declarations';
import '../parameter_declarations';
import { CLIAction } from './action';
import { SUCCESS_EXIT_CODE } from './error_codes';
import { ArweaveAddress, EID, DriveSignatureType, ArDrive, VersionedDriveKey } from 'ardrive-core-js';
import sinon from 'sinon';

const expectedArweaveAddress = new ArweaveAddress('P8aFJizMVBl7HeoRAz2i1dNYkG_KoN7oB9tZpIw6lo4');

const dummyActionHandler = () => Promise.resolve(SUCCESS_EXIT_CODE);

// Create a mock ArDrive instance
const mockArDrive = {
	getDriveSignatureInfo: sinon.stub().resolves({
		driveSignatureType: DriveSignatureType.v1
	})
};

/**
 * @name declareCommandWithParams
 * @param program
 * @param parameters
 * @param action  - default is set for testing propuses
 * @returns {void}
 */
function declareCommandWithParams(
	program: CliApiObject,
	parameters: ParameterName[],
	action?: (options: ParsedParameters) => Promise<ActionReturnType>
): CLICommand {
	const command: CommandDescriptor = {
		name: testCommandName,
		parameters,
		action: new CLIAction(action || dummyActionHandler)
	};
	program.name('ardrive');
	program.addHelpCommand(true);
	program.usage('[command] [command-specific options]');
	// Override the commander's default exit (process.exit()) to avoid abruptly interrupting the script execution
	program.exitOverride();
	return new CLICommand(command, program);
}

describe('ParametersHelper class', () => {
	let program: CliApiObject;

	beforeEach(() => {
		program = new Command() as CliApiObject;
	});

	describe('getParameterValue function', () => {
		it('Actually reads the value from argv', () => {
			Parameter.declare(singleValueParameter);
			const cmd = declareCommandWithParams(program, [singleValueParameterName]);
			CLICommand.parse(program, [...baseArgv, testCommandName, '--single-value-parameter', '1234567890']);
			return cmd.action.then((options) => {
				const parameters = new ParametersHelper(options);
				return expect(parameters.getParameterValue(singleValueParameterName)).to.not.be.undefined;
			});
		});

		it('Boolean parameter false', () => {
			Parameter.declare(booleanParameter);
			const cmd = declareCommandWithParams(program, [booleanParameterName]);
			CLICommand.parse(program, [...baseArgv, testCommandName]);
			return cmd.action.then((options) => {
				const parameters = new ParametersHelper(options);
				return expect(!!parameters.getParameterValue(booleanParameterName)).to.be.false;
			});
		});

		it('Boolean parameter true', () => {
			Parameter.declare(booleanParameter);
			const cmd = declareCommandWithParams(program, [booleanParameterName]);
			CLICommand.parse(program, [...baseArgv, testCommandName, '--boolean-parameter']);
			return cmd.action.then((options) => {
				const parameters = new ParametersHelper(options);
				return expect(parameters.getParameterValue(booleanParameterName)).to.be.true;
			});
		});

		it('Array parameter', () => {
			const colorsArray = ['red', 'green', 'blue'];
			Parameter.declare(arrayParameter);
			const cmd = declareCommandWithParams(program, [arrayParameterName]);
			CLICommand.parse(program, [...baseArgv, testCommandName, '--array-parameter', ...colorsArray]);
			return cmd.action.then((options) => {
				const parameters = new ParametersHelper(options);
				return expect(parameters.getParameterValue<string[]>(arrayParameterName)).to.deep.equal(colorsArray);
			});
		});

		it('Calls the provided value mapping function', () => {
			Parameter.declare(singleValueParameter);
			const cmd = declareCommandWithParams(program, [singleValueParameterName]);
			CLICommand.parse(program, [...baseArgv, testCommandName, '--single-value-parameter', '1234567890']);
			return cmd.action.then((options) => {
				const parameters = new ParametersHelper(options);
				return expect(parameters.getParameterValue(singleValueParameterName, Number)).to.equal(1234567890);
			});
		});
	});

	describe('getRequiredParameterValue function', () => {
		it('Actually reads the value from argv', () => {
			Parameter.declare(singleValueParameter);
			const cmd = declareCommandWithParams(program, [singleValueParameterName]);
			CLICommand.parse(program, [...baseArgv, testCommandName, '--single-value-parameter', '1234567890']);
			return cmd.action.then((options) => {
				const parameters = new ParametersHelper(options);
				return expect(parameters.getRequiredParameterValue(singleValueParameterName)).to.not.be.undefined;
			});
		});

		it('Boolean parameter true', () => {
			Parameter.declare(booleanParameter);
			const cmd = declareCommandWithParams(program, [booleanParameterName]);
			CLICommand.parse(program, [...baseArgv, testCommandName, '--boolean-parameter']);
			return cmd.action.then((options) => {
				const parameters = new ParametersHelper(options);
				return expect(parameters.getRequiredParameterValue(booleanParameterName)).to.be.true;
			});
		});

		it('Array parameter', () => {
			const colorsArray = ['red', 'green', 'blue'];
			Parameter.declare(arrayParameter);
			const cmd = declareCommandWithParams(program, [arrayParameterName]);
			CLICommand.parse(program, [...baseArgv, testCommandName, '--array-parameter', ...colorsArray]);
			return cmd.action.then((options) => {
				const parameters = new ParametersHelper(options);
				return expect(parameters.getRequiredParameterValue<string[]>(arrayParameterName)).to.deep.equal(
					colorsArray
				);
			});
		});

		it('Calls the provided value mapping function', () => {
			Parameter.declare(singleValueParameter);
			const cmd = declareCommandWithParams(program, [singleValueParameterName]);
			CLICommand.parse(program, [...baseArgv, testCommandName, '--single-value-parameter', '1234567890']);
			return cmd.action.then((options) => {
				const parameters = new ParametersHelper(options);
				return expect(parameters.getRequiredParameterValue(singleValueParameterName, Number)).to.equal(
					1234567890
				);
			});
		});

		it('throws an exception when option is missing', () => {
			Parameter.declare(booleanParameter);
			const cmd = declareCommandWithParams(program, [booleanParameterName]);
			CLICommand.parse(program, [...baseArgv, testCommandName]);
			return cmd.action.then((options) => {
				const parameters = new ParametersHelper(options);
				return expect(() => parameters.getRequiredParameterValue(booleanParameterName)).to.throw;
			});
		});
	});

	it('Required parameter throws if missing', () => {
		Parameter.declare(requiredParameter);
		declareCommandWithParams(program, [requiredParameterName]);
		expect(() => CLICommand.parse(program, [...baseArgv, testCommandName])).to.throw();
	});

	describe('getIsPrivate method', () => {
		it('returns false when none of --unsafe-drive-password, --drive-key, -p, or -k are provided', () => {
			const cmd = declareCommandWithParams(program, []);
			CLICommand.parse(program, [...baseArgv, testCommandName]);
			return cmd.action.then((options) => {
				const parameters = new ParametersHelper(options);
				return parameters.getIsPrivate().then((isPrivate) => expect(isPrivate).to.be.false);
			});
		});

		it('returns true when --unsafe-drive-password is provided', () => {
			const cmd = declareCommandWithParams(program, [UnsafeDrivePasswordParameter]);
			CLICommand.parse(program, [...baseArgv, testCommandName, '--unsafe-drive-password', 'pw']);
			return cmd.action.then((options) => {
				const parameters = new ParametersHelper(options);
				return parameters.getIsPrivate().then((isPrivate) => expect(isPrivate).to.be.true);
			});
		});

		it('returns true when -p is provided', () => {
			const cmd = declareCommandWithParams(program, [UnsafeDrivePasswordParameter]);
			CLICommand.parse(program, [...baseArgv, testCommandName, '-p', 'pw']);
			return cmd.action.then((options) => {
				const parameters = new ParametersHelper(options);
				return parameters.getIsPrivate().then((isPrivate) => expect(isPrivate).to.be.true);
			});
		});

		it('returns true when --drive-key is provided', () => {
			const cmd = declareCommandWithParams(program, [DriveKeyParameter]);
			CLICommand.parse(program, [...baseArgv, testCommandName, '--drive-key', 'key']);
			return cmd.action.then((options) => {
				const parameters = new ParametersHelper(options);
				return parameters.getIsPrivate().then((isPrivate) => expect(isPrivate).to.be.true);
			});
		});

		it('returns true when -k is provided', () => {
			const cmd = declareCommandWithParams(program, [DriveKeyParameter]);
			CLICommand.parse(program, [...baseArgv, testCommandName, '-k', 'key']);
			return cmd.action.then((options) => {
				const parameters = new ParametersHelper(options);
				return parameters.getIsPrivate().then((isPrivate) => expect(isPrivate).to.be.true);
			});
		});
	});

	describe('getRequiredWallet method', () => {
		it('returns a wallet when a valid --wallet-file is provided', () => {
			const cmd = declareCommandWithParams(program, [WalletFileParameter]);
			CLICommand.parse(program, [...baseArgv, testCommandName, '--wallet-file', './test_wallet.json']);
			return cmd.action.then((options) => {
				const parameters = new ParametersHelper(options);
				return parameters.getRequiredWallet();
			});
		});

		it('returns a wallet when a valid --w file is provided', () => {
			const cmd = declareCommandWithParams(program, [WalletFileParameter]);
			CLICommand.parse(program, [...baseArgv, testCommandName, '-w', './test_wallet.json']);
			return cmd.action.then((options) => {
				const parameters = new ParametersHelper(options);
				return parameters.getRequiredWallet();
			});
		});

		it('returns a wallet when a valid --seed-phrase option is provided', function () {
			// FIXME: it takes too long
			this.timeout(120_000);
			const cmd = declareCommandWithParams(program, [SeedPhraseParameter]);
			CLICommand.parse(program, [
				...baseArgv,
				testCommandName,
				'--seed-phrase',
				'alcohol wisdom allow used april recycle exhibit parent music field cabbage treat'
			]);
			return cmd.action.then((options) => {
				const parameters = new ParametersHelper(options);
				return parameters.getRequiredWallet();
			});
		});

		// Note: Redundant prolonged seed-phrase tests are commented out to save testing time

		// it('returns a wallet when a valid -s option is provided', () => {
		// 	declareCommandWithParams(program, [SeedPhraseParameter], async (options) => {
		// 		const parameters = new ParametersHelper(options);
		// 		expect(await parameters.getRequiredWallet()).to.not.be.null;
		// 	});
		// 	CLICommand.parse(program, [
		// 		...baseArgv,
		// 		testCommandName,
		// 		'-s',
		// 		'alcohol wisdom allow used april recycle exhibit parent music field cabbage treat'
		// 	]);
		// });

		it('throws when none of --wallet-file, -w, --seed-phrase, or -s option are provided', () => {
			const cmd = declareCommandWithParams(program, []);
			CLICommand.parse(program, [...baseArgv, testCommandName]);
			return cmd.action.then((options) => {
				const parameters = new ParametersHelper(options);
				return parameters
					.getRequiredWallet()
					.catch(() => null)
					.then((wallet) => expect(wallet).to.be.null);
			});
		});
	});

	describe('getOptionalWallet method', () => {
		it('returns a wallet when a valid --wallet-file is provided', () => {
			const cmd = declareCommandWithParams(program, [WalletFileParameter]);
			CLICommand.parse(program, [...baseArgv, testCommandName, '--wallet-file', './test_wallet.json']);
			return cmd.action.then((options) => {
				const parameters = new ParametersHelper(options);
				return parameters.getOptionalWallet();
			});
		});

		it('returns a wallet when a valid --w file is provided', () => {
			const cmd = declareCommandWithParams(program, [WalletFileParameter]);
			CLICommand.parse(program, [...baseArgv, testCommandName, '-w', './test_wallet.json']);
			return cmd.action.then((options) => {
				const parameters = new ParametersHelper(options);
				return parameters.getOptionalWallet();
			});
		});

		// Note: Redundant prolonged seed-phrase tests are commented out to save testing time

		// it('returns a wallet when a valid --seed-phrase option is provided', () => {
		// 	declareCommandWithParams(program, [SeedPhraseParameter], async (options) => {
		// 		const parameters = new ParametersHelper(options);
		// 		expect(await parameters.getOptionalWallet()).to.not.be.null;
		// 	});
		// 	CLICommand.parse(program, [
		// 		...baseArgv,
		// 		testCommandName,
		// 		'--seed-phrase',
		// 		'alcohol wisdom allow used april recycle exhibit parent music field cabbage treat'
		// 	]);
		// });

		// it('returns a wallet when a valid -s option is provided', () => {
		// 	declareCommandWithParams(program, [SeedPhraseParameter], async (options) => {
		// 		const parameters = new ParametersHelper(options);
		// 		expect(await parameters.getOptionalWallet()).to.not.be.null;
		// 	});
		// 	CLICommand.parse(program, [
		// 		...baseArgv,
		// 		testCommandName,
		// 		'-s',
		// 		'alcohol wisdom allow used april recycle exhibit parent music field cabbage treat'
		// 	]);
		// });

		it('returns null when none of --wallet-file, -w, --seed-phrase, or -s option are provided', () => {
			const cmd = declareCommandWithParams(program, []);
			CLICommand.parse(program, [...baseArgv, testCommandName]);
			return cmd.action.then((options) => {
				const parameters = new ParametersHelper(options);
				const walletPromise = parameters.getOptionalWallet().catch(() => null);
				return walletPromise.then((wallet) => expect(wallet).to.be.null);
			});
		});
	});

	describe('getWalletAddress method', () => {
		it('returns the address of the wallet when a valid --wallet-file is provided', () => {
			const cmd = declareCommandWithParams(program, [WalletFileParameter]);
			CLICommand.parse(program, [...baseArgv, testCommandName, '--wallet-file', './test_wallet.json']);
			return cmd.action.then((options) => {
				const parameters = new ParametersHelper(options);
				const walletAddressPromise = parameters.getWalletAddress();
				return walletAddressPromise.then((walletAddress) =>
					expect(`${walletAddress}`).to.equal(`${expectedArweaveAddress}`)
				);
			});
		});

		it('returns the address of the wallet when a valid --w file is provided', () => {
			const cmd = declareCommandWithParams(program, [WalletFileParameter]);
			CLICommand.parse(program, [...baseArgv, testCommandName, '-w', './test_wallet.json']);
			return cmd.action.then((options) => {
				const parameters = new ParametersHelper(options);
				const walletAddressPromise = parameters.getWalletAddress();
				return walletAddressPromise.then((walletAddress) =>
					expect(`${walletAddress}`).to.equal(`${expectedArweaveAddress}`)
				);
			});
		});

		// Note: Redundant prolonged seed-phrase tests are commented out to save testing time

		// it('returns the address of the wallet when a valid --seed-phrase option is provided', () => {
		// declareCommandWithParams(program, [SeedPhraseParameter], async (options) => {
		// 	const parameters = new ParametersHelper(options);
		// 	expect((`${await parameters.getWalletAddress()}`)).to.equal(expectedArweaveAddress);
		// });
		// 	CLICommand.parse(program, [
		// 		...baseArgv,
		// 		testCommandName,
		// 		'--seed-phrase',
		// 		'alcohol wisdom allow used april recycle exhibit parent music field cabbage treat'
		// 	]);
		// });

		// it('returns the address of the wallet when a valid -s option is provided', () => {
		// declareCommandWithParams(program, [SeedPhraseParameter], async (options) => {
		// 	const parameters = new ParametersHelper(options);
		// 	expect((`${await parameters.getWalletAddress()}`)).to.equal(expectedArweaveAddress);
		// });
		// 	CLICommand.parse(program, [
		// 		...baseArgv,
		// 		testCommandName,
		// 		'-s',
		// 		'alcohol wisdom allow used april recycle exhibit parent music field cabbage treat'
		// 	]);
		// });

		it('returns the address provided by the --address option value', () => {
			const cmd = declareCommandWithParams(program, [AddressParameter]);
			CLICommand.parse(program, [
				...baseArgv,
				testCommandName,
				'--address',
				'P8aFJizMVBl7HeoRAz2i1dNYkG_KoN7oB9tZpIw6lo4'
			]);
			return cmd.action.then((options) => {
				const parameters = new ParametersHelper(options);
				const walletAddressPromise = parameters.getWalletAddress();
				return walletAddressPromise.then((walletAddress) =>
					expect(`${walletAddress}`).to.equal(`${expectedArweaveAddress}`)
				);
			});
		});

		it('returns the address provided by the -a option value', () => {
			const cmd = declareCommandWithParams(program, [AddressParameter]);
			CLICommand.parse(program, [
				...baseArgv,
				testCommandName,
				'-a',
				'P8aFJizMVBl7HeoRAz2i1dNYkG_KoN7oB9tZpIw6lo4'
			]);
			return cmd.action.then((options) => {
				const parameters = new ParametersHelper(options);
				const walletPromise = parameters.getWalletAddress();
				return walletPromise.then((walletAddress) =>
					expect(`${walletAddress}`).to.equal(`${expectedArweaveAddress}`)
				);
			});
		});

		it('throws when none of --wallet-file, -w, --seed-phrase, -s, --address, or -a option are provided', () => {
			const cmd = declareCommandWithParams(program, []);
			CLICommand.parse(program, [...baseArgv, testCommandName]);
			return cmd.action.then((options) => {
				const parameters = new ParametersHelper(options);
				const walletPromise = parameters.getWalletAddress().catch(() => null);
				return walletPromise.then((wallet) => expect(wallet).to.be.null);
			});
		});
	});

	describe('getDriveKey method', () => {
		it('returns the correct drive key given a valid --wallet-file and --unsafe-drive-password', () => {
			const cmd = declareCommandWithParams(program, [WalletFileParameter, UnsafeDrivePasswordParameter]);
			CLICommand.parse(program, [
				...baseArgv,
				testCommandName,
				'--wallet-file',
				'./test_wallet.json',
				'--unsafe-drive-password',
				'password'
			]);

			return cmd.action.then(async (options) => {
				const parameters = new ParametersHelper(options);
				// core-js finds which key the password makes for this drive (original or argon2id-v1)
				const openedKey = new VersionedDriveKey(Buffer.alloc(32, 1), DriveSignatureType.v2);
				const getPrivateDriveKey = sinon.stub().resolves(openedKey);
				const driveId = EID('00000000-0000-0000-0000-000000000000');

				const driveKey = await parameters.getDriveKey({
					driveId,
					arDrive: ({ ...mockArDrive, getPrivateDriveKey } as unknown) as ArDrive,
					owner: expectedArweaveAddress
				});

				expect(driveKey).to.equal(openedKey);
				expect(
					getPrivateDriveKey.calledOnceWith({ driveId, password: 'password', owner: expectedArweaveAddress })
				).to.be.true;
			});
		});

		it("checks each bulk upload row's own password, even after another row's opened the drive", () => {
			const cmd = declareCommandWithParams(program, [WalletFileParameter]);
			CLICommand.parse(program, [...baseArgv, testCommandName, '--wallet-file', './test_wallet.json']);

			return cmd.action.then(async (options) => {
				const parameters = new ParametersHelper(options);
				const openedKey = new VersionedDriveKey(Buffer.alloc(32, 2), DriveSignatureType.v2);
				const getPrivateDriveKey = sinon.stub();
				getPrivateDriveKey.withArgs(sinon.match({ password: 'right' })).resolves(openedKey);
				getPrivateDriveKey.withArgs(sinon.match({ password: 'wrong' })).rejects(new Error('wrong password'));
				const driveId = EID('11111111-1111-1111-1111-111111111111');
				const row = (drivePassword: string) =>
					parameters.getDriveKey({
						driveId,
						drivePassword,
						arDrive: ({ ...mockArDrive, getPrivateDriveKey } as unknown) as ArDrive,
						owner: expectedArweaveAddress,
						useCache: true
					});

				expect(await row('right')).to.equal(openedKey);
				// The same password again is served from the cache.
				expect(await row('right')).to.equal(openedKey);
				expect(getPrivateDriveKey.callCount).to.equal(1);
				// Another row's wrong password for the same drive still fails.
				let failed = false;
				await row('wrong').catch(() => (failed = true));
				expect(failed).to.be.true;
			});
		});

		it('returns the drive key provided by the --drive-key option', () => {
			const cmd = declareCommandWithParams(program, [DriveKeyParameter]);
			CLICommand.parse(program, [
				...baseArgv,
				testCommandName,
				'--drive-key',
				'Fqjb/eoHUHkoPwyTe52VUJkUkOtLg0eoWdV1u03DDzg'
			]);
			return cmd.action.then((options) => {
				const parameters = new ParametersHelper(options);
				return parameters
					.getDriveKey({
						driveId: EID('00000000-0000-0000-0000-000000000000'),
						arDrive: (mockArDrive as unknown) as ArDrive,
						owner: expectedArweaveAddress
					})
					.then((driveKey) =>
						expect(driveKey.toString()).to.equal('Fqjb/eoHUHkoPwyTe52VUJkUkOtLg0eoWdV1u03DDzg')
					);
			});
		});

		it('labels a --drive-key with the signature type of a v2 drive', () => {
			const cmd = declareCommandWithParams(program, [DriveKeyParameter]);
			CLICommand.parse(program, [
				...baseArgv,
				testCommandName,
				'--drive-key',
				'Fqjb/eoHUHkoPwyTe52VUJkUkOtLg0eoWdV1u03DDzg'
			]);
			const v2ArDrive = {
				getDriveSignatureInfo: sinon.stub().resolves({ driveSignatureType: DriveSignatureType.v2 })
			};
			return cmd.action.then(async (options) => {
				const driveKey = await new ParametersHelper(options).getDriveKey({
					driveId: EID('00000000-0000-0000-0000-000000000002'),
					arDrive: (v2ArDrive as unknown) as ArDrive,
					owner: expectedArweaveAddress
				});
				expect(driveKey.toString()).to.equal('Fqjb/eoHUHkoPwyTe52VUJkUkOtLg0eoWdV1u03DDzg');
				expect((driveKey as VersionedDriveKey).driveSignatureType).to.equal(DriveSignatureType.v2);
			});
		});

		it('throws when none of --wallet-file, -w, --seed-phrase, -s, --drive-key, or -k option are provided', () => {
			const cmd = declareCommandWithParams(program, []);
			CLICommand.parse(program, [...baseArgv, testCommandName]);
			return cmd.action.then((options) => {
				const parameters = new ParametersHelper(options);
				const driveKeyPromise = parameters
					.getDriveKey({
						driveId: EID('00000000-0000-0000-0000-000000000000'),
						arDrive: (mockArDrive as unknown) as ArDrive,
						owner: expectedArweaveAddress
					})
					.catch(() => null);
				return driveKeyPromise.then((driveKey) => expect(driveKey).to.be.null);
			});
		});
	});

	describe('getMaxDepth method', () => {
		it('Defaults to zero', () => {
			const cmd = declareCommandWithParams(program, [MaxDepthParameter]);
			CLICommand.parse(program, [...baseArgv, testCommandName]);
			return cmd.action.then((options) => {
				const parameters = new ParametersHelper(options);
				const maxDepthPromise = parameters.getMaxDepth();
				return maxDepthPromise.then((maxDepth) => expect(maxDepth).to.equal(0));
			});
		});

		it('Does not accept a decimal', () => {
			const cmd = declareCommandWithParams(program, [MaxDepthParameter]);
			CLICommand.parse(program, [...baseArgv, testCommandName, '--max-depth=.33']);
			return cmd.action.then((options) => {
				const parameters = new ParametersHelper(options);
				const maxDepthPromise = parameters.getMaxDepth().catch(() => null);
				return maxDepthPromise.then((maxDepth) => expect(maxDepth).to.be.null);
			});
		});

		it('Does not accept a negative integer', () => {
			const cmd = declareCommandWithParams(program, [MaxDepthParameter]);
			CLICommand.parse(program, [...baseArgv, testCommandName, '--max-depth=-100']);
			return cmd.action.then((options) => {
				const parameters = new ParametersHelper(options);
				const maxDepthPromise = parameters.getMaxDepth().catch(() => null);
				return maxDepthPromise.then((maxDepth) => expect(maxDepth).to.be.null);
			});
		});

		it('Max depth is the MAX_SAFE_INTEGER when --all is specified', () => {
			const cmd = declareCommandWithParams(program, [MaxDepthParameter, AllParameter]);
			CLICommand.parse(program, [...baseArgv, testCommandName, '--all']);
			return cmd.action.then((options) => {
				const parameters = new ParametersHelper(options);
				const maxDepthPromise = parameters.getMaxDepth().catch(() => null);
				return maxDepthPromise.then((maxDepth) => expect(maxDepth).to.equal(Number.MAX_SAFE_INTEGER));
			});
		});

		it('Custom positive value is provided', () => {
			const cmd = declareCommandWithParams(program, [MaxDepthParameter]);
			CLICommand.parse(program, [...baseArgv, testCommandName, '--max-depth=8']);
			return cmd.action.then((options) => {
				const parameters = new ParametersHelper(options);
				const maxDepthPromise = parameters.getMaxDepth().catch(() => null);
				return maxDepthPromise.then((maxDepth) => expect(typeof maxDepth).to.equal('number'));
			});
		});
	});

	describe('getGateway method', () => {
		it('returns the expected URLs', async () => {
			const cmd = declareCommandWithParams(program, [GatewayParameter]);

			const validUrlTests: [string, { protocol: string; hostName: string; port: string }][] = [
				['http://arweave.net', { hostName: 'arweave.net', protocol: 'http:', port: '' }],
				['http://arweave.net:80', { hostName: 'arweave.net', protocol: 'http:', port: '' }], // http uses default port 80
				['http://arweave.net:443', { hostName: 'arweave.net', protocol: 'http:', port: '443' }],
				['weirdProtocol://arweave.net:21', { hostName: 'arweave.net', protocol: 'weirdprotocol:', port: '21' }],
				['https://arweave.net:443', { hostName: 'arweave.net', protocol: 'https:', port: '' }], // https uses default port 443
				['https://arweave.net:101', { hostName: 'arweave.net', protocol: 'https:', port: '101' }],
				['https://arweave.net:80', { hostName: 'arweave.net', protocol: 'https:', port: '80' }],
				[
					'https://port-zero-is-fine.net:0',
					{ hostName: 'port-zero-is-fine.net', protocol: 'https:', port: '0' }
				],
				['https://max-port-limit:65535', { hostName: 'max-port-limit', protocol: 'https:', port: '65535' }],
				['folder1://testIt.Com:9', { hostName: 'testIt.Com', protocol: 'folder1:', port: '9' }],
				[
					'http://removes-leading-zeroes-on-port:009',
					{ hostName: 'removes-leading-zeroes-on-port', protocol: 'http:', port: '9' }
				],
				[
					'file://file-protocol-no-port.ok',
					{ hostName: 'file-protocol-no-port.ok', protocol: 'file:', port: '' }
				],
				['http://no-dot-com-is-fine', { hostName: 'no-dot-com-is-fine', protocol: 'http:', port: '' }],
				[
					'ar://gr8.emoji.🚀.com:1337',
					{ hostName: 'gr8.emoji.%F0%9F%9A%80.com', protocol: 'ar:', port: '1337' }
				],
				['https://192.168.0.0:1234', { hostName: '192.168.0.0', protocol: 'https:', port: '1234' }]
			];

			for (const [
				testUrlString,
				{ hostName: expectedHostName, port: expectedPort, protocol: expectedProtocol }
			] of validUrlTests) {
				CLICommand.parse(program, [...baseArgv, testCommandName, '--gateway', testUrlString]);
				await cmd.action.then((options) => {
					const parameters = new ParametersHelper(options);
					const gateway = parameters.getGateway();

					expect(gateway.hostname).to.equal(expectedHostName);
					expect(gateway.port).to.equal(expectedPort);
					expect(gateway.protocol).to.equal(expectedProtocol);
				});
			}
		});

		it.skip('throws on invalid URLs during the URL class constructor', async () => {
			const cmd = declareCommandWithParams(program, [GatewayParameter]);

			const invalidUrlTests: string[] = [
				// Throws on hosts without a protocol
				'arweave.net',
				'no-protocol.com',
				// Throws on ports using invalid characters; ports must use integers
				'https://bad-port.hello:INVALID',
				'https://arweave.net:443B',
				'http://arweave.net:Nope',
				// Throws above the max port number limit, which is an 16-bit integer -- so 65535 is the max limit
				'https://arweave.net:1000000000',
				'https://arweave.net:65536',
				// Throws on file protocols with a port (Special case)
				'file://testit.com:92',
				'file://testit.com:101',
				// Throws on (`:`) in hostName
				'http://ar:weave.net',
				// Throws on (` `) in hostName
				'http://ar weave.net'
			];

			for (const testUrlString of invalidUrlTests) {
				CLICommand.parse(program, [...baseArgv, testCommandName, '--gateway', testUrlString]);

				await cmd.action.then((options) => {
					const parameters = new ParametersHelper(options);

					expect(() => parameters.getGateway()).to.throw(TypeError, `Invalid URL: ${testUrlString}`);
				});
			}
		});

		it('throws on user provided URLs where the hostName property cannot be determined', async () => {
			const cmd = declareCommandWithParams(program, [GatewayParameter]);

			const invalidHostNameTests: string[] = [
				'arweave.net:443',
				'arweave.net:80',
				'strange:words:??',
				'there:are:so:many:colons:here:for:this:test'
			];

			for (const testUrlString of invalidHostNameTests) {
				CLICommand.parse(program, [...baseArgv, testCommandName, '--gateway', testUrlString]);

				await cmd.action.then((options) => {
					const parameters = new ParametersHelper(options);

					expect(() => parameters.getGateway()).to.throw(
						TypeError,
						`Host name could not be determined from provided URL: ${testUrlString}`
					);
				});
			}
		});
	});

	describe('isDryRun', () => {
		it('returns true when the parameter is specified', () => {
			const cmd = declareCommandWithParams(program, [DryRunParameter]);
			CLICommand.parse(program, [...baseArgv, testCommandName, '--dry-run']);
			return cmd.action.then((options) => {
				const parameters = new ParametersHelper(options);
				const dryRun = parameters.isDryRun();
				expect(dryRun).to.be.true;
			});
		});

		it('returns false when the parameter is omitted', () => {
			const cmd = declareCommandWithParams(program, [DryRunParameter]);
			CLICommand.parse(program, [...baseArgv, testCommandName]);
			return cmd.action.then((options) => {
				const parameters = new ParametersHelper(options);
				const dryRun = parameters.isDryRun();
				expect(dryRun).to.be.false;
			});
		});
	});

	describe('getCustomMetaData method', () => {
		it('returns the expected custom metadata with the --metadata-file parameter', async () => {
			const cmd = declareCommandWithParams(program, [MetaDataFileParameter]);

			CLICommand.parse(program, [
				...baseArgv,
				testCommandName,
				'--metadata-file',
				'tests/stub_files/custom_metadata.json'
			]);
			await cmd.action.then((options) => {
				const parameters = new ParametersHelper(options);
				const metaDataResult = parameters.getCustomMetaData();

				expect(metaDataResult).to.deep.equal({
					metaDataGqlTags: { tag: 'val' },
					metaDataJson: { 'json field': true },
					dataGqlTags: { 'IPFS-Add': 'HASH DATA' }
				});
			});
		});

		it('returns the expected custom metadata with the --metadata-gql-tags parameter', async () => {
			const cmd = declareCommandWithParams(program, [MetaDataGqlTagsParameter]);

			CLICommand.parse(program, [
				...baseArgv,
				testCommandName,
				'--metadata-gql-tags',
				'Tag-1',
				'Val 1',
				'Tag 2',
				'Val 2',
				'App-Name',
				'My arweave app',
				'App-Version',
				'1.2.3'
			]);

			await cmd.action.then((options) => {
				const parameters = new ParametersHelper(options);
				const metaDataResult = parameters.getCustomMetaData();

				expect(metaDataResult).to.deep.equal({
					metaDataGqlTags: {
						'Tag 2': 'Val 2',
						'Tag-1': 'Val 1',
						'App-Name': 'My arweave app',
						'App-Version': '1.2.3'
					}
				});
			});
		});

		it('returns the expected custom metadata with the --data-gql-tags parameter', async () => {
			const cmd = declareCommandWithParams(program, [DataGqlTagsParameter]);

			CLICommand.parse(program, [
				...baseArgv,
				testCommandName,
				'--data-gql-tags',
				'data Tag',
				'Val 1',
				'data Tag 2',
				'Val 2'
			]);

			await cmd.action.then((options) => {
				const parameters = new ParametersHelper(options);
				const metaDataResult = parameters.getCustomMetaData();

				expect(metaDataResult).to.deep.equal({
					dataGqlTags: { 'data Tag 2': 'Val 2', 'data Tag': 'Val 1' }
				});
			});
		});

		it('returns the expected custom metadata with the --metadata-json parameter', async () => {
			const cmd = declareCommandWithParams(program, [MetadataJsonParameter]);

			CLICommand.parse(program, [
				...baseArgv,
				testCommandName,
				'--metadata-json',
				'{"key": "val", "key-2": true, "key-3": 420, "key-4": ["more", 1337]}'
			]);

			await cmd.action.then((options) => {
				const parameters = new ParametersHelper(options);
				const metaDataResult = parameters.getCustomMetaData();

				expect(metaDataResult).to.deep.equal({
					metaDataJson: { key: 'val', 'key-2': true, 'key-3': 420, 'key-4': ['more', 1337] }
				});
			});
		});
	});

	describe('getCustomMetaDataWithIpfsCid method', () => {
		it('returns a valid custom metadata object that contains the IPFS-Add data tag', async () => {
			const cmd = declareCommandWithParams(program, [IPFSParameter]);

			CLICommand.parse(program, [...baseArgv, testCommandName, '--add-ipfs-tag']);

			await cmd.action.then(async (options) => {
				const parameters = new ParametersHelper(options);
				const metaDataResult = await parameters.getCustomMetaDataWithIpfsCid({
					localFilePath: 'tests/stub_files/file_to_be_uploaded.txt'
				});

				expect(metaDataResult.dataGqlTags).to.deep.equal({
					'IPFS-Add': 'QmPqAhyw2FcvTj9yAKF6rC5LvF2L5xGBLBQUHsMgiNPn2y'
				});
			});
		});

		it('throws if IPFS-Add is present in the custom metadata of dataTx', async () => {
			const cmd = declareCommandWithParams(program, [IPFSParameter, MetaDataFileParameter]);

			CLICommand.parse(program, [
				...baseArgv,
				testCommandName,
				'--add-ipfs-tag',
				'--metadata-file',
				'tests/stub_files/custom_metadata.json'
			]);

			await cmd.action
				.then(async (options) => {
					const parameters = new ParametersHelper(options);
					await parameters.getCustomMetaDataWithIpfsCid({
						localFilePath: 'tests/stub_files/file_to_be_uploaded.txt'
					});
				})
				.catch((err) => {
					expect(err.message).to.equal(
						`You cannot pass the --add-ipfs-tag flag and set the custom IPFS-Add metadata item. Found: { 'IPFS-Add': "HASH DATA"}`
					);
				});
		});
	});
});
