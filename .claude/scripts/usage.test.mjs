// Tests for usage.mjs: token use per session from the local transcripts.
// Run: node --test .claude/scripts/

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { collect, totals, usageLine, find, linesOf } from './usage.mjs';

const script = join(dirname(fileURLToPath(import.meta.url)), 'usage.mjs');
const A = 'aaaaaaaa-0000-0000-0000-000000000001';
const SIDE = 'bbbbbbbb-0000-0000-0000-000000000002';

// One API response: `read` cache-read tokens, `write` 1-hour cache writes, `out` output.
const call = (session, id, at, { read = 0, write = 0, out = 0, input = 0, cwd = '/x/.claude/worktrees/s1' } = {}) => ({
  type: 'assistant',
  sessionId: session,
  timestamp: at,
  cwd,
  message: {
    id,
    usage: {
      input_tokens: input,
      cache_creation_input_tokens: write,
      cache_creation: { ephemeral_1h_input_tokens: write, ephemeral_5m_input_tokens: 0 },
      cache_read_input_tokens: read,
      output_tokens: out,
    },
  },
});
const lines = (...records) => records.map((r) => JSON.stringify(r)).join('\n') + '\n';

function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'usage-'));
  const proj = join(root, '-x-worktrees-s1');
  mkdirSync(join(proj, A, 'subagents'), { recursive: true });
  writeFileSync(
    join(proj, `${A}.jsonl`),
    lines(
      { type: 'custom-title', sessionId: A, customTitle: 'TL-demo: a slice' },
      // Outside the window: not counted.
      call(A, 'msg_old', '2026-12-01T00:00:00Z', { read: 999999 }),
      // One response split over two records: counted once.
      call(A, 'msg_1', '2026-12-04T00:00:00Z', { write: 1000, out: 100 }),
      call(A, 'msg_1', '2026-12-04T00:00:01Z', { write: 1000, out: 100 }),
      call(A, 'msg_2', '2026-12-04T00:01:00Z', { read: 1000, write: 2000, out: 10 }),
      { type: 'system', subtype: 'compact_boundary', uuid: 'c1', sessionId: A, timestamp: '2026-12-04T00:02:00Z', compactMetadata: { trigger: 'auto', preTokens: 3000, postTokens: 500 } },
      // A record whose text mentions the markers is still read as a call.
      { ...call(A, 'msg_3', '2026-12-04T00:03:00Z', { read: 500 }), note: '"compact_boundary" "custom-title"' },
    ),
  );
  // A side chat copies its parent's record (same sessionId, same message.id) and adds its own.
  writeFileSync(
    join(proj, `${SIDE}.jsonl`),
    lines(
      { type: 'custom-title', sessionId: SIDE, customTitle: 'A side chat' },
      call(A, 'msg_2', '2026-12-04T00:01:00Z', { read: 1000, write: 2000, out: 10 }),
      { type: 'system', subtype: 'compact_boundary', uuid: 'c1', sessionId: A, timestamp: '2026-12-04T00:02:00Z', compactMetadata: { trigger: 'auto', preTokens: 3000 } },
      call(SIDE, 'msg_side', '2026-12-04T00:05:00Z', { input: 50, cwd: '/x' }),
    ),
  );
  // A subagent's calls count under its parent session.
  writeFileSync(join(proj, A, 'subagents', 'agent-1.jsonl'), lines(call(A, 'msg_sub', '2026-12-04T00:04:00Z', { read: 10000, out: 20 })));
  return root;
}

const window = { since: '2026-12-03T00:00:00.000Z', until: '2026-12-10T00:00:00.000Z' };

test('counts each message id once, under the session it names, with subagents under their parent', () => {
  const sessions = collect(fixture(), window);
  assert.deepEqual(sessions.map((s) => s.id), [A, SIDE]);
  const [a, side] = sessions;
  assert.equal(a.calls, 3, 'msg_1 split over two records, msg_2 copied into the side chat: three calls');
  assert.equal(a.sub.calls, 1);
  assert.equal(side.calls, 1);
  assert.equal(a.title, 'TL-demo: a slice');
  assert.equal(a.slice, true);
  assert.equal(side.slice, false);
});

test('weights each kind of token at its price relative to fresh input', () => {
  const [a, side] = collect(fixture(), window);
  // msg_1: 1000 * 2 + 100 * 5 = 2500. msg_2: 1000 * 0.1 + 2000 * 2 + 10 * 5 = 4150.
  // msg_3: 500 * 0.1 = 50. Subagent: 10000 * 0.1 + 20 * 5 = 1100.
  assert.equal(a.weighted, 2500 + 4150 + 50 + 1100);
  assert.equal(a.sub.weighted, 1100);
  assert.equal(side.weighted, 50);
  assert.equal(totals([a, side]).weighted, 7850);
});

test('context per call is what the model re-read; subagent calls are left out of it', () => {
  const [a] = collect(fixture(), window);
  // Contexts 1000, 3000 and 500.
  assert.equal(a.startContext, 1000);
  assert.equal(a.peakContext, 3000);
  assert.equal(a.avgContext, 1500);
});

test('summaries are counted once with the size they fired at', () => {
  const [a] = collect(fixture(), window);
  assert.equal(a.summaries.length, 1);
  assert.equal(a.summaries[0].preTokens, 3000);
});

test('the usage line names the session and its figures', () => {
  const sessions = collect(fixture(), window);
  const line = usageLine(find(sessions, 'tl-demo'));
  assert.match(line, /^usage: TL-demo: a slice \(aaaaaaaa\): 4 calls, 0\.0M weighted tokens, 2k per call, average context 2k \(start 1k, peak 3k\), 1 summary at 3k, of which subagents 1 calls/);
  assert.throws(() => find(sessions, 'nothing'), /No session/);
});

test('the command prints the report and one session line', () => {
  const root = fixture();
  const all = spawnSync('node', [script, '--root', root, '--since', '2026-12-03', '--until', '2026-12-10'], { encoding: 'utf8' });
  assert.equal(all.status, 0, all.stderr);
  assert.match(all.stdout, /2 sessions, 4 calls plus 1 subagent calls/);
  const one = spawnSync('node', [script, '--root', root, '--since', '2026-12-03', '--until', '2026-12-10', '--session', 'aaaa'], { encoding: 'utf8' });
  assert.equal(one.status, 0, one.stderr);
  assert.match(one.stdout, /^usage: TL-demo/);
  const bad = spawnSync('node', [script, '--root', root, '--since'], { encoding: 'utf8' });
  assert.equal(bad.status, 2);
});

test('--session self reads the id Claude Code sets, over the session\'s whole life', () => {
  const root = fixture();
  const env = { ...process.env, CLAUDE_CODE_SESSION_ID: A };
  const one = spawnSync('node', [script, '--root', root, '--session', 'self'], { encoding: 'utf8', env });
  assert.equal(one.status, 0, one.stderr);
  // msg_old (2026-12-01) counts too: with no --since, the whole life.
  assert.match(one.stdout, /^usage: TL-demo: a slice \(aaaaaaaa\): 5 calls/);
  const none = spawnSync('node', [script, '--root', root, '--session', 'self'], { encoding: 'utf8', env: { ...process.env, CLAUDE_CODE_SESSION_ID: '' } });
  assert.equal(none.status, 2);
  assert.match(none.stderr, /CLAUDE_CODE_SESSION_ID/);
});

// Node cannot hold a text over about 512 MB, so reading a log of that size
// whole crashed. Here the limit is lowered to 1,000 bytes instead of writing
// such a log: a whole read of a longer one fails just as Node's does.
test('a log too large to read whole gives the same totals', () => {
  const root = fixture();
  const lowLimit = `data:text/javascript,${encodeURIComponent(`
    import fs from 'node:fs';
    import { syncBuiltinESMExports } from 'node:module';
    const whole = fs.readFileSync;
    fs.readFileSync = (file, ...rest) => {
      if (String(file).endsWith('.jsonl') && fs.statSync(file).size > 1000)
        throw Object.assign(new Error('Cannot create a string longer than 0x3e8 characters'), { code: 'ERR_STRING_TOO_LONG' });
      return whole(file, ...rest);
    };
    syncBuiltinESMExports();
  `)}`;
  const run = (...node) => {
    const r = spawnSync('node', [...node, script, '--root', root, '--since', window.since, '--until', window.until, '--json'], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout;
  };
  assert.equal(run('--import', lowLimit), run());
});

test('a log is read in parts without losing or splitting a line, whatever the size of a part', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'usage-')), 'log.jsonl');
  // Characters of two, three and four bytes, an empty line, a line longer
  // than most parts here, and no line break at the end.
  const text = ['{"a":"é"}', '', `{"b":"${'字'.repeat(40)}"}`, '{"c":"🃏🃏"}', 'last'].join('\n');
  writeFileSync(file, text);
  const size = Buffer.byteLength(text);
  for (let part = 1; part <= size + 1; part++)
    assert.deepEqual([...linesOf(file, part)].filter(Boolean), text.split('\n').filter(Boolean), `parts of ${part} bytes`);
});
