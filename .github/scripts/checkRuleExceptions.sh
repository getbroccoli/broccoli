#!/usr/bin/env bash
# Fails when a pull request adds more lint exceptions than it removes, so a rule that misjudges code
# is fixed instead of switched off. `@ts-expect-error` is not counted: it proves a type refuses something.
# A pull request that truly needs one says why in a line of a commit message: "Lint exception: <reason>".
# Usage: checkRuleExceptions.sh <base ref>
set -euo pipefail
base="$1"
root="$(git merge-base "$base" HEAD)"
# A comment that opens with a directive, on its first line or a later one, or that sets rules inline.
# shortcut: misses `eslint <rule>: off` on a comment's later line, which reads like prose; parse comments if one appears.
exception='(//|/\*|^)[[:space:]*]*(eslint-disable|@ts-ignore|@ts-nocheck)|/\*+[[:space:]]*eslint([[:space:]]|$)'

exceptions_at() {
  { git grep -hE "$exception" "$1" -- 'packages/*.ts' 'packages/*.tsx' || [ $? -eq 1 ]; } | wc -l
}

before="$(exceptions_at "$root")"
after="$(exceptions_at HEAD)"
echo "Lint exceptions: $before before, $after after."
[ "$after" -gt "$before" ] || exit 0
reasons="$(git log --format=%B "$root..HEAD")"
if grep -qiE '^Lint exception: *[^[:space:]]' <<<"$reasons"; then exit 0; fi
echo "::error::This pull request adds $((after - before)) lint exception(s). Fix the code or the rule, or add a line \"Lint exception: <reason>\" to a commit message."
git diff "$root" HEAD -- 'packages/*.ts' 'packages/*.tsx' | sed -n 's/^+//p' | grep -E "$exception" || true
exit 1
