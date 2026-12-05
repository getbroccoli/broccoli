#!/bin/sh
# Builds the module into one upload-ready archive and prints its path and SHA-256 digest.
set -eu
cd "$(dirname "$0")"
rm -rf dist
pnpm exec tsdown >&2
cp -R broccoli-module.json drizzle dist/package/
archive="$PWD/dist/broccoli-module.tgz"
tar -czf "$archive" -C dist/package broccoli-module.json server web drizzle
node -e '
const bytes = require("node:fs").readFileSync(process.argv[1]);
const digest = require("node:crypto").createHash("sha256").update(bytes).digest("hex");
console.log(`${process.argv[1]} sha256:${digest}`);
' "$archive"
