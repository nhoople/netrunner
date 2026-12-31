#!/usr/bin/env node
// PreToolUse hook (Bash): when a session runs a heavy job directly (a full
// test suite, the full visibility fuzz, full games or playouts, a mutation
// run) instead of through .claude/scripts/heavy.sh, refuse the command and
// say how to run it through heavy.sh.
//
// heavy.sh lets one heavy job run on this machine at once: one full engine
// suite already uses every core, so two at once each run at half speed and
// push timing tests into timeouts. Only the brief asked sessions to use it
// (TL-slice-check, meta #614). Unlike wait-nudge this one refuses rather
// than reminds, because a reminder arrives after the job has already
// started. A refused command costs one retry, wrapped in heavy.sh.
//
// Covered: npm test (or npx vitest) with no test file or folder given, or
// with two or more folders, or with `tests` or `tests/state`, in the engine;
// the engine's field check (scripts/field-check.ts); any npm test in the game,
// whose script runs every test file even when given one; npm run test:jnet and
// test:browser; the visibility fuzz; playouts and full games; the engine push
// gate run (scripts/push-gate.mjs; its `--check` is light); the ability fire
// rebuild (scripts/update-ability-fire.ts; its `--from` is light); Stryker. A
// command that already goes through heavy.sh, including
// `watch.sh -- bash heavy.sh -- ...`, passes.
//
// Several folders count since 2026-12-31: two pairs of runs naming 4 to 7
// folders each, beside a full suite, slowed it from about 170 s to 292 s. Any
// number of test files, with one folder at most, stays free. Folders that the
// shell fills in (a variable, `$(...)`, braces, `*`) are not counted.
//
// `tests/state` holds 844 of the engine's 1,301 test files. Beside a full
// suite, it slowed the suite from about 170 s to 286 s, and the field check
// slowed it to about 370 s (2026-12-31): each pair took longer than in turn.
//
// Stryker is refused even through heavy.sh: it never runs on this machine
// (one local run took about 7 hours; TL-test-speed-2). The refusal points
// to CI, where a dispatch of the engine's ci.yml with a mutation_scope
// measures a mutation change (netrunner-engine docs/mutation-scores.md).
//
// A vitest run that looks for test files from `/` is refused the same way,
// even with a test file named. Vitest follows links while it looks, and
// /proc links back to `/` many times over, so it searches until node runs out
// of memory (four scratch tests died so between 2026-11-28 and 2026-12-18).
//
// Test: node --test .claude/hooks/

import { basename, resolve } from "node:path";

const HEAVY_SCRIPTS = {
  "test:jnet": "the engine's jnet suite",
  "test:browser": "the game's browser tests",
  "fuzz:visibility": "the visibility fuzz",
  playouts: "the seeded playouts",
  "playouts:nightly": "the 200-seed playouts",
  "playouts:full": "the full-game run",
};
const HEAVY_FILES = {
  "visibility-fuzz.ts": "the visibility fuzz",
  "full-games.ts": "the full-game run",
  "playouts.ts": "the seeded playouts",
  "field-check.ts": "the engine's field check (it runs most of the suite)",
};
// Vitest flags that take a value as the next word, so that word is not a
// test file filter.
// npm flags that take a value as the next word.
const NPM_VALUE_FLAGS = new Set(["--loglevel", "--workspace", "-w", "--userconfig", "--cache"]);
const VITEST_VALUE_FLAGS = new Set([
  "-c", "--config", "-r", "--root", "--dir", "-t", "--testNamePattern", "--reporter",
  "--outputFile", "--project", "--shard", "--pool", "--maxWorkers", "--minWorkers", "--environment",
]);

// Split a command line into words and separators, honouring quotes. Good
// enough for the commands sessions type; not a full shell parser.
function lex(cmd) {
  const out = [];
  let word = null;
  for (let i = 0; i < cmd.length; i++) {
    const c = cmd[i];
    if (c === "'" || c === '"') {
      const end = cmd.indexOf(c, i + 1);
      const stop = end < 0 ? cmd.length : end;
      word = (word ?? "") + cmd.slice(i + 1, stop);
      i = stop;
    } else if (c === "\\" && i + 1 < cmd.length) {
      word = (word ?? "") + cmd[++i];
    } else if (/\s/.test(c) && c !== "\n") {
      if (word !== null) out.push(word), (word = null);
    } else if (c === "&" && (cmd[i - 1] === ">" || cmd[i + 1] === ">")) {
      word = (word ?? "") + c; // 2>&1, &>log: a redirection, not a separator
    } else if (/[;&|\n()]/.test(c)) {
      if (word !== null) out.push(word), (word = null);
      if (out.at(-1)?.sep) continue;
      out.push({ sep: true });
    } else {
      word = (word ?? "") + c;
    }
  }
  if (word !== null) out.push(word);
  // Segments: runs of words between separators.
  const segs = [[]];
  for (const t of out) t.sep ? segs.push([]) : segs.at(-1).push(t);
  return segs.filter((s) => s.length);
}

// Drop redirections (`> log`, `2>&1`, `2>/dev/null`), which are not arguments.
function dropRedirections(words) {
  const out = [];
  for (let i = 0; i < words.length; i++) {
    const t = words[i];
    if (/^(\d*|&)(>>?|<)(&\d+)?$/.test(t)) {
      if (!/&\d+$/.test(t)) i++;
    } else if (!/^(\d*|&)(>>?|<)./.test(t)) out.push(t);
  }
  return out;
}

// Drop the wrappers that run the rest of the line as a command.
function unwrap(words) {
  let w = dropRedirections(words);
  for (;;) {
    while (w.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(w[0])) w = w.slice(1);
    const [head] = w;
    if (["time", "nice", "exec", "command", "env"].includes(head)) {
      w = w.slice(1);
      while (w[0]?.startsWith("-")) w = w.slice(1);
    } else if (head === "timeout") {
      w = w.slice(1);
      while (w[0]?.startsWith("-")) w = w.slice(1);
      w = w.slice(1); // the duration
    } else return w;
  }
}

const isScript = (word, name) => basename(word ?? "") === name;

// Stryker, through any wrapper: refused outright, not sent to heavy.sh.
const MUTATION = "a mutation run";
// Vitest looking for test files from `/`: refused outright too.
const WHOLE_DISK = "a vitest run that searches the whole disk";
const NEVER = new Set([MUTATION, WHOLE_DISK]);

// What heavy job a segment runs, or null. `dir` is the folder it runs in.
function heavyJob(words, dir, depth) {
  const w = unwrap(words);
  if (!w.length) return null;
  const [head, ...rest] = w;
  // bash heavy.sh ... / bash watch.sh -- ... / bash -c "..."
  if (head === "bash" || head === "sh" || head.endsWith(".sh")) {
    const args = head.endsWith(".sh") ? w : rest;
    if (args[0] === "-c" && args[1] !== undefined) return depth < 4 ? heavyIn(args[1], dir, depth + 1) : null;
    if (isScript(args[0], "heavy.sh")) {
      const at = args.indexOf("--");
      const job = at < 0 ? null : heavyJob(args.slice(at + 1), dir, depth + 1);
      return NEVER.has(job) ? job : null;
    }
    if (isScript(args[0], "watch.sh")) {
      const at = args.indexOf("--");
      return at < 0 ? null : heavyJob(args.slice(at + 1), dir, depth + 1);
    }
    return null;
  }
  if (head === "npm") {
    let d = dir;
    const args = [];
    for (let i = 0; i < rest.length; i++) {
      if ((rest[i] === "--prefix" || rest[i] === "-C") && rest[i + 1]) d = resolve(d, rest[++i]);
      else if (NPM_VALUE_FLAGS.has(rest[i])) i++;
      else args.push(rest[i]);
    }
    const sub = args.find((a) => !a.startsWith("-"));
    const afterSub = args.slice(args.indexOf(sub) + 1);
    let script = null;
    let scriptArgs = [];
    if (sub === "test" || sub === "t" || sub === "tst") {
      script = "test";
      scriptArgs = afterSub;
    } else if (sub === "run" || sub === "run-script") {
      script = afterSub.find((a) => !a.startsWith("-")) ?? null;
      scriptArgs = afterSub.slice(afterSub.indexOf(script) + 1);
    }
    if (!script) return null;
    if (HEAVY_SCRIPTS[script]) return HEAVY_SCRIPTS[script];
    if (script.startsWith("mutate:")) return MUTATION;
    if (script !== "test") return null;
    if (inGame(d)) return "the game's full test suite (its npm test runs every test file, even when given one)";
    // npm passes words after the script name to it, with or without `--`.
    return vitestJob(scriptArgs.filter((a) => a !== "--"), d);
  }
  if (head === "npx" || head === "pnpm" || head === "yarn") return heavyJob(rest.filter((a) => a !== "--yes" && a !== "-y"), dir, depth + 1);
  const tool = basename(head);
  if (tool === "vitest") return vitestJob(rest[0] === "run" ? rest.slice(1) : rest, dir);
  if (tool === "stryker") return MUTATION;
  if (tool === "tsx" || tool === "node") {
    const file = rest.find((a) => !a.startsWith("-"));
    if (file && HEAVY_FILES[basename(file)]) return HEAVY_FILES[basename(file)];
    if (file && /(?:^|\/)scripts\/push-gate\.mjs$/.test(file) && !rest.includes("--check"))
      return "the engine push gate (the full suite, the generated tables and the repo checks)";
    // Without --from it runs the whole suite. Run beside a push gate, it slowed
    // the gate into five test timeouts (engine #1290, 2026-12-22).
    if (isScript(file, "update-ability-fire.ts") && !rest.includes("--from"))
      return "the ability fire rebuild (the full suite; the engine push gate already does it)";
    if (file && /^stryker(\.js)?$/.test(basename(file))) return MUTATION;
    // The game's npm test script; the meta repo's `node --test` runs are light.
    if (tool === "tsx" && rest.includes("--test") && rest.some((a) => a.includes("**"))) return "the full test suite";
    return null;
  }
  return null;
}

// What heavy job a vitest run with these arguments is, or null.
function vitestJob(args, dir) {
  if (searchFolder(args, dir) === "/") return WHOLE_DISK;
  const names = testNames(args);
  if (!names.length) return "the full test suite";
  // A --root or --dir elsewhere has its own files: a scratch test's folder.
  if (searchFolder(args, dir) === resolve(dir)) {
    if (names.some((n) => WHOLE_SUITE.test(n))) return "the full test suite";
    if (names.some((n) => STATE_TESTS.test(n))) return "`tests/state` (two thirds of the engine's test files)";
  }
  return new Set(names.filter(isFolder)).size > 1 ? "a batch of several test folders" : null;
}

// The folder vitest looks for test files in: --dir, else --root, else `dir`.
// Vitest reads a relative --dir from `dir` too, not from --root.
function searchFolder(args, dir) {
  const value = (...flags) => {
    for (let i = 0; i < args.length; i++) {
      if (flags.includes(args[i])) return args[i + 1] ?? "";
      const flag = flags.find((f) => args[i].startsWith(`${f}=`));
      if (flag) return args[i].slice(flag.length + 1);
    }
    return "";
  };
  return resolve(dir, value("--dir") || value("--root", "-r"));
}

// The test files, folders and name filters that vitest arguments give.
function testNames(args) {
  const names = [];
  for (let i = 0; i < args.length; i++) {
    if (VITEST_VALUE_FLAGS.has(args[i])) i++;
    else if (!args[i].startsWith("-")) names.push(args[i].replace(/^\.\//, "").replace(/\/+$/, ""));
  }
  return names;
}

// A path whose last part has no dot: `tests/state/run`, not `rez.test.ts` or `rez`.
const isFolder = (name) => /\/[^/.]+$/.test(name);

// Names that cover every test file (`.` and `./` do too), and the largest folder.
const WHOLE_SUITE = /^\.?$|^(.*\/netrunner-engine[^/]*\/)?tests$/;
const STATE_TESTS = /^(.*\/netrunner-engine[^/]*\/)?tests\/state$|^state$/;

const inGame = (dir) => dir.split("/").includes("netrunner-game");

// The first heavy job a command line runs outside heavy.sh, or null.
function heavyIn(cmd, cwd, depth = 0) {
  let dir = cwd;
  for (const seg of lex(cmd)) {
    if ((seg[0] === "cd" || seg[0] === "pushd") && seg[1]) {
      dir = resolve(dir, seg[1]);
      continue;
    }
    const job = heavyJob(seg, dir, depth);
    if (job) return job;
  }
  return null;
}

let raw = "";
process.stdin.on("data", (c) => (raw += c));
process.stdin.on("end", () => {
  let input;
  try { input = JSON.parse(raw); } catch { process.exit(0); }
  if (input.tool_name !== "Bash") process.exit(0);
  const job = heavyIn(input.tool_input?.command ?? "", input.cwd ?? process.cwd());
  if (!job) process.exit(0);
  const reason = job === MUTATION ?
    "This runs Stryker on this machine. Never run Stryker or a `mutate:` script locally, not even through heavy.sh: one local run took about 7 hours. " +
    "Measure a mutation change in CI: dispatch the engine's ci.yml on your branch with a mutation_scope " +
    "(`gh workflow run ci.yml --ref <branch> -f mutation_scope=\"<files>\"`; netrunner-engine docs/mutation-scores.md). A pull request's own `mutation` job already mutates its changed lines." :
    job === WHOLE_DISK ?
    "This vitest run searches the whole disk for test files, and runs out of memory before it runs any, even with one test file named. " +
    "For a scratch test outside the repo, give the test's own folder as the root, and run it from the inner repo: " +
    "`npx vitest run --root <the test file's folder> <the test file's name>`. Add `--silent=false` to see its console.log output." :
    `This runs ${job} directly. Run it through the heavy-job lock, so only one heavy job runs on this machine at once: ` +
    "`bash .claude/scripts/heavy.sh -- <command>` from the meta worktree's root, or `bash ../.claude/scripts/heavy.sh -- <command>` from an inner repo, " +
    "with run_in_background: true, or `bash .claude/scripts/watch.sh -- bash .claude/scripts/heavy.sh -- <command>`. " +
    "For a chain, wrap it whole: `heavy.sh -- bash -c '<chain>'`. heavy.sh waits for a running job and says whose it is. " +
    "One engine test file or folder (`npm test -- tests/<folder>/<file>.test.ts`) does not need it, nor do several files; several folders do, and so does `tests/state`.";
  process.stdout.write(JSON.stringify({
    hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: reason },
  }));
  process.exit(0);
});
