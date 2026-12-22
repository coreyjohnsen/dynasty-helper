#!/usr/bin/env bash
# Fetches the `data` branch, records today's prices into it and pushes it back. See record-values.mjs.
#
# The files hold the whole history themselves, so the branch keeps one commit per month: the month's commit is replaced
# each day. That leaves a copy to go back to for every month without the repository growing by megabytes a day.
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
work=$(mktemp -d); trap 'cd "$root"; git -C "$root" worktree remove --force "$work/data" 2>/dev/null || true; rm -rf "$work"' EXIT
cd "$root"

# "no such branch" (2) starts a new one; any other failure must stop here, or a network fault would look like an empty history
code=0; old=$(git ls-remote --exit-code --heads origin data) || code=$?
if [ "$code" = 0 ]; then
  old=${old%%[[:space:]]*}
  git fetch --depth=2 origin data
  git worktree add --detach "$work/data" "$old"
elif [ "$code" = 2 ]; then
  old=
  git worktree add --detach "$work/data" HEAD
  git -C "$work/data" checkout --orphan data-new
  git -C "$work/data" rm -rfq .
else
  echo "Could not ask for the data branch (git exit code $code)." >&2; exit 1
fi

node scripts/record-values.mjs "$work/data"

cd "$work/data"
echo "Daily FantasyCalc prices for the value charts, written by .github/workflows/record-values.yml on the main branch. Player values belong to FantasyCalc (https://fantasycalc.com)." > README.md
git add -A
if [ -n "$old" ] && git diff --cached --quiet; then echo "Nothing new today."; exit 0; fi
month=$(date -u +%Y-%m); amend=
if [ -n "$old" ] && [ "$(git log -1 --format=%s)" = "Prices for $month" ]; then amend=--amend; fi
git -c user.name='github-actions[bot]' -c user.email='41898282+github-actions[bot]@users.noreply.github.com' \
  commit -q $amend -m "Prices for $month"
git push --force-with-lease="refs/heads/data:$old" origin HEAD:refs/heads/data
