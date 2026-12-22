#!/usr/bin/env bash
# The standard watcher for a slice session. Start it with run_in_background:
# true. It exits only when what it watches has finished, passed or failed, so
# the session is always woken with the result. Its last line is always
# "WATCH: PASS ...", "WATCH: FAIL ..." or "WATCH: TIMEOUT ...".
#
#   bash .claude/scripts/watch.sh pr <repo> <n>        # a PR's checks, until every one has finished
#   bash .claude/scripts/watch.sh run <repo> <run-id>  # one workflow run
#   bash .claude/scripts/watch.sh -- <command...>      # a long job, e.g. -- bash .claude/scripts/heavy.sh -- npm test
#
# <repo> is meta, engine, game, cards or cr (or the full repo name).
# Exits 0 on a pass, 1 on a failure, 2 on a timeout (WATCH_MAX_MINUTES,
# default 180) or a usage error.
#
# Why: a bare `gh pr checks <n> --watch` exits at once when no check has
# started yet, can exit early on a network error, and misses a check that
# starts after the others finished (pr-body after a body edit). A session
# whose watcher had exited, or was a `sleep` loop, was never woken: B2 and
# B3 stalled. This one waits for the checks to appear, for every check the
# repo's ruleset requires, and for a quiet spell after the last one ends. It
# also takes a finished job's own result when GitHub still shows it running.
#
# Test: node --test .claude/scripts/
set -u
OWNER=nhoople
max=$(awk -v m="${WATCH_MAX_MINUTES:-180}" 'BEGIN { printf "%d", m * 60 }')
poll="${WATCH_POLL_SECONDS:-20}"
settle="${WATCH_SETTLE_SECONDS:-45}"
start=$(date +%s)
done_line=""

finish() {  # <code> <line>
  done_line="$2"
  echo "$2"
  exit "$1"
}
trap '[ -n "$done_line" ] || echo "WATCH: FAIL watch.sh stopped before a result (exit $?)"' EXIT

elapsed() { echo $(( $(date +%s) - start )); }
timed_out() { [ "$(elapsed)" -ge "$max" ]; }

repo_name() {
  case "$1" in
    meta|netrunner) echo netrunner ;;
    engine|netrunner-engine) echo netrunner-engine ;;
    game|netrunner-game) echo netrunner-game ;;
    cards|netrunner-cards-data) echo netrunner-cards-data ;;
    cr|netrunner-comprehensive-rules-data) echo netrunner-comprehensive-rules-data ;;
    *) return 1 ;;
  esac
}

usage() { echo "usage: watch.sh pr <repo> <n> | run <repo> <run-id> | -- <command...>" >&2; done_line=usage; exit 2; }

watch_pr() {
  local repo="$1" n="$2" r base required json state quiet_since=""
  r="$OWNER/$repo"
  base="$(gh pr view "$n" -R "$r" --json baseRefName -q .baseRefName 2>/dev/null)" || base=""
  required="$(gh api "repos/$r/rules/branches/${base:-master}" \
    -q '.[] | select(.type == "required_status_checks") | .parameters.required_status_checks[].context' 2>/dev/null)"
  echo "watch.sh: PR $r#$n; required checks: $(paste -sd, - <<<"$required" | sed 's/^$/none/')"
  while :; do
    timed_out && finish 2 "WATCH: TIMEOUT $r#$n after $(( $(elapsed) / 60 )) min; checks: $(gh pr checks "$n" -R "$r" 2>&1 | tr '\t' ' ' | head -20 | tr '\n' ';')"
    state="$(gh pr view "$n" -R "$r" --json state -q .state 2>/dev/null)" || state=""
    # gh exits non-zero while checks run or after one fails; the JSON is still there.
    json="$(gh pr checks "$n" -R "$r" --json name,bucket,completedAt,link 2>/dev/null)"
    local summary
    # shellcheck disable=SC2016  # JavaScript: node expands the ${...}, not the shell
    summary="$(REQUIRED="$required" REPO="$r" node -e '
      let checks = [];
      try { checks = JSON.parse(process.argv[1] || "[]"); } catch {}
      // A check can read as pending for good after its job ended: GitHub leaves
      // the job in_progress with its conclusion and end time set. Then take the
      // result from the job. A running job has no end time, or no conclusion.
      for (const c of checks) {
        const job = /\/actions\/runs\/\d+\/job\/(\d+)/.exec(c.link || "");
        if (c.bucket !== "pending" || !(Date.parse(c.completedAt) > 0) || !job) continue;
        let conclusion = "";
        try {
          conclusion = require("node:child_process").execFileSync("gh", ["api", `repos/${process.env.REPO}/actions/jobs/${job[1]}`, "-q", ".conclusion // \"\""],
            { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
        } catch {}
        if (conclusion) c.bucket = ["success", "neutral", "skipped"].includes(conclusion) ? "pass" : "fail";
      }
      const required = (process.env.REQUIRED || "").split("\n").filter(Boolean);
      const missing = required.filter((n) => !checks.some((c) => c.name === n));
      const pending = checks.filter((c) => c.bucket === "pending");
      const failed = checks.filter((c) => c.bucket === "fail" || c.bucket === "cancel");
      const status = checks.length === 0 || missing.length || pending.length ? "pending" : failed.length ? "fail" : "pass";
      const names = (l) => l.map((c) => c.name).join(", ");
      const text = status === "pending"
        ? `${pending.length} running${missing.length ? `, waiting for ${missing.join(", ")} to start` : ""}${checks.length ? "" : ", no checks yet"}`
        : status === "fail" ? `failed: ${failed.map((c) => `${c.name} ${c.link}`).join(", ")}` : `${checks.length} checks passed (${names(checks)})`;
      console.log(`${status}\t${text}`);
    ' "$json")"
    local status="${summary%%$'\t'*}" text="${summary#*$'\t'}"
    case "$state" in
      CLOSED) finish 1 "WATCH: FAIL $r#$n was closed without merging" ;;
    esac
    if [ "$status" = pending ]; then
      quiet_since=""
    elif [ -z "$quiet_since" ]; then
      # Every check has ended: wait a quiet spell for one that starts late.
      quiet_since=$(date +%s)
    elif [ $(( $(date +%s) - quiet_since )) -ge "$settle" ]; then
      [ "$status" = pass ] && finish 0 "WATCH: PASS $r#$n: $text${state:+ (PR $state)}"
      finish 1 "WATCH: FAIL $r#$n: $text${state:+ (PR $state)}"
    fi
    sleep "$poll"
  done
}

watch_run() {
  local repo="$1" id="$2" r status conclusion
  r="$OWNER/$repo"
  while :; do
    timed_out && finish 2 "WATCH: TIMEOUT run $id in $r after $(( $(elapsed) / 60 )) min"
    gh run watch "$id" -R "$r" --interval "$poll" >/dev/null 2>&1
    read -r status conclusion < <(gh run view "$id" -R "$r" --json status,conclusion -q '"\(.status) \(.conclusion)"' 2>/dev/null)
    if [ "${status:-}" = completed ]; then
      [ "$conclusion" = success ] && finish 0 "WATCH: PASS run $id in $r: $conclusion"
      finish 1 "WATCH: FAIL run $id in $r: $conclusion (gh run view $id -R $r --log-failed)"
    fi
    # gh run watch returned early (a network error, or the run is not there yet).
    sleep "$poll"
  done
}

case "${1:-}" in
  pr)
    [ $# -eq 3 ] || usage
    repo="$(repo_name "$2")" || usage
    watch_pr "$repo" "$3" ;;
  run)
    [ $# -eq 3 ] || usage
    repo="$(repo_name "$2")" || usage
    watch_run "$repo" "$3" ;;
  --)
    shift
    [ $# -gt 0 ] || usage
    echo "watch.sh: running: $*"
    "$@"
    code=$?
    [ "$code" = 0 ] && finish 0 "WATCH: PASS exit 0 after $(( $(elapsed) / 60 )) min: $*"
    finish 1 "WATCH: FAIL exit $code after $(( $(elapsed) / 60 )) min: $*" ;;
  *) usage ;;
esac
