#!/usr/bin/env bash
# Report of the five Netrunner checkouts for /sync. It fetches; it changes nothing.
#
#   bash .claude/skills/sync/status.sh           # the report (step 1 of /sync)
#   bash .claude/skills/sync/status.sh --final   # the report, then fail unless level (the last step)
#   bash .claude/skills/sync/status.sh --pins    # only the pins on origin, as game.engine=v... lines
#
# Exits 1 when a release tag in one of the four repos is not reachable from
# that repo's default branch, unless off-branch-tags.txt lists it with why.
# With --final it also exits 1 unless everything outside running slices is
# level: each main checkout on its default branch, clean, level with origin;
# no local branch and no open claude/* PR without a worktree; the upstream
# clones pulled; and the play-check smoke run on the game's current pins.
# A branch checked out in a worktree belongs to a running slice and is left out.
# A README pin table behind the game's pins is a warning: a slice's done PR moves it.
# So is a new break in the latest weekly full-game report that the engine's
# full-game known list does not hold yet: the coordinator files it.
# So is a Comprehensive Rules version newer than the engine's pin.
# So is what github_checks.py finds: an open security alert, a failed scheduled
# check, or a workflow whose latest finished run failed.
#
# Run it from the workspace or from a meta worktree: it finds the main checkout.
# Test: node --test .claude/skills/sync/
set -u
final=0
pins_only=0
case "${1:-}" in
  --final) final=1 ;;
  --pins) pins_only=1 ;;
  "") ;;
  *) echo "usage: status.sh [--final | --pins]" >&2; exit 2 ;;
esac
here="$(cd "$(dirname "$0")" && pwd)"
# The main checkout's folder, also from a meta worktree (which holds no inner repos).
common="$(git -C "$here" rev-parse --path-format=absolute --git-common-dir 2>/dev/null)"
if [ -n "$common" ]; then root="$(dirname "$common")"; else root="$(cd "$here/../../.." && pwd)"; fi

# A pin as origin's default branch has it after a fetch, not the working tree:
# a main checkout behind origin once showed an old game pin. Empty if unread.
origin_pin() {  # <repo folder> <engine|cards|cr>
  git -C "$root/$1" show "origin/master:data/$2-pin.json" 2>/dev/null | python3 -I -c 'import json, sys
try: print(json.load(sys.stdin)["tag"])
except Exception: pass'
}

# --pins: the engine's and the game's pins on origin, for slice-check.
if [ "$pins_only" = 1 ]; then
  for repo in netrunner-engine netrunner-game; do
    git -C "$root/$repo" fetch -q origin 2>/dev/null || { echo "status.sh --pins: fetching $repo failed, so its pins may be old" >&2; exit 1; }
  done
  for pin in game.engine game.cards game.cr engine.cards engine.cr; do
    repo=netrunner-${pin%%.*}
    echo "$pin=$(origin_pin "$repo" "${pin#*.}")"
  done
  exit 0
fi

failures=()  # fail every run
unlevel=()   # fail with --final
warnings=()

# Branches checked out in a worktree of $1 other than $1 itself, one per line.
worktree_branches() {
  # A worktree whose folder is gone (prunable) holds its branch for no one.
  local dir self line path="" branch=""
  dir="$1"
  self="$(cd "$dir" && pwd -P)"
  { git -C "$dir" worktree list --porcelain; echo; } | while IFS= read -r line; do
    case "$line" in
      "worktree "*) path="${line#worktree }"; branch="" ;;
      "branch refs/heads/"*) branch="${line#branch refs/heads/}" ;;
      prunable*) path="" ;;
      "")
        [ -n "$branch" ] && [ -n "$path" ] && [ -d "$path" ] && [ "$(cd "$path" && pwd -P)" != "$self" ] && echo "$branch"
        branch="" ;;
    esac
  done
}

report() {
  local dir="$1" repo="$2" base="$3"
  echo "== $repo ($dir, base $base)"
  if ! git -C "$dir" rev-parse --git-dir >/dev/null 2>&1; then
    echo "   MISSING checkout"
    unlevel+=("$repo: checkout missing at $dir")
    return
  fi
  git -C "$dir" fetch -q --prune --tags origin 2>/dev/null || echo "   fetch failed"
  if ! git -C "$dir" rev-parse -q --verify "origin/$base" >/dev/null; then
    echo "   no origin/$base"
    unlevel+=("$repo: no origin/$base to compare with")
    return
  fi
  local branch ahead behind
  branch="$(git -C "$dir" rev-parse --abbrev-ref HEAD)"
  ahead="$(git -C "$dir" rev-list --count "origin/$base..$base" 2>/dev/null || echo '?')"
  behind="$(git -C "$dir" rev-list --count "$base..origin/$base" 2>/dev/null || echo '?')"
  echo "   on: $branch | local $base ahead $ahead, behind $behind"
  [ "$branch" != "$base" ] && unlevel+=("$repo: main checkout is on $branch, not $base")
  [ "$ahead" != 0 ] && unlevel+=("$repo: local $base has $ahead commit(s) not on origin")
  [ "$behind" != 0 ] && unlevel+=("$repo: local $base is $behind commit(s) behind origin")
  local dirty
  dirty="$(git -C "$dir" status --porcelain | head -10)"
  if [ -n "$dirty" ]; then
    printf '   uncommitted:\n%s\n' "     ${dirty//$'\n'/$'\n'     }"
    unlevel+=("$repo: uncommitted changes in the main checkout")
  fi
  local inwt b
  inwt="$(worktree_branches "$dir")"
  for b in $(git -C "$dir" for-each-ref --format='%(refname:short)' refs/heads/); do
    [ "$b" = "$base" ] && continue
    [ "$b" = "$branch" ] && continue  # reported above as the checkout's branch
    local up="gone" merged="no" where=""
    git -C "$dir" rev-parse -q --verify "origin/$b" >/dev/null && up="on origin"
    git -C "$dir" merge-base --is-ancestor "$b" "origin/$base" 2>/dev/null && merged="tip in $base"
    if grep -qxF "$b" <<<"$inwt"; then
      where=", in a worktree (a running slice's)"
    else
      unlevel+=("$repo: branch $b has no worktree ($up, $merged): delete it if merged, else find whose it is")
    fi
    echo "   branch $b: $up, $merged, $(git -C "$dir" rev-list --count "origin/$base..$b") commit(s) not in $base$where"
  done
  local num head title prs
  if ! prs="$(gh pr list -R "nhoople/$repo" --state open --json number,headRefName,title \
    -q '.[] | "\(.number)\t\(.headRefName)\t\(.title)"' 2>/dev/null)"; then
    echo "   open PRs: gh failed (not logged in, or offline)"
    unlevel+=("$repo: could not list open PRs with gh, so an open claude/* PR may be missed")
  fi
  while IFS=$'\t' read -r num head title; do
    [ -z "$num" ] && continue
    echo "   open PR #$num $head: $title"
    case "$head" in
      claude/*) grep -qxF "$head" <<<"$inwt" \
        || unlevel+=("$repo: open PR #$num ($head) has no worktree here: merge it, or find the session that owns it") ;;
    esac
  done <<<"$prs"
  local ci
  ci="$(gh run list -R "nhoople/$repo" --branch "$base" --limit 1 --json status,conclusion \
    -q 'if length == 0 then "none (no workflow runs)" else .[0] | "\(.status) \(.conclusion // "")" end' 2>/dev/null)"
  [ -n "$ci" ] && echo "   $base CI: $ci"
  # A release tag off the default branch shipped something the branch may not
  # have (a tag on an unmerged head once leaked hidden ids). The meta repo has no releases.
  if [ "$repo" != netrunner ]; then
    local t
    for t in $(git -C "$dir" tag --list 'v*' --no-merged "origin/$base"); do
      if awk -v r="$repo" -v t="$t" '$1 == r && $2 == t { found = 1 } END { exit !found }' "$here/off-branch-tags.txt" 2>/dev/null; then
        echo "   tag $t: not on $base (listed in off-branch-tags.txt)"
      else
        echo "   tag $t: NOT reachable from origin/$base"
        failures+=("$repo: release tag $t is not reachable from origin/$base. Tag the merge commit on $base; tags here are protected, so if it cannot move, list it in off-branch-tags.txt with why")
      fi
    done
  fi
}

report "$root" netrunner main
report "$root/netrunner-engine" netrunner-engine master
report "$root/netrunner-cards-data" netrunner-cards-data master
report "$root/netrunner-comprehensive-rules-data" netrunner-comprehensive-rules-data master
report "$root/netrunner-game" netrunner-game master

# Inner worktrees inside a meta worktree folder. A slice makes them beside its
# meta worktree; when the folder is reused by a later session they are left over.
echo "== inner worktrees in .claude/worktrees"
found=0
for repo in netrunner-engine netrunner-cards-data netrunner-comprehensive-rules-data netrunner-game; do
  dir="$root/$repo"
  git -C "$dir" rev-parse --git-dir >/dev/null 2>&1 || continue
  path=""
  while IFS= read -r line; do
    case "$line" in
      "worktree "*) path="${line#worktree }"; tip=""; wbranch="detached"; prunable="" ;;
      "HEAD "*) tip="${line#HEAD }" ;;
      "branch refs/heads/"*) wbranch="${line#branch refs/heads/}" ;;
      prunable*) prunable=1 ;;
      "")
        case "$path" in
          "$root/.claude/worktrees/"*)
            found=1
            rel="${path#"$root/"}"
            if [ -n "$prunable" ]; then
              state="its folder is gone"
            else
              changes="$(git -C "$path" status --porcelain 2>/dev/null | grep -c .)"
              merged="not in master"
              git -C "$dir" merge-base --is-ancestor "$tip" origin/master 2>/dev/null && merged="tip in master"
              state="$wbranch, $changes uncommitted, $merged"
            fi
            echo "   $rel: $state"
            if [ -n "$prunable" ]; then
              warnings+=("leftover inner worktree $rel ($state): git -C $repo worktree prune")
            elif [ "$changes" = 0 ] && [ "$merged" = "tip in master" ]; then
              warnings+=("leftover inner worktree $rel ($state): unless a running slice owns it, git -C $repo worktree remove $path")
            fi
            ;;
        esac
        path="" ;;
    esac
  done < <(git -C "$dir" worktree list --porcelain; echo)
done
[ "$found" = 0 ] && echo "   none"

echo "== upstream reference clones (../upstream, read-only)"
up="$root/../upstream"
if [ -d "$up" ]; then
  for d in "$up"/*/; do
    git -C "$d" rev-parse --git-dir >/dev/null 2>&1 || continue
    git -C "$d" fetch -q origin 2>/dev/null || echo "   $(basename "$d"): fetch failed"
    if [ "$(git -C "$d" rev-parse HEAD 2>/dev/null)" != "$(git -C "$d" rev-parse '@{u}' 2>/dev/null)" ]; then
      unlevel+=("upstream clone $(basename "$d") is not at its upstream: pull it (step 4)")
    fi
  done
  # What the fetched changes bring in, and whether they touch our cards or decks.
  python3 -I "$here/upstream_report.py" "$root"
  # The local copy of netrunnerdb.com's rulings page: due after 7 days or a new card set (step 4).
  if [ -d "$up/netrunnerdb-rulings" ]; then
    rul="$(python3 -I "$here/nrdb_rulings.py" --status --copy "$up/netrunnerdb-rulings" \
      --engine "$root/netrunner-engine" --catalog "$up/netrunner-cards-json" 2>&1)"
    echo "   $rul"
    case "$rul" in *"is due"*) unlevel+=("netrunnerdb.com rulings copy is due: refresh it (step 4)") ;; esac
  fi
else
  echo "   none (no ../upstream folder)"
fi

echo "== Comprehensive Rules versions (upstream)"
# Each CR version has a changelog in its source repository, and only the
# changelog shows a rule that was removed. A newer version is a warning, not a
# --final failure: its changelog is read before the pin moves (step 3), which
# is not a sync's work.
cr_pin="$(origin_pin netrunner-engine cr | grep -oE '[0-9]{2}\.[0-9]{2}' | head -1)"
if ! cr_logs="$(gh api repos/rubenpieters/netrunner-comprehensive-rules/contents/data/changelogs --jq '.[].name' 2>/dev/null)"; then
  echo "   gh failed (not logged in, or offline)"
  warnings+=("could not list the Comprehensive Rules' changelogs with gh, so a new CR version may be missed")
else
  # XX.XX.yaml holds the next version's draft entries, so it is not a version.
  cr_versions="$(grep -oE '^[0-9]{2}\.[0-9]{2}\.yaml$' <<<"$cr_logs" | sed 's/\.yaml$//' | sort)"
  if [ -z "$cr_pin" ] || [ -z "$cr_versions" ]; then
    echo "   could not compare (engine's pin: ${cr_pin:-not found}; versions upstream: ${cr_versions:-none found})"
    warnings+=("could not compare the engine's CR pin with the versions upstream, so a new CR version may be missed: check that data/changelogs/ is still where the CR keeps its changelogs")
  else
    cr_new="$(awk -v pin="$cr_pin" '$0 > pin ""' <<<"$cr_versions" | paste -sd' ')"
    if [ -n "$cr_new" ]; then
      echo "   newer than the engine's pin $cr_pin: $cr_new"
      warnings+=("the Comprehensive Rules have a version newer than the engine's pin $cr_pin: $cr_new. Tell Nathaniel; before the pin moves, read its changelog against our decisions and rulings (step 3)")
    else
      echo "   the engine's pin $cr_pin is the newest"
    fi
  fi
fi

echo "== play-check smoke (/sync runs it when the game's pins change)"
smoke="$(python3 -I - "$root" <<'EOF'
import json, sys
root = sys.argv[1]
def tag(name):
    try: return json.load(open(f"{root}/netrunner-game/data/{name}-pin.json"))["tag"]
    except Exception: return None
pins = {k: tag(k) for k in ("engine", "cards", "cr")}
if None in pins.values():
    print("skip\tno game pins to compare"); sys.exit()
now = ", ".join(f"{k} {v}" for k, v in pins.items())
try:
    last = json.load(open(f"{root}/netrunner-game/test-results/play-check-smoke/summary.json"))
except Exception:
    print(f"due\tnever run here; the game pins {now}"); sys.exit()
ran = ", ".join(f"{k} {v}" for k, v in (last.get("pins") or {}).items())
if last.get("pins") != pins:
    print(f"due\tlast run on {ran or 'unknown pins'}; the game now pins {now}")
elif last.get("ended") not in ("done", "budget"):
    print(f"due\tthe last run on {now} ended {last.get('ended')}: {str(last.get('detail', ''))[:200]}")
else:
    print(f"ok\tran on {now}: ended {last.get('ended')} after {last.get('steps')} steps")
EOF
)"
echo "   ${smoke#*$'\t'}"
[ "${smoke%%$'\t'*}" = due ] && unlevel+=("play-check smoke is due (${smoke#*$'\t'}): node .claude/skills/play-check/play-check.mjs --smoke")

echo "== pin table (README.md on origin/main) against the game's pins on origin"
# A plan slice reports its new pins and the coordinator moves the table in the
# PR that records the slice done (docs/git-hygiene.md, Releases), so the table
# may lag a release until that PR merges: a warning, never a failure.
# skill-paths.mjs --pins is the one reader of the table (the Skill check uses it).
# The table on origin/main (fetched above), so an unpulled main checkout does not
# show a lag the done PR already closed.
# shellcheck disable=SC2016  # JavaScript: node expands the ${...}, not the shell
table="$(git -C "$root" show origin/main:README.md 2>/dev/null | node --input-type=module -e '
  const { readmePins } = await import(process.argv[1]);
  const text = await new Promise((done) => { let s = ""; process.stdin.on("data", (d) => (s += d)).on("end", () => done(s)); });
  for (const [k, v] of Object.entries(readmePins(text))) console.log(`${k}=${v}`);
' "$here/../../../.github/scripts/skill-paths.mjs" 2>/dev/null)"
lag=""
if [ -z "$table" ]; then
  echo "   no pin table read from README.md"
else
  for key in engine cards cr; do
    want="$(sed -n "s/^$key=//p" <<<"$table")"
    have="$(origin_pin netrunner-game "$key")"
    echo "   $key: table $want | game pins ${have:-?}"
    [ -n "$have" ] && [ "$want" != "$have" ] && lag="$lag${lag:+; }$key $want in the table, $have in the game"
  done
fi
[ -n "$lag" ] && warnings+=("the README pin table differs from the game's pins ($lag): the coordinator's done PR for the slice that released moves it; if no slice is being recorded, move it in a meta PR")

echo "== GitHub alerts and failed checks (all five repos)"
# Warnings, not --final failures: a fix is its own PR, not a sync's work.
gh_found="$(python3 -I "$here/github_checks.py" 2>/dev/null)"
[ -z "$gh_found" ] && gh_found="warning: github_checks.py printed nothing, so a security alert or a failed check may be missed"
while IFS= read -r line; do
  case "$line" in
    "warning: "*) echo "   ${line#warning: }"; warnings+=("${line#warning: }") ;;
    *) echo "   $line" ;;
  esac
done <<<"$gh_found"

echo "== weekly full-game report (netrunner-engine issue)"
# The weekly full-game run (the engine's .github/workflows/full-games.yml)
# comments its report on the open "Weekly report: full-game playouts" issue.
# The report's first line is a hidden marker naming the breaks after step 200
# that the engine's full-game known list did not hold (TL-full-games-known).
# One still missing from that list on origin/master is a warning until the
# coordinator files it under its area and adds it to the list. A warning, not
# a --final failure: it is CR audit work waiting to be filed, not a checkout
# off level, and /sync cannot file it.
fg_title="Weekly report: full-game playouts"
fg_num=""
fg_report=""
if ! fg_num="$(gh issue list -R nhoople/netrunner-engine --state open --search "\"$fg_title\" in:title" \
  --json number,title -q "map(select(.title == \"$fg_title\")) | first | .number // empty" 2>/dev/null)"; then
  fg_num=""
  echo "   gh failed (not logged in, or offline)"
  warnings+=("could not list the engine's issues with gh, so a new break in the weekly full-game report may be missed")
elif [ -z "$fg_num" ]; then
  echo "   no open issue titled \"$fg_title\""
elif ! fg_report="$(gh issue view "$fg_num" -R nhoople/netrunner-engine --json body,comments \
  -q '[.body] + [.comments[].body] | map(select(. != null and startswith("Full-game playouts ("))) | last // ""' 2>/dev/null)"; then
  fg_report=""
  echo "   issue #$fg_num: gh failed reading it"
  warnings+=("could not read netrunner-engine issue #$fg_num with gh, so a new break in the weekly full-game report may be missed")
elif [ -z "$fg_report" ]; then
  echo "   issue #$fg_num: no report on it yet"
fi
if [ -n "$fg_report" ]; then
  fg="$(FG_REPORT="$fg_report" python3 -I - "$root" <<'PY'
import json, os, re, subprocess, sys
root, text = sys.argv[1], os.environ["FG_REPORT"]
run = re.search(r"/actions/runs/(\d+)", text)
run = f"run {run.group(1)}" if run else "run unknown"
marker = re.search(r"<!-- full-games-known: new=(\S*) -->", text)
if not marker:
    print(f"warn\t{run}\tthe latest report has no new-break line (its merge failed, or it predates the known list): read it")
    sys.exit()
new = [k for k in marker.group(1).split(",") if k]
shown = subprocess.run(["git", "-C", f"{root}/netrunner-engine", "show",
                        "origin/master:tests/fixtures/playout-seeds-full-games.json"],
                       capture_output=True, text=True)
listed = set()
if shown.returncode == 0:
    listed = {f"{e['format']}#{e['deckSeed']}#{e['code']}" for e in json.loads(shown.stdout)["entries"]}
unfiled = [k for k in new if k not in listed]
if not new:
    print(f"ok\t{run}\tnothing new")
elif not unfiled:
    print(f"ok\t{run}\t{len(new)} new break(s), all on the known list on origin/master since")
else:
    names = ", ".join(k.replace("#", " ") for k in unfiled[:10]) + (" and more" if len(unfiled) > 10 else "")
    print(f"new\t{run}\t{len(unfiled)} new break(s) not on the full-game known list on origin/master: {names}")
PY
)"
  IFS=$'\t' read -r fg_state fg_run fg_text <<<"$fg"
  [ -z "${fg_state:-}" ] && { fg_state=warn; fg_run="run unknown"; fg_text="status.sh could not read the latest report: read the issue"; }
  echo "   issue #$fg_num, $fg_run: $fg_text"
  case "$fg_state" in
    new) warnings+=("the weekly full-game report (netrunner-engine issue #$fg_num, $fg_run) lists $fg_text. The coordinator files each under its area in the CR audit's findings.md and adds it to the known list (npm run playouts:full -- --merge <the run's full-games-*.json> --write-known)") ;;
    warn) warnings+=("the weekly full-game report (netrunner-engine issue #$fg_num, $fg_run): $fg_text") ;;
  esac
fi

echo "== pins"
python3 -I - "$root" <<'EOF'
import json, sys, subprocess
root = sys.argv[1]
def tag(path):
    # On origin's master (fetched above), not the working tree.
    repo, _, file = path.partition("/")
    r = subprocess.run(["git", "-C", f"{root}/{repo}", "show", f"origin/master:{file}"], capture_output=True, text=True)
    try: return json.loads(r.stdout)["tag"]
    except Exception as e: return f"? ({e.__class__.__name__})"
def latest(repo):
    # The highest v* tag by version, not `git describe` on master: a release
    # tag can sit beside master (v1.148.5 was tagged on its release branch
    # when GitHub failed the merge), and describe would skip it.
    r = subprocess.run(["git", "-C", f"{root}/{repo}", "tag", "--list", "v*", "--sort=-v:refname"],
                       capture_output=True, text=True)
    tags = r.stdout.split()
    return tags[0] if tags else "?"
print(f"   engine latest tag {latest('netrunner-engine')} | game pins engine {tag('netrunner-game/data/engine-pin.json')}")
print(f"   cards latest tag {latest('netrunner-cards-data')} | engine pins cards {tag('netrunner-engine/data/cards-pin.json')} | game pins cards {tag('netrunner-game/data/cards-pin.json')}")
print(f"   CR latest tag {latest('netrunner-comprehensive-rules-data')} | engine pins CR {tag('netrunner-engine/data/cr-pin.json')}")
r = subprocess.run(["git", "-C", f"{root}/netrunner-engine", "log", "--oneline",
                    f"{latest('netrunner-engine')}..origin/master", "--", "src/"], capture_output=True, text=True)
n = len([l for l in r.stdout.splitlines() if l.strip()])
print(f"   engine src/ commits on master since latest tag: {n}")

# Docs should link the pin table, not restate current versions. Flag tracked
# Markdown lines that state a current pin by version (the phrasings that
# drifted before), outside the pin table and the history and plan records.
import re
skip = re.compile(r"^(README\.md|docs/history\.md|docs/plans/|tests/)")
pinword = re.compile(r"(Pins today|\| \*\*Current\*\* \||pinned to tag|pins this tag|[Ff]loor today|Shipped floor|Current floor:\*\* \*\*`v|Floor:\*\* `?v1|Floor `v1)")
ver = re.compile(r"`?v1\.\d+\.\d+`?")
hits = []
for repo in ["", "netrunner-engine", "netrunner-cards-data", "netrunner-comprehensive-rules-data", "netrunner-game"]:
    path = f"{root}/{repo}" if repo else root
    files = subprocess.run(["git", "-C", path, "ls-files", "*.md"], capture_output=True, text=True).stdout.split()
    for f in files:
        if not repo and skip.match(f):
            continue
        if repo and f.startswith("tests/"):
            continue
        try:
            lines = open(f"{path}/{f}", encoding="utf-8", errors="ignore").read().splitlines()
        except OSError:
            continue
        for i, line in enumerate(lines, 1):
            if ver.search(line) and pinword.search(line):
                hits.append(f"{repo or 'netrunner'}/{f}:{i}")
print(f"   docs restating a pinned version: {len(hits)}" + ("" if not hits else " (link the pin table instead)"))
for h in hits[:15]:
    print(f"     {h}")
EOF

echo "== result"
for w in "${warnings[@]}"; do echo "   warning: $w"; done
for f in "${failures[@]}"; do echo "   FAIL: $f"; done
if [ "$final" = 1 ]; then
  for u in "${unlevel[@]}"; do echo "   NOT LEVEL: $u"; done
fi
if [ "${#failures[@]}" -gt 0 ] || { [ "$final" = 1 ] && [ "${#unlevel[@]}" -gt 0 ]; }; then
  echo "   Not level. /sync is not finished until this passes."
  exit 1
fi
if [ "$final" = 1 ]; then
  echo "   Level: every checkout matches GitHub, outside running slices' worktrees."
else
  echo "   No release tag is off its default branch. ${#unlevel[@]} thing(s) not level yet (status.sh --final fails on them)."
fi
