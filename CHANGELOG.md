# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [6.3.1] - 2026-12-19

### Fixed

-   A drive whose password change was abandoned on another device is no longer read-only. Its record is left out once it is over an hour old, its key isn't one you hold, and nothing on the drive uses that key. You no longer need `--ignore-drive-key-records` for such a record. Within one command, if the gateway stops listing a record that was left out this way, writes are refused, and the error lists the record so you can check it and ignore it. A later command doesn't remember the record (ardrive-core-js@5.4.1)
-   Downloading an Arweave manifest saves the manifest itself, not the page it points to, from any gateway that serves `/raw/`. A gateway that doesn't is asked at `/<txId>` as before, and may still serve the page (ardrive-core-js@5.4.1)
-   `upload-file --remote-path` no longer leaves an empty file in the temp folder when the remote file can't be fetched

### Updated

-   Updated to ardrive-core-js@5.4.1

## [6.3.0] - 2026-12-17

### Security

-   A gateway can no longer change a private entity's `Cipher` tag to skip the check on its contents, which could let a wrong drive password be accepted (ardrive-core-js@5.4.0)

### Added

-   `--ignore-drive-key-records` for commands on private drives: leaves out the password change records you name, for that command only. Use it when a drive is refused because of a password change you didn't make, or one that never finished. The error now lists the records' transaction IDs. Don't ignore a real password change: what you write would be readable with the old password

### Fixed

-   A failed or interrupted download no longer leaves an incomplete or unchecked file at its target. The file is written beside the target and moved into place once it is complete. A private file encrypted with AES256-GCM must also pass its authentication check first. Large files ArDrive web encrypts with AES256-CTR carry no such check. Pressing Ctrl+C removes the unfinished file
-   A password that opens some, but not all, of a drive's password change records can now read the drive. Writes are still refused

### Updated

-   Updated to ardrive-core-js@5.4.0

## [6.2.0] - 2026-12-10

### Changed

-   `create-drive` no longer requires a new private drive's password to match the wallet's first private drive. Each private drive can have its own password, as the ArDrive desktop app does. `list-all-drives` with `-P` or `-p` still tries the one password on every drive and lists the drives it doesn't open as `ENCRYPTED`

### Added

-   Opens private drives made with ArFS 0.16 `argon2id-v1` keys, which ArDrive web 3.0 creates: the password is stretched with Argon2id before it becomes the drive key. Commands given a password (`-p`, `-P`, `--unsafe-drive-password`) find which kind of key the drive uses, and a rename keeps the drive's `Drive-Key-Derivation` tag. A wrong password now fails before anything is written. New drives the CLI creates still use the original key for now
-   Reads and writes private drives whose password was changed in ArDrive web. The new password opens everything in the drive, including what was added before the change, and every write uses the drive's newest key. The old password fails with `DrivePasswordChangedError` and writes nothing. A `--drive-key` from before the change can still read what was added before it, but a write with it fails with `DriveKeyOutdatedError` before anything is sent

### Updated

-   Updated to ardrive-core-js@5.3.0

### Fixed

-   In a bulk upload, each row's own drive password is checked. Before, a row whose drive another row had already opened reused that row's key and ignored its own password

## [6.1.1] - 2026-10-29

### Fixed

-   When two edits to a file or folder land in the same block, `list-folder`, `file-info` and the other commands now show the later one (by `Unix-Time`), as the ArDrive web app does. Before, a file hidden, renamed or re-uploaded moments after an earlier edit could show the earlier edit. Listings also report each entity's real `blockHeight` instead of `0` ([#338](https://github.com/ardriveapp/ardrive-cli/issues/338))
-   Installing no longer prints deprecation warnings for `cids`, `interface-ipld-format`, `ipld-dag-pb`, `multibase`, `multicodec` and `stable`. `--add-ipfs-tag` now computes its CID with the current `ipfs-unixfs-importer` instead of the unmaintained `ipfs-only-hash`, and produces the same CIDs as before ([#368](https://github.com/ardriveapp/ardrive-cli/issues/368))

### Updated

-   Updated to ardrive-core-js@5.1.1

## [6.1.0] - 2026-10-28

### Updated

-   Updated to ardrive-core-js@5.1.0. A file's data now carries a `Unix-Time` tag (seconds), as its metadata always has and as the ArDrive web app's uploads already do, so indexes of uploads can date file data without reading its metadata. Each file data transaction or data item is 21 bytes larger; the upload planner counts the tag, so planned sizes and Turbo's free-upload limit match what is signed

## [6.0.0] - 2026-10-23

### Changed

-   **Requires Node.js 22.12 or later**, and is developed on Node 24 LTS (`.nvmrc`). Node 18 and 20 are end of life and receive no security fixes, and a fresh install on Node 18 fails with `ERR_REQUIRE_ESM` (current `uuid`, through `@ardrive/turbo-sdk`). A seed phrase gives the same wallet on Node 18, 22 and 24. CI tests 22 and 24
-   Published from GitHub Actions through npm trusted publishing, with provenance

### Fixed

-   `create-manifest`, `list-folder` and the other listing commands no longer fail on a drive whose snapshot carries empty metadata for a file (`Unexpected end of JSON input`). The file's metadata is fetched from the gateway instead ([#384](https://github.com/ardriveapp/ardrive-cli/issues/384))

### Updated

-   Updated to ardrive-core-js@5.0.0. Seed phrase wallets no longer depend on a package installed from git, so the CLI installs as a project dependency on npm 11. Wallets made from a seed phrase are unchanged: core-js checks 11 known wallets before every release

## [5.0.0] - 2026-10-21

### Changed

-   **Breaking:** `create-snapshot` publishes an ArFS Drive State entity (`Entity-Type: drive-state`): the drive's whole state as one SQLite database, which ArDrive clients read in one download. It no longer publishes JSON snapshots (`Entity-Type: snapshot`), which stay readable. Its JSON output names the result `txId` and adds `driveStateId`, `stateVersion`, `blockEnd`, `entityCount`, `plaintextBytes`, `sealedBytes`, `encrypted` and `transport`
-   `create-snapshot` supports private drives, with `--private` or `--drive-key`, and refuses a drive the wallet does not own. It says when a drive's privacy does not match the flags given, before reading the drive
-   `create-snapshot --dry-run` no longer requires the wallet to hold the estimated cost
-   `list-drive`, `list-folder`, `download-drive` and `download-folder` read a drive's snapshot first, through ardrive-core-js. `ARDRIVE_DISABLE_DRIVE_STATE=1` turns this off

### Added

-   `hide-file`, `unhide-file`, `hide-folder` and `unhide-folder`: hide an item from ArDrive's listings, or show it again, without deleting anything
-   `pin-file`: add an existing Arweave transaction to a public drive as a file, without uploading its data again
-   `snapshot-info`: whether a drive has a usable snapshot, and why not. With `--drive-key` it needs no wallet

### Updated

-   Updated to ardrive-core-js@4.5.0: snapshot reading is stricter and faster, and `create-snapshot` refuses to publish a snapshot every reader would refuse, or one with fewer entities than the drive's newest published snapshot (a gateway that has not indexed the whole drive)

## [4.0.0] - 2026-02-26

### Updated

-   Updated to ardrive-core-js@4.0.0
-   Changed remaining hardcoded arweave.net references to ardrive.net

## [3.1.0] - 2025-10-22

### Updated 

-   Updated to ardrive-core-js@3.1.0

## [3.0.5] - 2025-10-16

### Fixed

-   Fixed contentType handling to use logical OR operator instead of nullish coalescing to properly fallback to MIME type detection from file extension

## [3.0.4] - 2025-10-13

### Fixed

-   Correctly use seconds for Unix-Time Tag on ArFS Entities

## [3.0.3] - 2025-08-01

### Fixed

-   Fixes manifest lastModifiedDate timestamp to be milliseconds instead of seconds

## [3.0.2] - 2025-06-25

### Changed

-   Upload using turbo-sdk
-   Use @ardrive/ardrive-promise-cache over Core implementation
-   Updates several deps

## [3.0.1] - 2025-06-20

### Changed

- Updated ardrive-core-js dependency to version 3.0.1 to allow for empty App-Version tags

## [3.0.0] - 2025-06-16

### Added

-   Implemented support for ArFS v0.15 (Drive Privacy Updates)
