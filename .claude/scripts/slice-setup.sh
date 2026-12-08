#!/usr/bin/env bash
# Add a slice's inner-repo worktrees inside this meta worktree, on a new
# claude/<name> branch from origin's default branch, so the main checkouts
# stay on their default branch for other sessions. Run it from the meta
# worktree's root:
#
#   bash .claude/scripts/slice-setup.sh <name> engine game   # claude/<name> in each
#   bash .claude/scripts/slice-setup.sh --check              # only report leftovers
#
# A reused meta worktree folder can still hold an earlier slice's inner
# worktrees (seen at TL-leftovers-2, 7a, 7b, 7c, area 16 and B1). Before
# adding anything, it looks at every inner repo folder here:
# - a worktree whose branch is merged (its tip is on the default branch, or
#   a merged PR's head) and that has no uncommitted change is removed, with
#   its local branch;
# - a worktree with unmerged commits or uncommitted changes, or a folder
#   that is not a worktree, stops it (exit 1) before it changes anything.
#   That is another slice's work: ask the coordinator whose it is.
#
# <repo> is engine, game, cards or cr. Test: node --test .claude/scripts/
set -u
OWNER=nhoople
REPOS=(netrunner-engine netrunner-cards-data netrunner-comprehensive-rules-data netrunner-game)

usage() { echo "usage: slice-setup.sh <name> <repo>... | --check   (repo: engine, game, cards, cr)" >&2; exit 2; }
repo_dir() {
  case "$1" in
    engine|netrunner-engine) echo netrunner-engine ;;
    game|netrunner-game) echo netrunner-game ;;
    cards|netrunner-cards-data) echo netrunner-cards-data ;;
    cr|netrunner-comprehensive-rules-data) echo netrunner-comprehensive-rules-data ;;
    *) return 1 ;;
  esac
}

check_only=0
name=""
want=()
if [ "${1:-}" = --check ]; then
  [ $# -eq 1 ] || usage
  check_only=1
else
  [ $# -ge 2 ] || usage
  name="${1#claude/}"
  shift
  case "$name" in ""|*[!A-Za-z0-9._/-]*) echo "slice-setup.sh: the name may use letters, digits and . _ / -" >&2; exit 2 ;; esac
  for r in "$@"; do
    d="$(repo_dir "$r")" || usage
    want+=("$d")
  done
fi

here="$(git rev-parse --show-toplevel 2>/dev/null)" || { echo "slice-setup.sh: run it inside a meta worktree" >&2; exit 2; }
common="$(git rev-parse --path-format=absolute --git-common-dir)"
root="$(dirname "$common")"
if [ "$(cd "$here" && pwd -P)" = "$(cd "$root" && pwd -P)" ]; then
  echo "slice-setup.sh: this is the main checkout. Run it from a meta worktree (.claude/worktrees/<name>), where the slice's inner worktrees belong." >&2
  exit 2
fi
base_of() { git -C "$root/$1" symbolic-ref -q --short refs/remotes/origin/HEAD 2>/dev/null | sed 's|^origin/||' || true; }

# Merged: the tip is on origin's default branch, or it is the head of a
# merged PR (a squash merge leaves the tip off the default branch).
merged() {  # <repo> <tip> <branch> <base>
  git -C "$root/$1" merge-base --is-ancestor "$2" "origin/$4" 2>/dev/null && return 0
  [ "$3" = detached ] && return 1
  local heads
  heads="$(gh pr list -R "$OWNER/$1" --head "$3" --state merged --json headRefOid -q '.[].headRefOid' 2>/dev/null)"
  grep -qxF "$2" <<<"$heads"
}

stops=()
removals=()  # "<repo>\t<path>\t<branch>"
for repo in "${REPOS[@]}"; do
  path="$here/$repo"
  [ -e "$path" ] || continue
  git -C "$root/$repo" rev-parse --git-dir >/dev/null 2>&1 || { stops+=("$repo: $path exists, but there is no main $repo checkout at $root/$repo to own it"); continue; }
  git -C "$root/$repo" fetch -q origin 2>/dev/null || { stops+=("$repo: fetching origin failed, so it cannot tell whether $path is merged"); continue; }
  base="$(base_of "$repo")"; base="${base:-master}"
  # A worktree of the main checkout: its own top folder, sharing that checkout's git dir.
  entry=""
  if [ "$(git -C "$path" rev-parse --show-toplevel 2>/dev/null)" -ef "$path" ] &&
    [ "$(git -C "$path" rev-parse --path-format=absolute --git-common-dir 2>/dev/null)" -ef "$(git -C "$root/$repo" rev-parse --path-format=absolute --git-common-dir)" ]; then
    entry="$(git -C "$path" rev-parse HEAD)"$'\t'"$(git -C "$path" symbolic-ref -q --short HEAD || echo detached)"
  fi
  if [ -z "$entry" ]; then
    if [ -z "$(ls -A "$path")" ]; then rmdir "$path"; echo "removed the empty folder $repo"; continue; fi
    stops+=("$repo: $path is a folder but not a worktree of $root/$repo; look at what it holds before removing it")
    continue
  fi
  tip="${entry%%$'\t'*}"; branch="${entry#*$'\t'}"
  dirty="$(git -C "$path" status --porcelain | grep -c .)"
  ahead="$(git -C "$path" rev-list --count "origin/$base..$tip" 2>/dev/null || echo '?')"
  if [ "$dirty" != 0 ]; then
    stops+=("$repo: leftover worktree on $branch has $dirty uncommitted change(s)")
  elif merged "$repo" "$tip" "$branch" "$base"; then
    removals+=("$repo"$'\t'"$path"$'\t'"$branch")
    echo "leftover $repo worktree on $branch: merged, so it can go"
  else
    stops+=("$repo: leftover worktree on $branch holds $ahead commit(s) not on $base and no merged PR")
  fi
done

if [ ${#stops[@]} -gt 0 ]; then
  echo "slice-setup.sh: STOP. This folder holds another slice's unmerged work; nothing was changed:"
  printf '   %s\n' "${stops[@]}"
  echo "Ask the coordinator whose it is. Do not remove it."
  exit 1
fi
if [ "$check_only" = 1 ]; then
  [ ${#removals[@]} -eq 0 ] && echo "no leftover inner worktrees here"
  exit 0
fi

for item in "${removals[@]}"; do
  IFS=$'\t' read -r repo path branch <<<"$item"
  git -C "$root/$repo" worktree remove "$path" || { echo "slice-setup.sh: could not remove $path" >&2; exit 1; }
  if [ "$branch" != detached ] && ! git -C "$root/$repo" worktree list --porcelain | grep -qxF "branch refs/heads/$branch"; then
    git -C "$root/$repo" branch -D "$branch" >/dev/null && echo "removed $repo worktree and its merged branch $branch"
  fi
done

for repo in "${want[@]}"; do
  git -C "$root/$repo" rev-parse --git-dir >/dev/null 2>&1 || { echo "slice-setup.sh: no main $repo checkout at $root/$repo" >&2; exit 1; }
  git -C "$root/$repo" fetch -q origin || { echo "slice-setup.sh: fetching $repo failed" >&2; exit 1; }
  base="$(base_of "$repo")"; base="${base:-master}"
  if git -C "$root/$repo" rev-parse -q --verify "refs/heads/claude/$name" >/dev/null; then
    echo "slice-setup.sh: $repo already has a branch claude/$name. Pick another name, or ask whose it is." >&2
    exit 1
  fi
  git -C "$root/$repo" worktree add -q "$here/$repo" -b "claude/$name" "origin/$base" || exit 1
  echo "added $repo on claude/$name from origin/$base. Set it up as its AGENTS.md says."
done
