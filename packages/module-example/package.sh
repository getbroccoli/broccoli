#!/bin/sh
# Builds the module into one upload-ready archive and prints its path and SHA-256 digest.
set -eu
cd "$(dirname "$0")"
stage=dist/package
archive="$PWD/dist/broccoli-module.tgz"
rm -rf "$stage" "$archive" "$archive.part"
pnpm exec tsdown >&2
pnpm exec tailwindcss -i web/styles.css -o "$stage/web/styles.css" --minify >&2
mkdir -p "$stage/drizzle/meta"
cp broccoli-module.json "$stage/"
cp drizzle/meta/_journal.json "$stage/drizzle/meta/"
# An assignment, so set -e stops on a journal that does not parse.
tags=$(node -p 'require("./drizzle/meta/_journal.json").entries.map((entry) => entry.tag).join(" ")')
for tag in $tags; do
  cp "drizzle/$tag.sql" "$stage/drizzle/"
done
# Same sources, same bytes, so a recorded digest still names a rebuilt archive (GNU tar, in the GNU
# format Broccoli reads). No pipe, as sh has no pipefail; GZIP or TAR_OPTIONS from the environment
# would change the bytes; the archive gets its name only once whole.
env -u GZIP -u TAR_OPTIONS tar --format=gnu --sort=name --mtime=@0 --owner=0 --group=0 \
  --numeric-owner --mode=a+rX,go-w --use-compress-program="gzip -n" -cf "$archive.part" -C "$stage" \
  broccoli-module.json server web drizzle
mv "$archive.part" "$archive"
node -e '
const bytes = require("node:fs").readFileSync(process.argv[1]);
const digest = require("node:crypto").createHash("sha256").update(bytes).digest("hex");
console.log(`${process.argv[1]} sha256:${digest}`);
' "$archive"
