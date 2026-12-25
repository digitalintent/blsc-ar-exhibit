#!/usr/bin/env bash
# Checks that a release's tag can be released, and prints "version=1.2.3".
# The release workflow runs it before building anything:
#
#   bash packaging/check-release-tag.sh v1.2.3
#
# Needs every tag and branch (a full clone).
set -euo pipefail
tag=$1

fail() {
  echo "::error::$1" >&2
  exit 1
}

[[ $tag =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]] ||
  fail "\"$tag\" isn't a version tag. Use one like v1.2.3."

newest=$(git tag --list | grep -E '^v[0-9]+\.[0-9]+\.[0-9]+$' | sort -V | tail -n 1)
[[ $newest == "$tag" ]] ||
  fail "$tag isn't newer than $newest. Pick a higher version."

git merge-base --is-ancestor "$tag" origin/main ||
  fail "$tag isn't on main. Create the release with main as its target."

if git rev-parse --verify --quiet origin/production > /dev/null; then
  git merge-base --is-ancestor origin/production "$tag" ||
    fail "production has commits that $tag doesn't. It can only move forward."
fi

echo "version=${tag#v}"
