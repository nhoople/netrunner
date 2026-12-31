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
# When the job ends, one line on stderr gives the highest CPU temperature, the
# lowest free memory and how long the CPU was throttled while it ran, read
# every 2 seconds. A cooling problem (dust, a failing fan) shows up there.
# What this machine does not report is left out.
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
stats="$dir/slot-$got.stats"
printf '%s, pid %s, in %s, since %s\n' "$what" "$$" "$PWD" "$(date '+%H:%M:%S')" > "$info"
trap 'rm -f "$info" "$stats"' EXIT
waited=$(( $(date +%s) - start ))
[ "$said" = 1 ] && echo "heavy.sh: got slot $got after ${waited}s"

root="${HEAVY_SYS_ROOT:-}"  # tests point this at a made-up /sys and /proc
temp_file=""
for name in "$root"/sys/class/hwmon/hwmon*/name; do
  [ -r "$name" ] || continue
  case "$(cat "$name")" in coretemp|k10temp) temp_file="${name%/name}/temp1_input"; break ;; esac
done

# One line: temperature in millidegrees, free memory in kB; - when unknown.
reading() {
  local temp="" mem="" key value
  [ -n "$temp_file" ] && read -r temp < "$temp_file"
  while read -r key value _; do
    [ "$key" = MemAvailable: ] && { mem="$value"; break; }
  done < "$root/proc/meminfo"
  echo "${temp:--} ${mem:--}"
}

# Milliseconds throttled since boot, one line per core and package counter.
throttled() { cat "$root"/sys/devices/system/cpu/cpu[0-9]*/thermal_throttle/*_throttle_total_time_ms 2>/dev/null; }

report() {
  local readings throttling
  readings="$(awk '
    $1 != "-" && (!t || $1 > hot) { hot = $1; t = 1 }
    $2 != "-" && (!m || $2 < low) { low = $2; m = 1 }
    END {
      if (t) printf ", CPU at most %.0f C", hot / 1000
      if (m) printf ", at least %.1f GB memory free", low / 1048576
    }' "$stats" 2>/dev/null)"
  throttling="$(paste <(echo "$throttled_before") <(throttled) | awk '
    NF == 2 { n = 1; if ($2 - $1 > most) most = $2 - $1 }
    END { if (n) print (most > 0 ? sprintf(", throttled for %.1f s", most / 1000) : ", no throttling") }')"
  [ -n "$readings$throttling" ] && echo "heavy.sh: $what ended$readings$throttling"
}

throttled_before="$(throttled)"
# The sampler lets go of the lock, so a killed heavy.sh still frees its slot.
{ reading > "$stats"; } 2>/dev/null
( exec {fd}>&-; while sleep 2 && [ -d "/proc/$$" ]; do reading; done ) >> "$stats" 2>/dev/null &
sampler=$!

"$@"
code=$?
kill "$sampler" 2>/dev/null
wait "$sampler" 2>/dev/null
report >&2
exit "$code"
