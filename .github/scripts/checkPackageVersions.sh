#!/usr/bin/env bash
# Fails when a pull request changes what an npm package publishes without raising its version, or
# raises a version without its CHANGELOG.md entry.
# A change that reaches the package only through a shared file outside it (lockfile, root LICENSE) is not detected.
# Usage: checkPackageVersions.sh <base ref>
set -euo pipefail
base="$1"
status=0

check() {
  local name="$1" changed before after lower=0
  changed="$(git diff --name-only "$base...HEAD" -- "packages/$name" ':!*.test.ts' ':!*.test.tsx' ':!**/CHANGELOG.md')"
  before="$(git show "$base:packages/$name/package.json" | node -p 'JSON.parse(require("fs").readFileSync(0, "utf8")).version')"
  after="$(node -p "require('./packages/$name/package.json').version")"
  if [[ ! "$before" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ || ! "$after" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
    lower=1
  elif [ "$after" != "$before" ] && [ "$(printf '%s\n%s\n' "$before" "$after" | sort -V | head -1)" = "$after" ]; then
    lower=1
  fi
  if [ "$lower" -eq 1 ]; then
    echo "::error::packages/$name moves from $before to $after, which is lower or not three numbers."
    status=1
    return
  fi
  if [ "$before" != "$after" ] && ! grep -qxF "## $after" "packages/$name/CHANGELOG.md" 2>/dev/null; then
    echo "::error::packages/$name raises its version to $after but its CHANGELOG.md has no \"## $after\" heading."
    status=1
  fi
  [ -n "$changed" ] || return 0
  if [ "$before" = "$after" ]; then
    echo "::error::packages/$name changed what it publishes but stays at version $after. Raise its version in packages/$name/package.json."
    echo "$changed"
    status=1
  fi
}

check sdk
check web-sdk
check create-module
exit "$status"
