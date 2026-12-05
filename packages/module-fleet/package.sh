#!/bin/sh
# Builds the module into one upload-ready archive and prints its path and SHA-256 digest.
set -eu
cd "$(dirname "$0")"
stage=dist/package
archive="$PWD/dist/broccoli-module.tgz"
rm -rf "$stage" "$archive"
pnpm exec tsdown >&2
mkdir -p "$stage/drizzle/meta"
cp broccoli-module.json "$stage/"
cp drizzle/meta/_journal.json "$stage/drizzle/meta/"
for tag in $(node -p 'require("./drizzle/meta/_journal.json").entries.map((entry) => entry.tag).join(" ")'); do
  cp "drizzle/$tag.sql" "$stage/drizzle/"
done
# Same sources, same bytes, so a recorded digest still names a rebuilt archive (GNU tar). No pipe:
# sh has no pipefail, and a failed tar must fail the command.
tar --sort=name --mtime=@0 --owner=0 --group=0 --numeric-owner --mode=a+rX,go-w \
  --use-compress-program="gzip -n" -cf "$archive" -C "$stage" broccoli-module.json server web drizzle
node -e '
const bytes = require("node:fs").readFileSync(process.argv[1]);
const digest = require("node:crypto").createHash("sha256").update(bytes).digest("hex");
console.log(`${process.argv[1]} sha256:${digest}`);
' "$archive"
