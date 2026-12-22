#!/usr/bin/env bash
# Fails when a pull request changes what an npm package publishes without raising its version, or
# raises a version without its CHANGELOG.md entry.
# A change that reaches the package only through a shared file outside it (lockfile, root LICENSE) is not detected.
# A downgrade is judged from the merge-base. A package this pull request changes must be strictly newer than the base tip.
# Usage: checkPackageVersions.sh <base ref>
set -euo pipefail
base="$1"
status=0
# SemVer: no leading zeros. sort -V would treat 0.01.60 as newer than 0.1.59.
semver='^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$'
root="$(git merge-base "$base" HEAD)"

version_at() {
  git show "$1:packages/$2/package.json" | node -p 'JSON.parse(require("fs").readFileSync(0, "utf8")).version'
}

below() {
  [ "$1" != "$2" ] && [ "$(printf '%s\n%s\n' "$1" "$2" | sort -V | head -1)" = "$1" ]
}

check() {
  local name="$1" changed before after tip
  changed="$(git diff --name-only "$base...HEAD" -- "packages/$name" ':!*.test.ts' ':!*.test.tsx' ':!**/CHANGELOG.md')"
  before="$(version_at "$root" "$name")"
  tip="$(version_at "$base" "$name")"
  after="$(node -p "require('./packages/$name/package.json').version")"
  if [[ ! "$before" =~ $semver || ! "$after" =~ $semver || ! "$tip" =~ $semver ]] || below "$after" "$before"; then
    echo "::error::packages/$name moves from $before to $after, which is lower or not three numbers."
    status=1
    return
  fi
  if [ "$before" != "$after" ] && ! grep -qxF "## $after" "packages/$name/CHANGELOG.md" 2>/dev/null; then
    echo "::error::packages/$name raises its version to $after but its CHANGELOG.md has no \"## $after\" heading."
    status=1
  fi
  [ -n "$changed" ] || return 0
  if [ "$after" = "$tip" ]; then
    echo "::error::packages/$name changed what it publishes but stays at version $after. Raise its version in packages/$name/package.json."
    echo "$changed"
    status=1
  elif below "$after" "$tip"; then
    echo "::error::packages/$name moves from $tip to $after, which is lower or not three numbers."
    status=1
  fi
}

check sdk
check web-sdk
check create-module
exit "$status"
