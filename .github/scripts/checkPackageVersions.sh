#!/usr/bin/env bash
# Fails when a pull request changes what an npm package publishes without raising its version.
# The npm workflow publishes only a version npm does not have yet, so an unbumped change never ships.
# Usage: checkPackageVersions.sh <base ref>
set -euo pipefail
base="$1"
status=0

check() {
  local name="$1"
  shift
  local paths=()
  for path in "$@"; do paths+=("packages/$name/$path"); done
  local changed
  changed="$(git diff --name-only "$base...HEAD" -- "${paths[@]}" ':!*.test.ts' ':!*.test.tsx')"
  [ -n "$changed" ] || return 0
  local before after
  before="$(git show "$base:packages/$name/package.json" | node -p 'JSON.parse(require("fs").readFileSync(0, "utf8")).version')"
  after="$(node -p "require('./packages/$name/package.json').version")"
  if [ "$before" = "$after" ]; then
    echo "::error::packages/$name changed what it publishes but stays at version $after. Raise its version in packages/$name/package.json."
    echo "$changed"
    status=1
  fi
}

# The paths are each package's published "files" without its build output.
check sdk src moduleGuide.md recipes
check web-sdk src
check create-module index.mjs template
exit "$status"
