#!/usr/bin/env bash
# Fails when a published package downgrades, raises its version without that changelog heading,
# or stays on a version whose pack or source manifest differs from the base.
# An equal version is allowed when the package is unaffected, or when the packed files match.
# Usage: checkPackageVersions.sh <base ref>
set -euo pipefail

if [ "$#" -ne 1 ]; then
  echo "Usage: checkPackageVersions.sh <base ref>" >&2
  exit 2
fi

repo=$(git rev-parse --show-toplevel)
cd "$repo"
base=$(git rev-parse --verify "$1^{commit}")
head=$(git rev-parse HEAD)
status=0
declare -a equal_dirs=()

version_at() {
  git show "$2:packages/$1/package.json" | node -p 'JSON.parse(require("fs").readFileSync(0, "utf8")).version'
}

version_now() {
  node -p "require('./packages/$1/package.json').version"
}

stable() {
  [[ "$1" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]
}

# Prints 1 when $1 is a higher X.Y.Z than $2, 0 when equal, 255 when lower.
version_order() {
  local IFS=.
  local -a left right
  # shellcheck disable=SC2206
  left=($1)
  # shellcheck disable=SC2206
  right=($2)
  local index
  for index in 0 1 2; do
    if ((10#${left[$index]} > 10#${right[$index]})); then
      echo 1
      return
    fi
    if ((10#${left[$index]} < 10#${right[$index]})); then
      echo 255
      return
    fi
  done
  echo 0
}

check_versions() {
  local dir=$1 name=$2 before after order
  before=$(version_at "$dir" "$base")
  after=$(version_now "$dir")
  if ! stable "$before" || ! stable "$after"; then
    echo "::error::$name has a version that is not three numbers (${before} -> ${after})."
    status=1
    return
  fi
  order=$(version_order "$after" "$before")
  if [ "$order" -eq 255 ]; then
    echo "::error::$name moves from $before to $after, which is a downgrade."
    status=1
    return
  fi
  if [ "$order" -eq 1 ] && ! grep -qxF "## $after" "packages/$dir/CHANGELOG.md"; then
    echo "::error::$name raises its version to $after but its CHANGELOG.md has no \"## $after\" heading."
    status=1
    return
  fi
  if [ "$order" -eq 0 ]; then equal_dirs+=("$dir"); fi
}

check_versions sdk "@getbroccoli/sdk"
check_versions web-sdk "@getbroccoli/web-sdk"
check_versions create-module "@getbroccoli/create-module"
if [ "$status" -ne 0 ]; then exit "$status"; fi

declare -A affected=()
mark_all() {
  affected[sdk]=1
  affected[web-sdk]=1
  affected[create-module]=1
}

if ! git merge-base --is-ancestor "$base" HEAD; then
  echo "Base $base is not an ancestor of $head; comparing every package still at the same version."
  mark_all
else
  # The binary, not `pnpm exec`: pnpm can install before exec and print that log on stdout.
  json=$(TURBO_SCM_BASE="$base" TURBO_SCM_HEAD="$head" node_modules/.bin/turbo ls --affected --output=json 2>/dev/null) || json=""
  if [ -z "$json" ] || ! names=$(printf '%s' "$json" | node -e '
    let raw = "";
    process.stdin.on("data", (chunk) => { raw += chunk; });
    process.stdin.on("end", () => {
      const start = raw.search(/^\{$/m);
      const data = JSON.parse(start < 0 ? raw : raw.slice(start));
      const items = data && data.packages && data.packages.items;
      if (!Array.isArray(items)) process.exit(1);
      for (const item of items) if (item && item.name) console.log(item.name);
    });
  '); then
    echo "Could not read affected packages against $base; comparing every package still at the same version."
    mark_all
  else
    while IFS= read -r name; do
      case "$name" in
        @getbroccoli/sdk) affected[sdk]=1 ;;
        @getbroccoli/web-sdk) affected[web-sdk]=1 ;;
        @getbroccoli/create-module) affected[create-module]=1 ;;
      esac
    done <<<"$names"
    while IFS= read -r path; do
      [ -n "$path" ] || continue
      case "$path" in
        packages/sdk/*) affected[sdk]=1 ;;
        packages/web-sdk/*) affected[web-sdk]=1 ;;
        packages/create-module/*) affected[create-module]=1 ;;
        *)
          if [[ "$path" =~ ^packages/api/src/.*\.graphql$ ]]; then
            affected[web-sdk]=1
          elif [[ "$path" =~ ^(LICENSE|LICENSE\..*|package\.json|pnpm-workspace\.yaml|pnpm-lock\.yaml|turbo\.json|\.npmrc|\.gitignore|\.npmignore|patches|patches/.*)$ ]]; then
            mark_all
          fi
          ;;
      esac
    done < <(git diff --name-only "$base" "$head")
  fi
fi

declare -a candidates=()
for dir in "${equal_dirs[@]}"; do
  name="@getbroccoli/$dir"
  if [ -z "${affected[$dir]:-}" ]; then
    echo "Skip $name $(version_now "$dir") (unaffected against $base)"
  else
    candidates+=("$dir")
  fi
done
if [ "${#candidates[@]}" -eq 0 ]; then exit 0; fi

node .github/scripts/comparePackedPackages.mjs "$base" "${candidates[@]}"
