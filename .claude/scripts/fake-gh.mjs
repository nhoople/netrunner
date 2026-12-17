// A stand-in `gh` for the tests in this folder, so they run offline.
// fakeGh(rules) writes a `gh` into a new folder and returns { dir, env }:
// put dir first on PATH. Each rule is { match, out, err, code }: `match` is a
// regex source tested against the arguments joined by spaces; `out` is a
// string or a list of strings given on successive calls (the last repeats);
// `err` is written to stderr on every call.
// The first rule that matches answers; no match exits 1 with "no fake".
import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export function fakeGh(rules) {
  const dir = mkdtempSync(join(tmpdir(), "fake-gh-"));
  writeFileSync(join(dir, "rules.json"), JSON.stringify(rules));
  writeFileSync(
    join(dir, "gh"),
    `#!/usr/bin/env node
const fs = require("node:fs");
const path = require("node:path");
const dir = ${JSON.stringify(dir)};
const rules = JSON.parse(fs.readFileSync(path.join(dir, "rules.json"), "utf8"));
const args = process.argv.slice(2).join(" ");
fs.appendFileSync(path.join(dir, "calls.log"), args + "\\n");
const i = rules.findIndex((r) => new RegExp(r.match).test(args));
if (i < 0) { process.stderr.write("no fake for: " + args + "\\n"); process.exit(1); }
const r = rules[i];
const count = path.join(dir, "count-" + i);
const n = fs.existsSync(count) ? Number(fs.readFileSync(count, "utf8")) : 0;
fs.writeFileSync(count, String(n + 1));
const outs = Array.isArray(r.out) ? r.out : [r.out ?? ""];
process.stdout.write(outs[Math.min(n, outs.length - 1)]);
if (r.err) process.stderr.write(r.err);
process.exit(Array.isArray(r.code) ? r.code[Math.min(n, r.code.length - 1)] : (r.code ?? 0));
`,
  );
  chmodSync(join(dir, "gh"), 0o755);
  return { dir, env: { ...process.env, PATH: `${dir}:${process.env.PATH}` } };
}
