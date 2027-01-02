#!/usr/bin/env node
// Token use per session, from the local transcripts (~/.claude/projects/**/*.jsonl).
// TL-token-use (docs/plans/cr-audit-standardization-program.md) uses it for the
// baseline, and each slice's final report carries its usage line from it.
//
//   node .claude/scripts/usage.mjs                       the last 7 days, every session
//   node .claude/scripts/usage.mjs --since 2026-12-03T12:00Z --until 2026-12-10T12:00Z
//   node .claude/scripts/usage.mjs --session <id or title>   one session's usage line,
//        over its whole life unless --since is given; "self" is the session running it
//   --top N     print only the N costliest sessions (the totals still count all)
//   --json      the same figures as JSON
//   --root DIR  read transcripts from DIR instead of ~/.claude/projects
//
// How it counts:
// - A call is one API response. A response split over several transcript
//   records shares one message.id, and a side chat's transcript copies its
//   parent's records with the parent's sessionId, so each message.id counts
//   once, under the sessionId it carries.
// - A file under <session>/subagents/ counts under that parent session, as
//   subagent calls.
// - Context of a call: input + cache read + cache write tokens, what the model
//   re-read on that call. Average, start (first call) and peak are over the
//   session's own calls, not its subagents'.
// - Weighted tokens put each kind of token at its API price relative to fresh
//   input: input 1, 5-minute cache write 1.25, 1-hour cache write 2, cache
//   read 0.1, output 5. A proxy for cost, not the plan's own limit accounting,
//   which is not published: record the weekly-limit percentage beside it.
// - Per call is the session's weighted tokens, its subagents' included, over
//   all its calls, its subagents' included.
// - A slice is a session whose working folder is under .claude/worktrees/.
// - Summaries are the automatic or /compact summaries (compact_boundary
//   records), with the context size each one fired at.

import { closeSync, existsSync, openSync, readdirSync, readSync, statSync } from 'node:fs';
import { join, basename, dirname, resolve } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';

export const WEIGHTS = { input: 1, write5m: 1.25, write1h: 2, read: 0.1, output: 5 };

function files(dir) {
  const out = [];
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...files(p));
    else if (e.name.endsWith('.jsonl')) out.push(p);
  }
  return out;
}

// The lines of a file, read a part at a time: Node cannot hold a text over
// about 512 MB, and a long session's log grows past that. Each part is cut
// at its last line break, so no line or character is split.
export function* linesOf(file, partBytes = 1 << 24) {
  const fd = openSync(file, 'r');
  try {
    const part = Buffer.alloc(partBytes);
    let rest = Buffer.alloc(0);
    for (let n; (n = readSync(fd, part)) > 0; ) {
      const text = Buffer.concat([rest, part.subarray(0, n)]);
      const end = text.lastIndexOf('\n') + 1;
      yield* text.toString('utf8', 0, end).split('\n');
      rest = text.subarray(end);
    }
    yield rest.toString('utf8');
  } finally {
    closeSync(fd);
  }
}

function parse(line) {
  try {
    return JSON.parse(line);
  } catch {
    return null;
  }
}

function blank(id) {
  return {
    id, title: null, slice: false, cwd: null,
    calls: 0, weighted: 0, contexts: [], first: null, last: null,
    sub: { calls: 0, weighted: 0 },
    tokens: { input: 0, write5m: 0, write1h: 0, read: 0, output: 0 },
    summaries: [],
  };
}

// Reads every transcript under root and totals the calls whose timestamp is in
// [since, until). Returns the sessions with at least one call, costliest first.
export function collect(root, { since = null, until = null } = {}) {
  const seen = new Set();
  const summariesSeen = new Set();
  const sessions = new Map();
  const titles = new Map();
  const get = (id) => sessions.get(id) || sessions.set(id, blank(id)).get(id);
  const inWindow = (ts) => ts && (!since || ts >= since) && (!until || ts < until);

  for (const file of files(root)) {
    // A file last written before the window holds no call in it.
    if (since && statSync(file).mtime.toISOString() < since) continue;
    const isSub = file.split(/[\\/]/).includes('subagents');
    const owner = isSub ? basename(dirname(dirname(file))) : null;
    for (const line of linesOf(file)) {
      // Cheap filter before parsing: only three kinds of record matter.
      if (!line || !/"(assistant|custom-title|compact_boundary)"/.test(line)) continue;
      const r = parse(line);
      if (r?.type === 'custom-title') {
        // A side chat copies its parent's title records: take a title only from the session's own file.
        if (r.sessionId && r.customTitle && !isSub && basename(file, '.jsonl') === r.sessionId) titles.set(r.sessionId, r.customTitle);
        continue;
      }
      if (r?.type === 'system' && r.subtype === 'compact_boundary') {
        if (isSub || !inWindow(r.timestamp)) continue;
        const key = r.uuid || `${r.sessionId}@${r.timestamp}`;
        if (summariesSeen.has(key)) continue;
        summariesSeen.add(key);
        get(r.sessionId).summaries.push({
          at: r.timestamp,
          trigger: r.compactMetadata?.trigger ?? null,
          preTokens: r.compactMetadata?.preTokens ?? null,
          postTokens: r.compactMetadata?.postTokens ?? null,
        });
        continue;
      }
      const m = r?.message;
      if (r?.type !== 'assistant' || !m?.id || !m.usage || seen.has(m.id)) continue;
      if (!inWindow(r.timestamp)) continue;
      seen.add(m.id);
      const u = m.usage;
      const write = u.cache_creation_input_tokens || 0;
      const write1h = u.cache_creation?.ephemeral_1h_input_tokens || 0;
      const t = {
        input: u.input_tokens || 0,
        write5m: Math.max(0, write - write1h),
        write1h,
        read: u.cache_read_input_tokens || 0,
        output: u.output_tokens || 0,
      };
      const weighted = Object.keys(WEIGHTS).reduce((sum, k) => sum + t[k] * WEIGHTS[k], 0);
      const s = get(owner || r.sessionId);
      if (!s.cwd && r.cwd) {
        s.cwd = r.cwd;
        s.slice = /[\\/]\.claude[\\/]worktrees[\\/]/.test(r.cwd);
      }
      for (const k of Object.keys(t)) s.tokens[k] += t[k];
      s.weighted += weighted;
      if (isSub) {
        s.sub.calls++;
        s.sub.weighted += weighted;
        continue;
      }
      s.calls++;
      s.contexts.push({ at: r.timestamp, context: t.input + t.write5m + t.write1h + t.read });
      if (!s.first || r.timestamp < s.first) s.first = r.timestamp;
      if (!s.last || r.timestamp > s.last) s.last = r.timestamp;
    }
  }

  const out = [];
  for (const s of sessions.values()) {
    if (!s.calls && !s.sub.calls) continue;
    s.title = titles.get(s.id) || null;
    s.contexts.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
    const ctx = s.contexts.map((c) => c.context);
    s.avgContext = ctx.length ? ctx.reduce((a, b) => a + b, 0) / ctx.length : 0;
    s.startContext = ctx[0] || 0;
    s.peakContext = ctx.reduce((a, b) => Math.max(a, b), 0);
    s.perCall = s.calls + s.sub.calls ? s.weighted / (s.calls + s.sub.calls) : 0;
    s.summaries.sort((a, b) => (a.at < b.at ? -1 : 1));
    delete s.contexts;
    out.push(s);
  }
  return out.sort((a, b) => b.weighted - a.weighted);
}

const median = (xs) => {
  if (!xs.length) return 0;
  const v = [...xs].sort((a, b) => a - b);
  const mid = v.length >> 1;
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
};

export function totals(sessions) {
  const all = sessions.reduce((sum, s) => sum + s.weighted, 0);
  const slices = sessions.filter((s) => s.slice);
  const sliceWeighted = slices.reduce((sum, s) => sum + s.weighted, 0);
  const sliceOwn = slices.reduce((sum, s) => sum + s.weighted - s.sub.weighted, 0);
  const subWeighted = sessions.reduce((sum, s) => sum + s.sub.weighted, 0);
  const tokens = {};
  for (const k of Object.keys(WEIGHTS)) tokens[k] = sessions.reduce((sum, s) => sum + s.tokens[k], 0);
  return {
    sessions: sessions.length,
    calls: sessions.reduce((sum, s) => sum + s.calls, 0),
    subagentCalls: sessions.reduce((sum, s) => sum + s.sub.calls, 0),
    weighted: all,
    weightedShare: Object.fromEntries(Object.keys(WEIGHTS).map((k) => [k, all ? (tokens[k] * WEIGHTS[k]) / all : 0])),
    slices: {
      count: slices.length,
      share: all ? sliceWeighted / all : 0,
      ownShare: all ? sliceOwn / all : 0,
      medianCalls: median(slices.map((s) => s.calls)),
      medianWeighted: median(slices.map((s) => s.weighted)),
      medianPerCall: median(slices.map((s) => s.perCall)),
      medianAvgContext: median(slices.map((s) => s.avgContext)),
      medianStartContext: median(slices.map((s) => s.startContext)),
    },
    subagentShare: all ? subWeighted / all : 0,
    summaries: sessions.reduce((sum, s) => sum + s.summaries.length, 0),
  };
}

const k = (n) => `${Math.round(n / 1000).toLocaleString('en-US')}k`;
const M = (n) => `${(n / 1e6).toFixed(1)}M`;
const pct = (x) => `${Math.round(x * 100)}%`;
const name = (s) => `${s.title || '(untitled)'} (${s.id.slice(0, 8)})`;

// The one line a slice puts in its final report, and the coordinator records
// in the slice's row.
export function usageLine(s) {
  const sums = s.summaries.length
    ? `${s.summaries.length} summar${s.summaries.length === 1 ? 'y' : 'ies'} at ${s.summaries.map((x) => (x.preTokens ? k(x.preTokens) : '?')).join(', ')}`
    : 'no summaries';
  const sub = s.sub.calls ? `, of which subagents ${s.sub.calls} calls, ${M(s.sub.weighted)}` : '';
  return `usage: ${name(s)}: ${s.calls + s.sub.calls} calls, ${M(s.weighted)} weighted tokens, ${k(s.perCall)} per call, average context ${k(s.avgContext)} (start ${k(s.startContext)}, peak ${k(s.peakContext)}), ${sums}${sub}`;
}

export function report(sessions, { top = 0, since, until } = {}) {
  const t = totals(sessions);
  const out = [];
  out.push(`Window: ${since || 'start'} to ${until || 'now'}. Weights: input 1, cache write 1.25 (5 min) or 2 (1 h), cache read 0.1, output 5. Per call counts subagent calls and tokens in.`);
  out.push(`${t.sessions} sessions, ${t.calls.toLocaleString('en-US')} calls plus ${t.subagentCalls.toLocaleString('en-US')} subagent calls, ${M(t.weighted)} weighted tokens, ${t.summaries} summaries.`);
  out.push(`Weighted share by token kind: ${Object.entries(t.weightedShare).map(([x, v]) => `${x} ${pct(v)}`).join(', ')}.`);
  out.push(`Slices (sessions in .claude/worktrees/): ${t.slices.count}, ${pct(t.slices.share)} of weighted tokens with their subagents, ${pct(t.slices.ownShare)} without; all subagents ${pct(t.subagentShare)}.`);
  out.push(`Median slice: ${Math.round(t.slices.medianCalls)} calls, ${M(t.slices.medianWeighted)} weighted, ${k(t.slices.medianPerCall)} per call, average context ${k(t.slices.medianAvgContext)}, start ${k(t.slices.medianStartContext)}.`);
  out.push('');
  out.push('| Session | Kind | Calls | Subagent calls | Weighted | Share | Per call | Avg context | Start | Peak | Summaries |');
  out.push('|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---|');
  for (const s of top ? sessions.slice(0, top) : sessions) {
    const sums = s.summaries.map((x) => (x.preTokens ? k(x.preTokens) : '?')).join(', ');
    out.push(`| ${name(s).replace(/\|/g, '\\|')} | ${s.slice ? 'slice' : 'main'} | ${s.calls} | ${s.sub.calls} | ${M(s.weighted)} | ${pct(t.weighted ? s.weighted / t.weighted : 0)} | ${k(s.perCall)} | ${k(s.avgContext)} | ${k(s.startContext)} | ${k(s.peakContext)} | ${sums} |`);
  }
  if (top && sessions.length > top) out.push(`\n(${sessions.length - top} smaller sessions not shown; the totals count them.)`);
  return out.join('\n');
}

// A session by id, id prefix, or title (case-insensitive substring). Throws
// when none or more than one match.
export function find(sessions, query) {
  const q = query.toLowerCase();
  const byId = sessions.filter((s) => s.id.startsWith(q));
  const hits = byId.length ? byId : sessions.filter((s) => (s.title || '').toLowerCase().includes(q));
  if (hits.length === 1) return hits[0];
  if (!hits.length) throw new Error(`No session in the window matches "${query}".`);
  throw new Error(`"${query}" matches ${hits.length} sessions: ${hits.map(name).join('; ')}. Use more of the id.`);
}

function iso(value, flag) {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) throw new Error(`${flag} needs a date or time, such as 2026-12-03T12:00Z.`);
  return d.toISOString();
}

function main(argv) {
  const opt = (flag) => {
    const i = argv.indexOf(flag);
    if (i < 0) return undefined;
    if (!argv[i + 1] || argv[i + 1].startsWith('--')) throw new Error(`${flag} needs a value. Usage is at the top of usage.mjs.`);
    return argv[i + 1];
  };
  const root = resolve(opt('--root') || join(homedir(), '.claude', 'projects'));
  if (!existsSync(root)) throw new Error(`No transcripts folder at ${root}.`);
  const until = opt('--until') ? iso(opt('--until'), '--until') : null;
  let query = opt('--session');
  if (query === 'self') {
    query = process.env.CLAUDE_CODE_SESSION_ID;
    if (!query) throw new Error('--session self needs CLAUDE_CODE_SESSION_ID, which Claude Code sets in its Bash tool. Pass the id or title instead.');
  }
  // One session counts its whole life; the report defaults to the last 7 days.
  const since = opt('--since')
    ? iso(opt('--since'), '--since')
    : query
      ? null
      : new Date((until ? Date.parse(until) : Date.now()) - 7 * 864e5).toISOString();
  const sessions = collect(root, { since, until });
  if (query) {
    const s = find(sessions, query);
    console.log(argv.includes('--json') ? JSON.stringify(s, null, 1) : usageLine(s));
    return;
  }
  if (argv.includes('--json')) {
    console.log(JSON.stringify({ since, until, totals: totals(sessions), sessions }, null, 1));
    return;
  }
  console.log(report(sessions, { top: Number(opt('--top') || 0), since, until }));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main(process.argv.slice(2));
  } catch (e) {
    console.error(e.message);
    process.exit(2);
  }
}
