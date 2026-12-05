#!/bin/sh
# Builds the module into one upload-ready archive and prints its path and SHA-256 digest.
set -eu
cd "$(dirname "$0")"
stage=dist/package
rm -rf "$stage"
pnpm exec tsdown >&2
mkdir -p "$stage/drizzle/meta"
cp broccoli-module.json "$stage/"
cp drizzle/meta/_journal.json "$stage/drizzle/meta/"
cp drizzle/*.sql "$stage/drizzle/"
archive="$PWD/dist/broccoli-module.tgz"
# Same sources, same bytes, so a recorded digest still names a rebuilt archive (GNU tar).
tar --sort=name --mtime=@0 --owner=0 --group=0 --numeric-owner --mode=a+rX,go-w -cf - -C "$stage" \
  broccoli-module.json server web drizzle | gzip -n >"$archive"
node -e '
const bytes = require("node:fs").readFileSync(process.argv[1]);
const digest = require("node:crypto").createHash("sha256").update(bytes).digest("hex");
console.log(`${process.argv[1]} sha256:${digest}`);
' "$archive"
