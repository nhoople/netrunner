#!/usr/bin/env bash
# Lint this repo's GitHub workflows (actionlint) and shell scripts (shellcheck).
# actionlint also runs shellcheck on the shell inside each workflow's `run:`.
# The `Workflow lint` check runs this on every PR; run it the same way by hand:
#
#   bash .github/scripts/lint.sh
#
# A finding that is meant to be there gets a `# shellcheck disable=SCxxxx`
# comment with its reason, on the line before.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."

for tool in actionlint shellcheck; do
  command -v "$tool" >/dev/null || { echo "lint.sh: $tool is not installed" >&2; exit 2; }
done

failed=0
actionlint || failed=1

scripts=()
while IFS= read -r file; do scripts+=("$file"); done < <(git ls-files -- '*.sh')
[ "${#scripts[@]}" -gt 0 ] || { echo "lint.sh: found no shell scripts to check" >&2; exit 2; }
shellcheck -- "${scripts[@]}" || failed=1

[ "$failed" = 0 ] && echo "The workflows and ${#scripts[@]} shell scripts are clean."
exit "$failed"
