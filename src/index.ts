#!/usr/bin/env node

import Arweave from 'arweave';
import { CLICommand } from './CLICommand';
import {
	ArDrive,
	ArDriveAnonymous,
	arDriveAnonymousFactory,
	arDriveFactory,
	ArDriveSettings,
	ArDriveSettingsAnonymous,
	WalletDAO
} from 'ardrive-core-js';
import { ArFSTagSettings } from 'ardrive-core-js/lib/arfs/arfs_tag_settings';
import { cleanUpDownloadsOnExit } from './utils/download_cleanup';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { version: CLI_APP_VERSION } = require('../package.json');

if (require.main === module) {
	cleanUpDownloadsOnExit();

	// declare all parameters
	import('./parameter_declarations').then(() => {
		// declares the commands
		import('./commands').then(() => {
			try {
				CLICommand.parse();
			} catch {
				// do nothing, commander already logs the error
			}
		});
	});
}

export const CLI_APP_NAME = 'ArDrive-CLI';
export { CLI_APP_VERSION };

// TODO: Make configurable from CLI
export const cliArweave = Arweave.init({
	host: 'ardrive.net',
	port: 443,
	protocol: 'https',
	timeout: 600000
});

export const cliWalletDao = new WalletDAO(cliArweave, CLI_APP_NAME, CLI_APP_VERSION);

export const cliWalletDAOFactory = (arweave = cliArweave): WalletDAO =>
	new WalletDAO(arweave, CLI_APP_NAME, CLI_APP_VERSION);

export const cliArDriveFactory = ({
	appName = CLI_APP_NAME,
	appVersion = CLI_APP_VERSION,
	arweave = cliArweave,
	walletDao = cliWalletDAOFactory(arweave),
	dryRun,
	feeMultiple,
	wallet,
	arfsDao,
	communityOracle,
	priceEstimator,
	shouldBundle = true,
	turboSettings = undefined,
	arFSTagSettings = new ArFSTagSettings({ appName, appVersion }),
	uploadPlanner
}: ArDriveSettings): ArDrive =>
	arDriveFactory({
		appName,
		appVersion,
		arweave,
		walletDao,
		dryRun,
		feeMultiple,
		wallet,
		arfsDao,
		communityOracle,
		priceEstimator,
		shouldBundle,
		arFSTagSettings,
		uploadPlanner,
		turboSettings
	});

export const cliArDriveAnonymousFactory = ({ arweave = cliArweave }: ArDriveSettingsAnonymous): ArDriveAnonymous =>
	arDriveAnonymousFactory({
		arweave
	});
