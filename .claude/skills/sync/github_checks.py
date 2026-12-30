#!/usr/bin/env python3
"""What GitHub found wrong in the five repos that no checkout shows.

    python3 -I .claude/skills/sync/github_checks.py

For each repo: open security alerts (Dependabot and secret scanning), open
"Scheduled check failed" issues, and each workflow whose latest finished run on
the default branch failed. The latest run overall is not enough: a weekly
check's failure is hidden by the next CI run (the 200-seed playouts,
2026-12-28).

It only reads. status.sh runs it for /sync, and a coordinator runs it before
starting a slice. Lines that start "warning: " need someone; it exits 0 either
way, since none of them is a checkout off level. A read that fails is a
warning too, never silence.
"""

import json
import subprocess
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone

REPOS = {
    "netrunner": "main",
    "netrunner-engine": "master",
    "netrunner-cards-data": "master",
    "netrunner-comprehensive-rules-data": "master",
    "netrunner-game": "master",
}
FAILED = {"failure", "timed_out", "startup_failure", "action_required"}
# A cancelled or skipped run says nothing, so the one before it counts.
SAYS_NOTHING = {"cancelled", "skipped", "stale", "neutral"}


def get(path):
    r = subprocess.run(["gh", "api", path], capture_output=True, text=True, timeout=60)
    if r.returncode != 0:
        raise RuntimeError("gh failed")
    return json.loads(r.stdout)


def dependabot(repo, _base):
    # One package can have several alerts: one line, the worst severity first.
    order = ["critical", "high", "medium", "low"]
    packages = {}
    for a in get(f"repos/nhoople/{repo}/dependabot/alerts?state=open&per_page=100"):
        v = a["security_vulnerability"]
        fix = (v.get("first_patched_version") or {}).get("identifier")
        packages.setdefault(a["dependency"]["package"]["name"], []).append(
            (order.index(v["severity"]), a["dependency"].get("scope") or "unknown", fix)
        )
    for name, found in sorted(packages.items(), key=lambda p: min(f[0] for f in p[1])):
        fixes = ", ".join(sorted({f[2] for f in found if f[2]})) or "no version yet"
        scopes = "/".join(sorted({f[1] for f in found}))
        yield f"{len(found)} open security alert(s) for {name} ({order[min(f[0] for f in found)]}, {scopes} use), fixed in {fixes}"


def secrets(repo, _base):
    # The kind and number only: never the secret.
    for a in get(f"repos/nhoople/{repo}/secret-scanning/alerts?state=open&per_page=100&hide_secret=true"):
        yield f"open secret alert #{a['number']} ({a.get('secret_type_display_name') or a.get('secret_type')})"


def scheduled(repo, _base):
    for i in get(f"repos/nhoople/{repo}/issues?state=open&per_page=100"):
        if "pull_request" not in i and i["title"].startswith("Scheduled check failed"):
            yield f"open issue #{i['number']}: {i['title']}"


def dependabot_runs(repo, base, workflow_id):
    # GitHub runs every Dependabot job under one workflow, so its latest run
    # says nothing about the others: a weekly Actions update that passed hid
    # failed npm security updates (the game, 2026-12). Judge each kind of job
    # by itself. A job is named "npm_and_yarn in /. for ws, vite - Update #1";
    # one with no "for" is the scheduled update. A job for named packages
    # counts only while one of them has an open alert: once the package is
    # fixed another way, Dependabot does not run it again. A scheduled update
    # not run for 35 days is no longer scheduled (they run at least monthly).
    old = (datetime.now(timezone.utc) - timedelta(days=35)).isoformat()
    alerted = {a["dependency"]["package"]["name"] for a in get(f"repos/nhoople/{repo}/dependabot/alerts?state=open&per_page=100")}
    seen = set()
    for r in get(f"repos/nhoople/{repo}/actions/workflows/{workflow_id}/runs?branch={base}&status=completed&per_page=100")["workflow_runs"]:
        if r["conclusion"] in SAYS_NOTHING:
            continue
        job, _, names = r["name"].split(" - Update #")[0].partition(" for ")
        jobs = {(job, n) for n in names.split(", ") if n in alerted} if names else {(job, "")}
        new = jobs - seen
        seen |= jobs
        if not names and r["created_at"] < old:
            continue
        if new and r["conclusion"] in FAILED:
            what = ", ".join(sorted(n for _, n in new if n)) or "its scheduled update"
            yield f"Dependabot's latest run for {what} ({job}) ended {r['conclusion']} ({r['created_at'][:10]}), so it may not open a PR for it: {r['html_url']}"


def workflows(repo, base):
    for w in get(f"repos/nhoople/{repo}/actions/workflows?per_page=100")["workflows"]:
        if w["state"] != "active":
            continue
        if w.get("path") == "dynamic/dependabot/dependabot-updates":
            yield from dependabot_runs(repo, base, w["id"])
            continue
        runs = get(f"repos/nhoople/{repo}/actions/workflows/{w['id']}/runs?branch={base}&status=completed&per_page=10")
        said = [r for r in runs["workflow_runs"] if r["conclusion"] not in SAYS_NOTHING]
        if runs["workflow_runs"] and not said:
            yield f"none of the last {len(runs['workflow_runs'])} \"{w['name']}\" runs on {base} passed or failed (cancelled or skipped), so a failure before them may be missed"
        elif said and said[0]["conclusion"] in FAILED:
            r = said[0]
            yield f"the latest finished \"{w['name']}\" run on {base} ended {r['conclusion']} ({r['created_at'][:10]}): {r['html_url']}"


CHECKS = [
    ("Dependabot alerts", dependabot),
    ("secret alerts", secrets),
    ("scheduled-check issues", scheduled),
    ("workflow runs", workflows),
]


def run(job):
    repo, base, what, check = job
    lines = []
    try:
        for line in check(repo, base):
            lines.append(f"{repo}: {line}")
    except Exception as e:  # reported beside what was found before it, not hidden
        lines.append(f"{repo}: could not read all its {what} ({type(e).__name__}), so a problem there may be missed")
    return lines


def main():
    jobs = [(repo, base, what, check) for repo, base in REPOS.items() for what, check in CHECKS]
    with ThreadPoolExecutor(max_workers=8) as pool:
        found = [line for lines in pool.map(run, jobs) for line in lines]
    for line in found:
        print(f"warning: {line}")
    if not found:
        print("nothing open: no security alert, no failed scheduled check, no failed workflow")


if __name__ == "__main__":
    main()
