# Frozen Example packages

Two Example module archives built once from base `9f65fdacbdcaa7c3e83f20a868efbda0f7242f4b`, with workspace SDK `@getbroccoli/sdk` `0.1.58` and web SDK `@getbroccoli/web-sdk` `0.1.51`, using the frozen root lockfile. The end-to-end test reads the bytes as they are. It does not rebuild them.

`example-compatible.tgz` keeps Example's manifest ranges. `example-web-sdk-pinned.tgz` is the same source with `webSdk` set to exactly `0.1.51` before the server entry, the web entry and the archive are built, so the manifest names the web SDK that built it.

```provenance
base 9f65fdacbdcaa7c3e83f20a868efbda0f7242f4b
builtSdk 0.1.58
builtWebSdk 0.1.51
example-compatible.tgz sha256:3d40511948700016e90aa0a0d20046fc1602ef68e1ce3a60f4ef1c057ca93a77 ^0.1.54 ^0.1.50 acme.example 0.1.10
example-web-sdk-pinned.tgz sha256:3e309379cfebb982ea0699f6f45c6028cb3832d746f329112611583280980deb ^0.1.54 0.1.51 acme.example 0.1.10
```

Regenerate only from that base, with a clean install:

```sh
pnpm install --frozen-lockfile
pnpm --filter @getbroccoli/module-example typecheck
```

Package the original Example tree, and a scratch copy of it whose `broccoli-module.json` `webSdk` is exactly `0.1.51`, with `buildExamplePackage` in `packages/module-example/test/support/buildExamplePackage.ts`. Its prepare callback runs before `packages/module-example/package.sh` builds both entries and packs the archive. Record the new digests in the provenance block above.

When an incompatible minor is published, turn the caret archive into the case that the new minor refuses. Use the current-template test as the positive check for that first release, and freeze a build from that release for the next patch's positive check. Keep one previous-minor failure and one accepted older build once both exist.
