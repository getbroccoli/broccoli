# @getbroccoli/create-module

## 0.1.16

### Added

- Nothing.

### Changed

- The template's **New space** uses `createRecord` and the record type's `create`, so `spaceActions.ts` is gone. A space's label and description state their limits on the field. The template asks for `@getbroccoli/sdk` `^0.2.26` and `@getbroccoli/web-sdk` `^0.1.89`.

### What to change in your module

- Nothing.

## 0.1.15

### Added

- Nothing.

### Changed

- The template's agent tool uses `agentToolPart`, and the template asks for `@getbroccoli/sdk` `^0.2.12`.

### What to change in your module

- Nothing.

## 0.1.14

### Added

- `--help` and `-h` print the usage.

### Changed

- A folder name that starts with `-` is refused with the usage, instead of creating a folder with that name.

### What to change in your module

- Nothing.

## 0.1.13

### Added

- A preview permission check for Parking rules.

### Changed

- The starter gives employees read access to spaces and bookings. Parking rules now require a grant, which admins already have.

### What to change in your module

- New starters include the check. For existing modules, copy and adapt it to a record with restricted access.
- A module made from an earlier starter still lets every employee read its parking rules. Remove the EMPLOYEE grant `acme.parking.rules.read.all` from `src/index.ts` if that is not wanted. Once a workspace runs that version, Employee loses the grant unless it already stores its own copy.

## 0.1.12

### Added

- Nothing.

### Changed

- The Parking entry infers its dependencies and contribution. The template depends on `@getbroccoli/sdk` `^0.2.0`.

### What to change in your module

- Rebuild against `@getbroccoli/sdk` `^0.2.0` and drop a copied `create` annotation. Regenerate, or update the two server SDK ranges, to pick up both this and the stored-record factory.

## 0.1.11

### Added

- Automatic checked reads in the parking template.

### Changed

- Space, Booking and Rules use the SDK factory.

### What to change in your module

- The template's server SDK minimum has risen. Regenerate, or update the two ranges, to use the factory in an existing starter.

## 0.1.10

### Changed

- `npm create @getbroccoli/module <folder>` works on Node 24.24 when the destination folder already exists. A file that appears during the copy is kept rather than stopping the copy.

## 0.1.9

### Added

- `--sdk <version>` and `--web-sdk <version>` write the SDK and web SDK ranges the instance runs into the generated `package.json` and `broccoli-module.json`. Pass both flags or neither; a version not in `X.Y.Z` form is refused before anything is copied.

## 0.1.8

### Changed

- The template depends on `@getbroccoli/sdk` 0.1.25, and the parking space list groups by Holder.

## 0.1.7

### Changed

- The template depends on `@getbroccoli/sdk` 0.1.18 and `@getbroccoli/web-sdk` 0.1.26.

## 0.1.6

### Added

- The package ships this `CHANGELOG.md`.

## 0.1.5

### Changed

- The template's spaces page is one list with views ("All spaces" and "Mine"), a toolbar and optional columns, with "New space" in the list's `actions` slot, instead of two tabbed lists.

## 0.1.4

### Changed

- The template saves a space's description and holder as you go: the record type names its `recordStorage` and its `fieldSaved` keeps the bookkeeping the page action did, in the save's own transaction.
- Setting a holder publishes `acme.parking.space_assigned` from `src/spaceAssigned.ts`, so the holder's confirmation starts from the save.

## 0.1.3

### Changed

- `npm create @getbroccoli/module <folder>` writes into a folder that already exists and refuses only the files the template would overwrite; a file that appears during the copy stops it rather than being overwritten.
- The template's `create` returns `ModuleContribution`, so the compiler checks what the module adds.

## 0.1.2

### Added

- The template gained bookings and rules: two more record types, and three app pages — the spaces list with a filter and a "New space" dialog, a page per space, and the parking rules saved with a button.

### Changed

- The template's `README.md` says to raise the module's version with every build you upload.

## 0.1.1

### Changed

- Internal changes only.

## 0.1.0

### Added

- First release.
