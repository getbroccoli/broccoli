# Frozen Example packages

Two Example module archives built once from base `9f65fdacbdcaa7c3e83f20a868efbda0f7242f4b`, with workspace SDK `@getbroccoli/sdk` `0.1.58` and web SDK `@getbroccoli/web-sdk` `0.1.51`, using the frozen root lockfile. The end-to-end test reads the bytes as they are. It does not rebuild them.

`example-compatible.tgz` keeps that base's manifest ranges: `sdk` `^0.1.54` and `webSdk` `^0.1.50`. SDK `0.2.0` refuses it, because a `^0.1` range does not include `0.2.0`. Its web range still includes this host's web SDK. `example-web-sdk-pinned.tgz` is the same source with `webSdk` set to exactly `0.1.51`, so this host refuses it for the web SDK before the server SDK. The accepted package for this release is a current Example or Parking template build, whose server SDK range is `^0.2.12`.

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

SDK `0.2.0` is that incompatible minor. These bytes stay the previous-minor failure. The positive check is the current Example package and the Parking template, both ranged at `^0.2.0`. Freeze a build from this release for the next patch's positive check, and keep one previous-minor failure beside it.
