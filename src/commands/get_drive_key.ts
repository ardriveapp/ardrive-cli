import { EID } from 'ardrive-core-js';
import { cliArDriveFactory } from '..';
import { CLICommand, ParametersHelper } from '../CLICommand';
import { CLIAction } from '../CLICommand/action';
import {
	DriveCreationPrivacyParameters,
	DriveIdParameter,
	GatewayParameter,
	IgnoreDriveKeyRecordsParameter,
	NoVerifyParameter
} from '../parameter_declarations';
import { getArweaveFromURL } from '../utils/get_arweave_for_url';

new CLICommand({
	name: 'get-drive-key',
	parameters: [
		...DriveCreationPrivacyParameters,
		IgnoreDriveKeyRecordsParameter,
		DriveIdParameter,
		NoVerifyParameter,
		GatewayParameter
	],
	action: new CLIAction(async function action(options) {
		const parameters = new ParametersHelper(options);
		const driveId = EID(parameters.getRequiredParameterValue(DriveIdParameter));
		const arweave = getArweaveFromURL(parameters.getGateway());
		const wallet = await parameters.getRequiredWallet();
		const arDrive = cliArDriveFactory({ wallet, arweave });

		const driveKey = await parameters.getDriveKey({ driveId, arDrive, owner: await wallet.getAddress() });
		if (options.verify) {
			await arDrive.getPrivateDrive({ driveId, driveKey });
		}
		console.log(driveKey.toJSON());
	})
});
