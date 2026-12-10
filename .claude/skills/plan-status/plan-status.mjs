#!/usr/bin/env node
// Reads the roadmap (docs/roadmap.md) and the active plans in docs/plans/*.md,
// and reports where each stands.
// The plan format is in docs/how-we-work.md (Plan). This script is the one
// reader of it: the plan check in CI, the progress visual in chat, and the
// pinned status page all come from here.
//
//   node .claude/skills/plan-status/plan-status.mjs           JSON on stdout
//   node .claude/skills/plan-status/plan-status.mjs --check   fail on format problems
//   node .claude/skills/plan-status/plan-status.mjs --out DIR write DIR/plan-status.json
//        (plans, slices, waiting, findings, path, weeks, known, leftovers) for the status page
//   node .claude/skills/plan-status/plan-status.mjs --report   the known failures by area,
//        the open findings in finished areas and the findings by week, as text
//   node .claude/skills/plan-status/plan-status.mjs --read PLAN [--section NAME] [--slice ID] [--findings AREA]
//        prints only those parts of one plan (each may repeat), so a coordinator
//        need not read the whole plan and findings file; with none, lists its sections
//   --plans DIR reads another folder, and the roadmap.md beside it
//   --engine DIR reads the engine's known failures from DIR (default: the
//        netrunner-engine checkout inside the meta checkout)
//
// Known failures come from the engine's generated table,
// tests/generated/known-failures-by-area.json, in the local netrunner-engine
// checkout, which /sync keeps level with its master. Not the README pin's tag:
// the lists change on master with each area's PR, and a release lags them.
// The findings by week come from the git history of each plan's findings.

import { readFileSync, readdirSync, existsSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname, basename, resolve, relative } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../../..');

export const PLAN_STATUSES = ['not started', 'active', 'paused', 'done'];
export const SLICE_STATUSES = ['done', 'running', 'next', 'to do', 'dropped'];
export const FINDING_STATUSES = ['open', 'fixed', 'dropped'];
// A slice that can still fix a finding (docs/how-we-work.md, Findings).
export const STILL_TO_RUN = ['to do', 'next', 'running'];
const REQUIRED = ['Where it stands', 'Waiting on you', 'Done'];

// Markdown to plain text, for labels.
export function plain(s) {
  // Code spans are set aside first, so asterisks inside them (`src/**/*.ts`) survive.
  const code = [];
  return s
    .replace(/`([^`]*)`/g, (_, c) => `\u0000${code.push(c) - 1}\u0000`)
    .replace(/~~/g, '')
    .replace(/\*\*|__/g, '')
    .replace(/(^|[^*])\*([^*]+)\*/g, '$1$2')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\s+/g, ' ')
    .replace(/\u0000(\d+)\u0000/g, (_, i) => code[i])
    .trim();
}

const FENCE = /^\s*(```|~~~)/;

function splitRow(line) {
  const cells = line.trim().replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/);
  return cells.map((c) => c.trim());
}

// Sections by "## " heading; each holds its lines, with "### " groups kept inline.
// Headings inside code fences are text. A name used twice is listed in out.duplicates.
function sections(text) {
  const out = new Map();
  out.duplicates = [];
  let name = null;
  let fenced = false;
  for (const line of text.split('\n')) {
    if (FENCE.test(line)) fenced = !fenced;
    const h = !fenced && /^## (.+?)\s*$/.exec(line);
    if (h) {
      name = h[1];
      if (out.has(name)) out.duplicates.push(name);
      else out.set(name, []);
    } else if (name) out.get(name).push(line);
  }
  return out;
}

// Tables in a block of lines, each tagged with the nearest "### " heading above it.
// Lines that start with "|" but belong to no table (a line of text cut them off
// from their header) are listed in found.stray, by index.
function tables(lines, defaultGroup) {
  const found = [];
  found.stray = [];
  let group = defaultGroup;
  let i = 0;
  let fenced = false;
  while (i < lines.length) {
    if (FENCE.test(lines[i])) fenced = !fenced;
    if (fenced) {
      i++;
      continue;
    }
    const h = /^### (.+?)\s*$/.exec(lines[i]);
    if (h) group = plain(h[1]);
    if (/^\|/.test(lines[i]) && i + 1 < lines.length && /^\|[\s:|-]+\|\s*$/.test(lines[i + 1])) {
      const header = splitRow(lines[i]).map(plain);
      const rows = [];
      let j = i + 2;
      while (j < lines.length && /^\|/.test(lines[j])) {
        rows.push({ cells: splitRow(lines[j]), line: j });
        j++;
      }
      found.push({ group, header, rows, line: i });
      i = j;
      continue;
    }
    if (/^\|/.test(lines[i])) found.stray.push(i);
    i++;
  }
  return found;
}

// A findings row moved on from a finished area keeps a note in its Area cell:
// "14 Run flow (moved from area 2)". It counts under its new area.
export function findingGroup(cell) {
  return plain(cell).replace(/(\s*\(moved from [^)]*\))+\s*$/i, '');
}

// The slice id a findings group or a known-failure tag names: "14 Run flow" and
// "area 14" are "14"; "Cut B (cleanup)" and "cut B" are "Cut B". Null for a
// group that names no area ("Tooling", "RF (fidelity)").
export function areaId(text) {
  const t = plain(text);
  const cut = /^cut ([A-Z]\d?)\b/i.exec(t);
  if (cut) return `Cut ${cut[1].toUpperCase()}`;
  const n = /^(?:area )?(\d+[a-z]?)(?=\s|$)/i.exec(t);
  return n ? n[1].toLowerCase() : null;
}

// The area or cut an id is a part of, for an area or cut run as slices:
// "5a" is part of "5", "Cut A1" of "Cut A". Null for an id that is not a part.
export function partOf(id) {
  const m = /^(\d+)[a-z]$/.exec(id || '') || /^(Cut [A-Z])\d$/.exec(id || '');
  return m ? m[1] : null;
}

// Findings tables in blocks of lines ({ name, lines }): counts by status and
// group, and each row. A table with no Area column belongs to its plan as a
// whole (planOwned).
function readFindings(sources, problems) {
  const findings = { open: 0, fixed: 0, dropped: 0, byGroup: {} };
  const rows = [];
  for (const { name, lines } of sources) {
    const found = tables(lines, 'Findings');
    // One problem per run of stray lines.
    for (const [k, i] of found.stray.entries()) {
      if (found.stray[k - 1] === i - 1) continue;
      let end = k;
      while (found.stray[end + 1] === found.stray[end] + 1) end++;
      const at = end > k ? `lines ${i + 1}–${found.stray[end] + 1}` : `line ${i + 1}`;
      problems.push(`${at} of ${name} ${end > k ? 'are table rows' : 'is a table row'} outside a table: a line of text above cut them off from the header, so they are not read. Move the text out of the table`);
    }
    for (const t of found) {
      const si = col(t.header, ['status']);
      if (si < 0) {
        problems.push(`a findings table (line ${t.line + 1}) has no Status column`);
        continue;
      }
      const fi = col(t.header, ['finding']);
      const ai = col(t.header, ['area']);
      const planOwned = ai < 0;
      for (const r of t.rows) {
        const s = plain(r.cells[si] || '').toLowerCase();
        if (!FINDING_STATUSES.includes(s)) {
          problems.push(`finding "${plain(r.cells[0]).slice(0, 40)}" has status "${s}", not one of: ${FINDING_STATUSES.join(', ')}`);
          continue;
        }
        findings[s]++;
        const g = findingGroup(r.cells[planOwned ? 0 : ai] || '');
        findings.byGroup[g] ??= { open: 0, fixed: 0, dropped: 0 };
        findings.byGroup[g][s]++;
        rows.push({ group: g, area: areaId(g), status: s, finding: fi >= 0 ? plain(r.cells[fi] || '') : '', planOwned });
      }
    }
  }
  return { findings, rows };
}

function col(header, names) {
  return header.findIndex((h) => names.includes(h.toLowerCase()));
}

// "Where it stands": the status line, then a short paragraph.
function readWhere(secs, problems) {
  let status = null;
  let updated = null;
  let summary = '';
  const where = secs.get('Where it stands');
  if (where) {
    const body = where.join('\n').trim();
    const m = /^\*\*Status:\*\* ([a-z ]+)\. Updated (\d{4}-\d{2}-\d{2})\.\s*$/m.exec(body);
    if (!m) {
      problems.push('"Where it stands" needs a line "**Status:** <status>. Updated YYYY-MM-DD."');
    } else {
      status = m[1];
      updated = m[2];
      if (!PLAN_STATUSES.includes(status)) problems.push(`plan status "${status}" is not one of: ${PLAN_STATUSES.join(', ')}`);
      summary = plain(body.replace(m[0], ''));
    }
    const words = summary.split(' ').filter(Boolean).length;
    if (words > 120) problems.push(`"Where it stands" is ${words} words; keep it to a short paragraph (120 at most)`);
  }
  return { status, updated, summary };
}

// "Waiting on you": bullets with a bold question and a recommended answer, or "Nothing."
function readWaiting(secs, slug, problems) {
  const waiting = [];
  const wait = secs.get('Waiting on you');
  if (!wait) return waiting;
  const body = wait.join('\n').trim();
  // A bullet runs on through its indented continuation lines.
  const items = [];
  for (const l of body.split('\n')) {
    if (/^- /.test(l)) items.push(l);
    else if (items.length && /^\s+\S/.test(l)) items[items.length - 1] += ' ' + l.trim();
  }
  if (!items.length && body !== 'Nothing.') problems.push('"Waiting on you" holds bullets, or the one word "Nothing."');
  for (const item of items) {
    if (/~~/.test(item)) problems.push('"Waiting on you" has a crossed-out item; move the answer to "Decisions for a human" and delete it here');
    const q = /^- \*\*(.+?)\*\*\s*(.*)$/.exec(item);
    if (!q) {
      problems.push(`"Waiting on you" item does not start with a bold question: ${item.slice(0, 60)}`);
      continue;
    }
    // The answer runs from "Recommended:" to the sentence end before "Blocks:", or to the end.
    const rec = /Recommended: (.+?)[.!?]?(?=\s+Blocks:|\s*$)/.exec(q[2]);
    if (!rec) problems.push(`"Waiting on you" item has no "Recommended: …." answer: ${plain(q[1]).slice(0, 60)}`);
    waiting.push({ plan: slug, question: plain(q[1]), detail: plain(q[2]), recommended: rec ? plain(rec[1]) : '' });
  }
  return waiting;
}

// Sections in the order a plan needs them first; also used by the roadmap.
function checkOrderAndRequired(secs, required, problems) {
  for (const name of secs.duplicates) problems.push(`two "## ${name}" sections; give one another name`);
  for (const name of required) {
    if (!secs.has(name)) problems.push(`no "## ${name}" section`);
  }
  const order = [...secs.keys()];
  if (order[0] !== 'Where it stands') problems.push('"## Where it stands" must be the first section');
  if (order[1] !== 'Waiting on you') problems.push('"## Waiting on you" must come right after "Where it stands"');
}

function checkNotYetDecided(secs, problems) {
  const nyd = secs.get('Not yet decided');
  if (nyd && nyd.some((l) => /^- .*~~/.test(l))) {
    problems.push('"Not yet decided" has crossed-out items; decided ones belong in "Decisions for a human" only');
  }
}

export function readPlan(file) {
  const text = readFileSync(file, 'utf8');
  const slug = basename(file, '.md');
  const problems = [];
  const title = plain((/^# (.+)$/m.exec(text) || [, slug])[1]);
  const secs = sections(text);

  checkOrderAndRequired(secs, REQUIRED, problems);

  text.split('\n').forEach((line, n) => {
    if (/^\*Revised \d{4}-\d{2}-\d{2}/.test(line)) {
      problems.push(`line ${n + 1}: a "*Revised" history line. Rewrite "Where it stands" instead; history is in git and the PRs`);
    }
  });

  const { status, updated, summary } = readWhere(secs, problems);
  const waiting = readWaiting(secs, slug, problems);

  // Not yet decided: open questions only.
  checkNotYetDecided(secs, problems);

  // Slices
  const slices = [];
  const sl = secs.get('Slices');
  const sliceTables = sl ? tables(sl, 'Slices').filter((t) => col(t.header, ['status']) >= 0) : [];
  if (!sliceTables.length && status !== 'not started') {
    problems.push('"## Slices" needs at least one table with a Status column (a plan with no slices yet is "not started")');
  }
  for (const t of sliceTables) {
    const si = col(t.header, ['status']);
    const pi = col(t.header, ['pr', 'prs']);
    // The first column is the id; a later Slice, Session, Area or Name column is its name.
    const ni = col(t.header, ['slice', 'session', 'area', 'name']);
    for (const r of t.rows) {
      const s = plain(r.cells[si] || '').toLowerCase();
      if (!SLICE_STATUSES.includes(s)) {
        problems.push(`slice "${plain(r.cells[0])}" has status "${s}", not one of: ${SLICE_STATUSES.join(', ')}`);
      }
      if (s === 'done' && pi >= 0 && !plain(r.cells[pi] || '')) {
        problems.push(`slice "${plain(r.cells[0])}" is done but names no PR`);
      }
      slices.push({
        plan: slug,
        group: t.group,
        id: plain(r.cells[0]),
        name: ni > 0 ? plain(r.cells[ni] || '') : '',
        status: s,
        pr: pi >= 0 ? plain(r.cells[pi] || '') : '',
        order: slices.length,
      });
    }
  }

  // Findings: a "## Findings" section, or docs/plans/<slug>/findings.md.
  const sources = [];
  if (secs.has('Findings')) sources.push({ name: '"## Findings"', lines: secs.get('Findings') });
  const side = join(dirname(file), slug, 'findings.md');
  if (existsSync(side)) sources.push({ name: `${slug}/findings.md`, lines: readFileSync(side, 'utf8').split('\n') });
  const { findings, rows } = readFindings(sources, problems);

  // Open findings left in an area whose slice is done. Each moves on to the
  // next area that touches its code, or to the next paired cut's cleanup.
  const done = new Set(slices.filter((s) => s.status === 'done').map((s) => areaId(s.id)).filter(Boolean));
  // An area or cut split into parts (5a, 5b; Cut A1, Cut A2) is finished
  // when every part is.
  for (const id of [...done]) {
    const whole = partOf(id);
    if (!whole) continue;
    const parts = slices.map((s) => areaId(s.id)).filter((a) => partOf(a) === whole);
    if (parts.every((a) => done.has(a))) done.add(whole);
  }
  findings.doneAreaOpen = rows
    .filter((r) => r.status === 'open' && r.area && done.has(r.area))
    .map(({ area, group, finding }) => ({ area, group, finding }));

  // Every open finding names what will fix it (docs/how-we-work.md, Findings):
  // its group is an area or cut with a slice still to run ("14 Run flow",
  // "Cut B (cleanup)"; an area cut into parts while any part is), or the id
  // of such a slice ("TL-leftovers-2"). A findings table with no Area column
  // belongs to its plan, which owns its rows while it has a slice still to run.
  const toRun = slices.filter((s) => STILL_TO_RUN.includes(s.status));
  const runIds = new Set(toRun.map((s) => s.id));
  const runAreas = new Set(toRun.map((s) => areaId(s.id)).filter(Boolean));
  for (const a of [...runAreas]) if (partOf(a)) runAreas.add(partOf(a));
  const owned = (r) => (r.planOwned ? toRun.length > 0 : runIds.has(r.group) || (r.area !== null && runAreas.has(r.area)));
  for (const r of rows.filter((x) => x.status === 'open' && !owned(x))) {
    const what = r.planOwned ? `"${r.finding.slice(0, 60)}"` : `"${r.finding.slice(0, 60)}" under "${r.group}"`;
    problems.push(
      r.planOwned
        ? `open finding ${what} has no owner: plan ${slug} has no slice to do, next or running left. Move it to the plan that will fix it, as docs/how-we-work.md (Findings) says`
        : `open finding ${what} has no owner${r.area && done.has(r.area) ? `: area ${r.area} is finished, and a finished area keeps no open findings` : ''}. Put it under an area or cut with a slice to do, next or running, or the id of such a slice (a rework slice such as "4-rework" when several are left in one finished area), with a "(moved from …)" note, as docs/how-we-work.md (Findings) says`,
    );
  }

  return { slug, file: `docs/plans/${slug}.md`, title, status, updated, summary, waiting, slices, findings, problems };
}

// The Monday (UTC) of the week a date falls in, as YYYY-MM-DD.
export function weekOf(date) {
  const d = new Date(date);
  const day = (d.getUTCDay() + 6) % 7;
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day)).toISOString().slice(0, 10);
}

function git(cwd, args) {
  return execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 << 20 });
}

// Open, fixed and dropped findings at the end of each week, from the git
// history of the plan file and its findings.md: the last commit of each week
// that touched either, read with the same parser. The current week is the
// working tree. Empty when there is no git history (a shallow CI checkout
// has one commit, so it shows one week).
export function findingsByWeek(file) {
  const slug = basename(file, '.md');
  const dir = dirname(resolve(file));
  let top;
  try {
    top = git(dir, ['rev-parse', '--show-toplevel']).trim();
  } catch {
    return [];
  }
  const paths = [relative(top, resolve(file)), relative(top, join(dir, slug, 'findings.md'))];
  const lastOfWeek = new Map();
  for (const line of git(top, ['log', '--format=%H %cI', '--', ...paths]).split('\n').filter(Boolean)) {
    const [sha, date] = line.split(' ');
    const week = weekOf(date);
    if (!lastOfWeek.has(week)) lastOfWeek.set(week, sha); // git log is newest first
  }
  const countAt = (read) => {
    const sources = [];
    const planText = read(paths[0]);
    if (planText) {
      const f = sections(planText).get('Findings');
      if (f) sources.push({ name: '"## Findings"', lines: f });
    }
    const side = read(paths[1]);
    if (side) sources.push({ name: 'findings.md', lines: side.split('\n') });
    const { findings } = readFindings(sources, []);
    return { open: findings.open, fixed: findings.fixed, dropped: findings.dropped };
  };
  const show = (sha) => (path) => {
    try {
      return git(top, ['show', `${sha}:${path}`]);
    } catch {
      return '';
    }
  };
  const weeks = [...lastOfWeek].map(([week, sha]) => ({ plan: slug, week, ...countAt(show(sha)) }));
  const now = { plan: slug, week: weekOf(new Date()), ...countAt((path) => (existsSync(join(top, path)) ? readFileSync(join(top, path), 'utf8') : '')) };
  const rest = weeks.filter((w) => w.week !== now.week);
  return [...rest, now].filter((w) => w.open + w.fixed + w.dropped > 0).sort((a, b) => a.week.localeCompare(b.week));
}

// The engine's known failures by area (tests/generated/known-failures-by-area.json,
// which the engine's tests keep current). Each tag ("area 14", "cut B") is
// matched to a slice of the plan whose slices list the areas; a tag whose
// slice is done, or that names no slice, is a problem: the engine's list of
// open areas has fallen behind the plan.
export const AREAS_GROUP = 'Areas, in run order';

export function readKnownFailures(engineDir, plans = []) {
  const file = join(engineDir, 'tests/generated/known-failures-by-area.json');
  if (!existsSync(file)) return null;
  const table = JSON.parse(readFileSync(file, 'utf8'));
  let source = engineDir;
  try {
    source = `netrunner-engine ${git(engineDir, ['describe', '--tags', '--always']).trim()}`;
  } catch {}
  const plan = plans.find((p) => p.slices.some((s) => s.group === AREAS_GROUP));
  const slices = new Map((plan?.slices || []).filter((s) => s.group === AREAS_GROUP).map((s) => [areaId(s.id), s]));
  // A tag for an area run as slices ("area 5", slices 5a, 5b, 5c) counts
  // against the first of its slices not done, or its first when all are.
  const real = new Set(slices.keys());
  for (const [id, s] of [...slices]) {
    const whole = partOf(id);
    if (!whole || real.has(whole)) continue;
    const cur = slices.get(whole);
    if (!cur || (cur.status === 'done' && s.status !== 'done')) slices.set(whole, s);
  }
  const rows = [];
  const problems = [];
  for (const [list, counts] of Object.entries(table.lists)) {
    for (const [tag, count] of Object.entries(counts)) {
      const id = tag === 'none' ? null : areaId(tag);
      const slice = id ? slices.get(id) : null;
      rows.push({ list, area: id ?? 'none', name: slice?.name || '', status: slice?.status || '', count });
      if (!slice) problems.push(`${count} ${list} entries name "${tag}", which is not a slice under "${AREAS_GROUP}"${plan ? ` in ${plan.file}` : ''}`);
      else if (slice.status === 'done') problems.push(`${count} ${list} entries name "${tag}", whose slice is done`);
    }
  }
  // In the plan's run order, then the lists in the table's order; "none" last.
  const at = (r) => slices.get(r.area)?.order ?? Infinity;
  const lists = Object.keys(table.lists);
  rows.sort((a, b) => at(a) - at(b) || lists.indexOf(a.list) - lists.indexOf(b.list));
  return { source, plan: plan?.slug || null, total: table.total, rows, problems };
}

// Parts of one plan, so a coordinator reads only what it needs rather than the
// whole plan and findings file. Each request is { section }, { slice } or
// { findings }; the result is the parts as markdown, in the order asked.
// - section: one "## " section, by its heading.
// - slice: the row of a slice table whose id is this, with its table's header
//   and its "### " group.
// - findings: the findings rows (the plan's "## Findings" and its
//   findings.md) whose Area cell names this area, cut or slice id, with each
//   table's header. Area "5" includes its parts 5a–5d.
// With no request, it lists the plan's sections and their sizes.
// Throws when a request matches nothing, naming what there is.
export function readParts(file, requests = []) {
  const text = readFileSync(file, 'utf8');
  const slug = basename(file, '.md');
  const secs = sections(text);
  if (!requests.length) {
    const sideFile = join(dirname(file), slug, 'findings.md');
    const out = [`${relative(root, file) || file}: ${text.length.toLocaleString('en-US')} characters. Sections:`];
    for (const [name, lines] of secs) out.push(`- ${name} (${lines.join('\n').length.toLocaleString('en-US')})`);
    if (existsSync(sideFile)) out.push(`- findings.md (${readFileSync(sideFile, 'utf8').length.toLocaleString('en-US')})`);
    return out.join('\n');
  }
  const out = [];
  const tableText = (lines, t, rows) => [lines[t.line], lines[t.line + 1], ...rows.map((r) => lines[r.line])].join('\n');
  for (const req of requests) {
    if (req.section !== undefined) {
      const want = req.section.toLowerCase();
      const name = [...secs.keys()].find((n) => n.toLowerCase() === want);
      if (!name) throw new Error(`No section "${req.section}" in ${slug}. Its sections: ${[...secs.keys()].join('; ')}.`);
      out.push(`## ${name}\n\n${secs.get(name).join('\n').trim()}`);
    } else if (req.slice !== undefined) {
      const want = req.slice.toLowerCase();
      const lines = secs.get('Slices') || [];
      const hits = [];
      for (const t of tables(lines, 'Slices').filter((x) => col(x.header, ['status']) >= 0)) {
        const rows = t.rows.filter((r) => plain(r.cells[0] || '').toLowerCase() === want);
        if (rows.length) hits.push(`### ${t.group}\n\n${tableText(lines, t, rows)}`);
      }
      if (!hits.length) throw new Error(`No slice "${req.slice}" in the Slices tables of ${slug}.`);
      out.push(...hits);
    } else if (req.findings !== undefined) {
      const want = findingGroup(req.findings).toLowerCase();
      const wantArea = areaId(req.findings);
      const matches = (cell) => {
        const g = findingGroup(cell);
        if (g.toLowerCase() === want) return true;
        const a = areaId(g);
        return wantArea !== null && a !== null && (a === wantArea || partOf(a) === wantArea);
      };
      const sources = [];
      if (secs.has('Findings')) sources.push({ name: '## Findings', lines: secs.get('Findings') });
      const sideFile = join(dirname(file), slug, 'findings.md');
      if (existsSync(sideFile)) sources.push({ name: `${slug}/findings.md`, lines: readFileSync(sideFile, 'utf8').split('\n') });
      let count = 0;
      for (const { name, lines } of sources) {
        for (const t of tables(lines, 'Findings')) {
          const ai = col(t.header, ['area']);
          if (ai < 0) continue;
          const rows = t.rows.filter((r) => matches(r.cells[ai] || ''));
          if (!rows.length) continue;
          count += rows.length;
          out.push(`${name}, ${t.group}:\n\n${tableText(lines, t, rows)}`);
        }
      }
      if (!count) throw new Error(`No findings rows under "${req.findings}" in ${slug}.`);
    }
  }
  return out.join('\n\n');
}

export function readPlans(dir) {
  return readdirSync(dir)
    .filter((f) => f.endsWith('.md'))
    .sort()
    .map((f) => readPlan(join(dir, f)));
}

// The roadmap (docs/roadmap.md) is the one overall plan. It has no slices: its
// "Order of work" is a numbered list of plans, the path to version 1. Each step
// links the plan it runs, or links none while that plan is not written yet.
const ROADMAP_REQUIRED = ['Where it stands', 'Waiting on you', 'Order of work', 'Decisions', 'Not yet decided'];

export function readRoadmap(file, plans = []) {
  const problems = [];
  if (!existsSync(file)) return { file, status: null, updated: null, summary: '', waiting: [], path: [], problems: ['no roadmap file'] };
  const text = readFileSync(file, 'utf8');
  const secs = sections(text);
  checkOrderAndRequired(secs, ROADMAP_REQUIRED, problems);
  const { status, updated, summary } = readWhere(secs, problems);
  const waiting = readWaiting(secs, 'roadmap', problems);
  checkNotYetDecided(secs, problems);

  // Decisions: a table with a Date column, each row dated.
  const dec = secs.get('Decisions');
  if (dec) {
    const t = tables(dec, 'Decisions').find((x) => col(x.header, ['date']) >= 0);
    if (!t) problems.push('"## Decisions" needs a table with a Date column');
    else {
      const di = col(t.header, ['date']);
      for (const r of t.rows) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(plain(r.cells[di] || ''))) {
          problems.push(`decision "${plain(r.cells[di + 1] || '').slice(0, 40)}" has no YYYY-MM-DD date`);
        }
      }
    }
  }

  // Order of work: "1. [Plan](plans/<slug>.md) ..." steps.
  const byslug = Object.fromEntries(plans.map((p) => [p.slug, p]));
  const path = [];
  const order = secs.get('Order of work') || [];
  for (const line of order) {
    const m = /^(\d+)\. (.+)$/.exec(line);
    if (!m) continue;
    const link = /\[([^\]]+)\]\((?:\.\/)?plans\/(done\/)?([a-z0-9-]+)\.md(?:#[^)]*)?\)/.exec(m[2]);
    const text = plain(m[2]);
    let plan = null;
    let state = 'not written';
    let title = '';
    if (link) {
      plan = link[3];
      if (link[2]) state = 'done';
      else if (byslug[plan]) {
        state = byslug[plan].status || 'not started';
        title = byslug[plan].title;
      } else problems.push(`"Order of work" step ${m[1]} links plans/${plan}.md, which is not a plan in docs/plans`);
    }
    // A linked plan goes by its own title; an unwritten step by its words up to the first stop.
    const label = title || (link ? plain(link[1]) : text.split(/[.:]\s/)[0].replace(/[.:]$/, ''));
    path.push({ step: Number(m[1]), label, detail: text, plan, title, status: state, current: false });
  }
  if (secs.has('Order of work') && !path.length) problems.push('"## Order of work" needs a numbered list of steps');
  path.forEach((s, i) => {
    if (s.step !== i + 1) problems.push(`"Order of work" step ${s.step} is out of order; number the steps 1, 2, 3`);
  });
  // The current step is the first one not done.
  const cur = path.find((s) => s.status !== 'done');
  if (cur) cur.current = true;

  return { file, status, updated, summary, waiting, path, problems };
}

function main() {
  const args = process.argv.slice(2);
  for (const flag of ['--plans', '--out', '--engine']) {
    const at = args.indexOf(flag);
    if (at >= 0 && !args[at + 1]) {
      console.error(`${flag} needs a folder after it. Usage is at the top of plan-status.mjs.`);
      process.exit(2);
    }
  }
  const ei = args.indexOf('--engine');
  const engineDir = ei >= 0 ? resolve(args[ei + 1]) : join(root, 'netrunner-engine');
  const pi = args.indexOf('--plans');
  const dir = pi >= 0 ? resolve(args[pi + 1]) : join(root, 'docs/plans');

  const ri = args.indexOf('--read');
  if (ri >= 0) {
    const name = args[ri + 1];
    if (!name || name.startsWith('--')) {
      console.error('--read needs a plan: its slug (cr-audit-standardization-program) or its file. Usage is at the top of plan-status.mjs.');
      process.exit(2);
    }
    const file = existsSync(name) && name.endsWith('.md') ? resolve(name) : join(dir, `${name.replace(/\.md$/, '')}.md`);
    const requests = [];
    for (let i = 0; i < args.length; i++) {
      const kind = { '--section': 'section', '--slice': 'slice', '--findings': 'findings' }[args[i]];
      if (!kind) continue;
      if (args[i + 1] === undefined || args[i + 1].startsWith('--')) {
        console.error(`${args[i]} needs a value. Usage is at the top of plan-status.mjs.`);
        process.exit(2);
      }
      requests.push({ [kind]: args[++i] });
    }
    try {
      console.log(readParts(file, requests));
    } catch (e) {
      console.error(e.message);
      process.exit(2);
    }
    return;
  }

  const plans = readPlans(dir);
  const roadmapFile = join(dir, '..', 'roadmap.md');
  const roadmap = readRoadmap(roadmapFile, plans);
  roadmap.file = 'docs/roadmap.md';

  if (args.includes('--check')) {
    let bad = 0;
    for (const p of [roadmap, ...plans]) {
      for (const msg of p.problems) {
        console.log(`${p.file}: ${msg}`);
        bad++;
      }
    }
    if (bad) {
      console.log(`\n${bad} problem(s). The plan format is in docs/how-we-work.md, under Plan.`);
      process.exit(1);
    }
    console.log(`The roadmap and ${plans.length} plans follow the format.`);
    return;
  }

  const known = readKnownFailures(engineDir, plans);
  const weeks = plans.flatMap((p) => (p.findings.open + p.findings.fixed + p.findings.dropped ? findingsByWeek(join(dir, `${p.slug}.md`)) : []));
  const leftovers = plans.flatMap((p) => p.findings.doneAreaOpen.map((r) => ({ plan: p.slug, ...r })));

  if (args.includes('--report')) {
    console.log(report({ known, weeks, leftovers }));
    return;
  }

  const oi = args.indexOf('--out');
  if (oi >= 0) {
    const out = resolve(args[oi + 1]);
    mkdirSync(out, { recursive: true });
    const source = readFileSync(fileURLToPath(import.meta.url), 'utf8');
    const meta = [
      { label: 'plan-status.mjs', value: source, type: 'code', lang: 'javascript' },
      { label: 'Input', value: 'docs/roadmap.md and docs/plans/*.md in nhoople/netrunner' },
      { label: 'Known failures', value: known ? `tests/generated/known-failures-by-area.json in ${known.source}` : 'no netrunner-engine checkout' },
      { label: 'Generated', value: new Date().toISOString() },
    ];
    const rows = {
      plans: plans.map((p) => ({
        plan: p.slug,
        title: p.title,
        status: p.status,
        updated: p.updated,
        summary: p.summary,
        waiting: p.waiting.length,
        slices: p.slices.length,
        done: p.slices.filter((s) => s.status === 'done').length,
        running: p.slices.filter((s) => s.status === 'running').length,
        findingsOpen: p.findings.open,
        findingsFixed: p.findings.fixed,
        findingsDropped: p.findings.dropped,
      })),
      slices: plans.flatMap((p) => p.slices),
      waiting: [...roadmap.waiting, ...plans.flatMap((p) => p.waiting)],
      findings: plans.flatMap((p) =>
        Object.entries(p.findings.byGroup).map(([group, c]) => ({ plan: p.slug, group, ...c })),
      ),
      path: roadmap.path,
      weeks,
      known: known ? known.rows : [],
      leftovers,
      knownProblems: known ? known.problems.map((problem) => ({ problem })) : [],
    };
    // One file, so a refresh is one upload. The page splits it into five datasets.
    const file = join(out, 'plan-status.json');
    writeFileSync(file, JSON.stringify({ ...rows, meta }, null, 1));
    console.log(`Wrote ${file}: ${Object.entries(rows).map(([n, r]) => `${r.length} ${n}`).join(', ')}`);
    return;
  }

  const { problems: _, ...road } = roadmap;
  console.log(JSON.stringify({ roadmap: road, plans: plans.map(({ problems, ...p }) => p), knownFailures: known, findingsByWeek: weeks }, null, 1));
}

// The --report text: known failures by area, leftovers in finished areas,
// and open against fixed findings by week, as a bar chart.
export function report({ known, weeks, leftovers }) {
  const out = [];
  if (known) {
    const lists = Object.keys(known.total);
    const areas = [...new Set(known.rows.map((r) => r.area))];
    out.push(`Known failures by area (${known.source})`, '');
    out.push(`| Area | ${lists.join(' | ')} | Total |`, `|---|${lists.map(() => '---:|').join('')}---:|`);
    for (const a of areas) {
      const row = known.rows.filter((r) => r.area === a);
      const name = row[0].name ? ` ${row[0].name}` : '';
      const n = (l) => row.find((r) => r.list === l)?.count || 0;
      out.push(`| ${a}${name} | ${lists.map(n).join(' | ')} | ${lists.reduce((t, l) => t + n(l), 0)} |`);
    }
    out.push(`| All | ${lists.map((l) => known.total[l]).join(' | ')} | ${lists.reduce((t, l) => t + known.total[l], 0)} |`);
    for (const p of known.problems) out.push(`Problem: ${p}`);
  } else out.push('Known failures: no netrunner-engine checkout with tests/generated/known-failures-by-area.json (pass --engine DIR).');
  out.push('', `Open findings in finished areas: ${leftovers.length}`);
  for (const r of leftovers) out.push(`- ${r.plan}, area ${r.area}: ${r.finding.slice(0, 120)}`);
  out.push('', 'Findings by week (end of week; # open, + fixed)');
  const max = Math.max(1, ...weeks.map((w) => w.open + w.fixed));
  const scale = 60 / max;
  for (const w of weeks) {
    out.push(`${w.plan.slice(0, 24).padEnd(24)} ${w.week}  ${'#'.repeat(Math.round(w.open * scale))}${'+'.repeat(Math.round(w.fixed * scale))}  ${w.open} open, ${w.fixed} fixed`);
  }
  return out.join('\n');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
