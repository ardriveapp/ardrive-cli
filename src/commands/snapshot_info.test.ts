import { expect } from 'chai';
import sinon from 'sinon';
import { CLICommand, CommandDescriptor } from '../CLICommand/cli_command';
import { SUCCESS_EXIT_CODE } from '../CLICommand/error_codes';
import { ADDR, ArDriveAnonymous, DriveStateContents, DriveStateSource } from 'ardrive-core-js';

import './snapshot_info';

const DRIVE_ID = 'bc9af866-6421-40f1-ac89-202bddb5c487';

function descriptor(): CommandDescriptor {
	const found = CLICommand.getAllCommandDescriptors().find((cmd) => cmd.name === 'snapshot-info');
	if (!found) {
		throw new Error(`'snapshot-info' command was not registered`);
	}
	return found;
}

describe('snapshot-info command', () => {
	afterEach(() => {
		sinon.restore();
	});

	function stubRead(contents: Partial<DriveStateContents> | undefined) {
		sinon.stub(ArDriveAnonymous.prototype, 'getOwnerForDriveId').resolves(ADDR('o'.repeat(43)));
		sinon.stub(DriveStateSource.prototype, 'read').resolves({
			outcome: contents ? 'used' : 'none-found',
			attempts: [],
			contents: contents as DriveStateContents
		} as never);
	}

	it('says how many items have a location and how many are not located yet', async () => {
		stubRead({
			version: '0.3',
			folders: [],
			files: [],
			unconfirmed: new Map(),
			itemCount: 10,
			itemLocations: new Array(7).fill({
				id: 'x',
				bundledIn: null,
				rootTxId: 'x',
				rootOffset: 0,
				size: 1,
				weaveOffset: null,
				verified: true
			})
		});
		const log = sinon.stub(console, 'log');

		const exitCode = await descriptor().action.trigger({ driveId: DRIVE_ID });

		expect(exitCode).to.equal(SUCCESS_EXIT_CODE);
		const printed = JSON.parse(log.getCalls()[0].args[0]);
		expect(printed.stateVersion).to.equal('0.3');
		expect(printed.itemsLocated).to.equal(7);
		expect(printed.itemsNotLocated).to.equal(3);
	});

	it('reports no counts when there is no snapshot to read', async () => {
		stubRead(undefined);
		const log = sinon.stub(console, 'log');

		const exitCode = await descriptor().action.trigger({ driveId: DRIVE_ID });

		expect(exitCode).to.equal(SUCCESS_EXIT_CODE);
		const printed = JSON.parse(log.getCalls()[0].args[0]);
		expect(printed.outcome).to.equal('none-found');
		expect(printed.itemsLocated).to.equal(undefined);
		expect(printed.itemsNotLocated).to.equal(undefined);
	});
});
