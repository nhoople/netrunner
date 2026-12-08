#!/usr/bin/env bash
# Run a heavy job (a full test suite, the full fuzz, full games) only when no
# other heavy job is running on this machine. One full engine suite already
# uses every core, so two at once each run at half speed and push timing
# tests into timeouts. The limit is one at a time (Nathaniel, 2026-12-07);
# NETRUNNER_HEAVY_JOBS=2 allows two.
#
#   bash .claude/scripts/heavy.sh -- npm test
#   bash .claude/scripts/heavy.sh --label "engine suite" -- npm test
#
# It waits for a free slot, says who holds the slots while it waits, runs
# the command, and exits with the command's exit code. Run it with
# run_in_background (or through watch.sh) so the session is woken when it
# ends. The slots are flock(1) locks, released when the job exits, even when
# it is killed. Every worktree and session on this machine shares them.
#
# Test: node --test .claude/scripts/
set -u
label=""
while [ $# -gt 0 ]; do
  case "$1" in
    --label) label="$2"; shift 2 ;;
    --) shift; break ;;
    *) echo "usage: heavy.sh [--label <text>] -- <command...>" >&2; exit 2 ;;
  esac
done
[ $# -gt 0 ] || { echo "usage: heavy.sh [--label <text>] -- <command...>" >&2; exit 2; }
command -v flock >/dev/null || { echo "heavy.sh: flock (util-linux) is not installed" >&2; exit 2; }

slots="${NETRUNNER_HEAVY_JOBS:-1}"
case "$slots" in [1-9]) ;; *) echo "heavy.sh: NETRUNNER_HEAVY_JOBS must be 1 to 9, not $slots" >&2; exit 2 ;; esac
dir="${HEAVY_LOCK_DIR:-${XDG_RUNTIME_DIR:-/tmp}/netrunner-heavy-jobs}"
mkdir -p "$dir"
what="${label:-$*}"

holders() {
  local i
  for i in $(seq 0 $((slots - 1))); do
    [ -s "$dir/slot-$i.info" ] && echo "   slot $i: $(cat "$dir/slot-$i.info")"
  done
}

start=$(date +%s)
said=0
got=""
while [ -z "$got" ]; do
  for i in $(seq 0 $((slots - 1))); do
    exec {fd}>>"$dir/slot-$i.lock"
    if flock -n "$fd"; then got=$i; break; fi
    exec {fd}>&-
  done
  [ -n "$got" ] && break
  if [ "$said" = 0 ]; then
    echo "heavy.sh: waiting for a heavy-job slot ($slots on this machine) for: $what"
    holders
    said=1
  fi
  if [ "$slots" = 1 ]; then
    exec {fd}>>"$dir/slot-0.lock"
    flock "$fd" && got=0
  else
    sleep 5
  fi
done

info="$dir/slot-$got.info"
printf '%s, pid %s, in %s, since %s\n' "$what" "$$" "$PWD" "$(date '+%H:%M:%S')" > "$info"
trap 'rm -f "$info"' EXIT
waited=$(( $(date +%s) - start ))
[ "$said" = 1 ] && echo "heavy.sh: got slot $got after ${waited}s"
"$@"
