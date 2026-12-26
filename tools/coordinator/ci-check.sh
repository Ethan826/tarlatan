#!/bin/bash
# ci-check.sh <tree> <name>: runs GitHub's checks on exactly <tree>, on a throwaway branch ci/<name>:
# check-parallel.yml (about 3 minutes) when the tree has it, else check.yml (about 10).
# The commit's parent is origin/main. Deletes the branch at the end. Exit 0 only when the run concluded success.
set -euo pipefail
M=/Users/ethan/Desktop/tarlatan; R=Ethan826/tarlatan; T=${1:?tree}; N=${2:?name}; B="ci/$N"
[[ "$N" =~ ^[a-z0-9][a-z0-9-]*$ ]] || { echo "bad name: $N"; exit 2; }
git -C "$M" fetch -q origin main
[ "$(git -C "$M" cat-file -t "$T")" = tree ] || { echo "not a tree: $T"; exit 2; }
F=check.yml; git -C "$M" cat-file -e "$T:.github/workflows/check-parallel.yml" 2>/dev/null && F=check-parallel.yml
C=$(git -C "$M" commit-tree "$T" -p "$(git -C "$M" rev-parse origin/main)" -m "ci: check tree ${T:0:12} ($N)" \
  -m "${CI_CHECK_TRAILERS:-ci-check.sh: a throwaway commit for one hosted check}")
# An empty lease refuses a branch that already exists.
git -C "$M" push --quiet --force-with-lease="refs/heads/$B:" origin "$C:refs/heads/$B"
trap 'git -C "$M" push --quiet origin --delete "$B" || echo "branch $B NOT deleted"' EXIT
echo "tree $T commit $C branch $B workflow $F"
id=
for _ in $(seq 30); do
  id=$(gh run list -R "$R" --workflow "$F" --commit "$C" --json databaseId -q '.[0].databaseId // empty')
  [ -n "$id" ] && break; sleep 5
done
[ -n "$id" ] || { echo "RESULT NO RUN"; exit 3; }
echo "run https://github.com/$R/actions/runs/$id"
# check.yml also starts on every push. When check-parallel.yml covers the same commands, stop that duplicate:
# only the run of this script's own commit on this script's own branch.
if [ "$F" = check-parallel.yml ]; then
  for d in $(gh run list -R "$R" --workflow check.yml --commit "$C" --branch "$B" --json databaseId -q '.[].databaseId'); do
    gh run cancel "$d" -R "$R" >/dev/null 2>&1 && echo "stopped duplicate run $d" || true
  done
fi
gh run watch "$id" -R "$R" --interval 15 >/dev/null || true
c=$(gh run view "$id" -R "$R" --json status,conclusion -q '.status+" "+(.conclusion // "")')
echo "RESULT $c"; [ "$c" = "completed success" ] || { gh run view "$id" -R "$R" --log-failed | tail -n 150; exit 1; }
