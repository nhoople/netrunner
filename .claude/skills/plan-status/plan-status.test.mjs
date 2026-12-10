// The plan check fails on each way a plan used to drift: run with `node --test .claude/skills/plan-status/`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { readPlan, readPlans, readRoadmap, readParts, areaId, findingGroup, findingsByWeek, readKnownFailures, report, weekOf } from './plan-status.mjs';

const GOOD = `# A plan

*Drafted 2026-11-22.*

## Where it stands

**Status:** active. Updated 2026-11-22.

S1 is done. S2 is next.

## Waiting on you

- **Which colour?** It sets the board. Recommended: blue. Blocks: S2.

## Slices

| ID | Slice | Status | PR | What it does |
|---|---|---|---|---|
| S1 | **First** | done | game #1 | One |
| S2 | **Second** | next | | Two |

## Findings

| Area | Finding | Status |
|---|---|---|
| S2 | A bug | open |
| 1 | ~~Another~~ | fixed |

## Not yet decided

- **Later question.** Blocks S2.

## Done

It works.
`;

function plan(text) {
  const dir = mkdtempSync(join(tmpdir(), 'plan-status-'));
  const file = join(dir, 'a-plan.md');
  writeFileSync(file, text);
  return readPlan(file);
}

const problems = (text) => plan(text).problems.join('\n');

test('a plan in the format reads cleanly', () => {
  const p = plan(GOOD);
  assert.deepEqual(p.problems, []);
  assert.equal(p.status, 'active');
  assert.equal(p.summary, 'S1 is done. S2 is next.');
  assert.deepEqual(p.slices.map((s) => [s.id, s.name, s.status, s.pr]), [
    ['S1', 'First', 'done', 'game #1'],
    ['S2', 'Second', 'next', ''],
  ]);
  assert.equal(p.waiting[0].question, 'Which colour?');
  assert.equal(p.waiting[0].recommended, 'blue');
  assert.deepEqual([p.findings.open, p.findings.fixed], [1, 1]);
});

test('a "*Revised" history line fails', () => {
  assert.match(problems(GOOD.replace('*Drafted 2026-11-22.*', '*Drafted 2026-11-22.*\n\n*Revised 2026-11-23: did a thing.*')), /Revised/);
});

test('a crossed-out question under "Not yet decided" fails', () => {
  assert.match(problems(GOOD.replace('- **Later question.**', '- ~~**Later question.**~~ Decided.')), /crossed-out/);
});

test('a missing or unknown status fails', () => {
  assert.match(problems(GOOD.replace('**Status:** active. Updated 2026-11-22.', 'Status: going well.')), /Status:\*\* <status>/);
  assert.match(problems(GOOD.replace('**Status:** active.', '**Status:** busy.')), /plan status "busy"/);
});

test('a slice with an unknown status, or done with no PR, fails', () => {
  assert.match(problems(GOOD.replace('| S2 | **Second** | next |', '| S2 | **Second** | half done |')), /status "half done"/);
  assert.match(problems(GOOD.replace('| done | game #1 |', '| done | |')), /done but names no PR/);
});

test('a question waiting on Nathaniel needs a recommended answer', () => {
  assert.match(problems(GOOD.replace(' Recommended: blue.', '')), /Recommended/);
});

test('a findings row needs a status', () => {
  assert.match(problems(GOOD.replace('| S2 | A bug | open |', '| S2 | A bug | maybe |')), /status "maybe"/);
});

test('the required sections are there, in order', () => {
  assert.match(problems(GOOD.replace('## Waiting on you\n\n- **Which colour?** It sets the board. Recommended: blue. Blocks: S2.\n', '')), /Waiting on you/);
  assert.match(problems(GOOD.replace('## Done\n\nIt works.\n', '')), /"## Done"/);
});

test('a plan with no slices yet must say it has not started', () => {
  // With no slices, nothing owns an open finding, so the plan holds none here.
  const noSlices = GOOD.replace(/## Slices[\s\S]*?## Findings/, '## Findings').replace('| S2 | A bug | open |\n', '');
  assert.match(problems(noSlices), /not started/);
  assert.equal(problems(noSlices.replace('**Status:** active.', '**Status:** not started.')), '');
});

test('findings can live in docs/plans/<plan>/findings.md', () => {
  const dir = mkdtempSync(join(tmpdir(), 'plan-status-'));
  writeFileSync(join(dir, 'a-plan.md'), GOOD.replace(/## Findings[\s\S]*?## Not yet decided/, '## Not yet decided'));
  mkdirSync(join(dir, 'a-plan'));
  writeFileSync(join(dir, 'a-plan', 'findings.md'), '| Area | Finding | Status |\n|---|---|---|\n| S2 | X | open |\n| 2 | Y | dropped |\n');
  const [p] = readPlans(dir);
  assert.deepEqual([p.findings.open, p.findings.dropped], [1, 1]);
});

test('a wrapped "Waiting on you" bullet keeps its continuation lines', () => {
  const p = plan(GOOD.replace('- **Which colour?** It sets the board. Recommended: blue. Blocks: S2.',
    '- **Which colour?** It sets the board\n  and the cards. Recommended: blue, e.g. navy. Blocks: S2.'));
  assert.deepEqual(p.problems, []);
  assert.equal(p.waiting[0].recommended, 'blue, e.g. navy');
  assert.match(p.waiting[0].detail, /and the cards/);
});

test('asterisks inside code spans survive', () => {
  const p = plan(GOOD.replace('S1 is done. S2 is next.', 'S1 moved `src/**/*.ts`. S2 is next.'));
  assert.equal(p.summary, 'S1 moved src/**/*.ts. S2 is next.');
});

test('headings and tables inside a code fence are text', () => {
  const p = plan(GOOD.replace('## Done', '```markdown\n## Slices\n\n| ID | Status |\n|---|---|\n| Z | nonsense |\n```\n\n## Done'));
  assert.deepEqual(p.problems, []);
  assert.equal(p.slices.length, 2);
});

test('two sections with the same name fail', () => {
  assert.match(problems(GOOD.replace('## Done', '## Findings\n\nMore.\n\n## Done')), /two "## Findings"/);
});

const ROADMAP = `# Roadmap

## Where it stands

**Status:** active. Updated 2026-11-27.

The layout plan runs.

## Waiting on you

Nothing.

## Order of work

1. [Old work](plans/done/old-work.md), finished.
2. [The plan](plans/a-plan.md): the one running.
3. The casual queue. Its plan is written later.

## Decisions

| Date | Decision | Reason |
|---|---|---|
| 2026-11-27 | Public | Built for it |

## Not yet decided

- **Queue formats.** Blocks: the queue.
`;

function roadmap(text, planText = GOOD) {
  const dir = mkdtempSync(join(tmpdir(), 'plan-status-'));
  mkdirSync(join(dir, 'plans'));
  writeFileSync(join(dir, 'plans', 'a-plan.md'), planText);
  writeFileSync(join(dir, 'roadmap.md'), text);
  return readRoadmap(join(dir, 'roadmap.md'), readPlans(join(dir, 'plans')));
}

test('the roadmap reads its path to version 1 from "Order of work"', () => {
  const r = roadmap(ROADMAP);
  assert.deepEqual(r.problems, []);
  assert.equal(r.status, 'active');
  assert.deepEqual(r.path.map((s) => [s.step, s.label, s.plan, s.status, s.current]), [
    [1, 'Old work', 'old-work', 'done', false],
    [2, 'A plan', 'a-plan', 'active', true],
    [3, 'The casual queue', null, 'not written', false],
  ]);
});

test('a roadmap question waiting on Nathaniel reaches the page', () => {
  const r = roadmap(ROADMAP.replace('## Waiting on you\n\nNothing.', '## Waiting on you\n\n- **Which formats?** For the queue. Recommended: all five.'));
  assert.deepEqual(r.problems, []);
  assert.deepEqual([r.waiting[0].plan, r.waiting[0].question, r.waiting[0].recommended], ['roadmap', 'Which formats?', 'all five']);
});

test('the roadmap keeps its sections, in order', () => {
  assert.match(roadmap(ROADMAP.replace(/## Decisions[\s\S]*?## Not yet decided/, '## Not yet decided')).problems.join('\n'), /"## Decisions"/);
  assert.match(roadmap(ROADMAP.replace(/## Order of work[\s\S]*?## Decisions/, '## Decisions')).problems.join('\n'), /"## Order of work"/);
  assert.match(roadmap(ROADMAP.replace('**Status:** active. Updated 2026-11-27.', 'Going well.')).problems.join('\n'), /Status:\*\* <status>/);
});

test('a roadmap step that links a missing plan, or a misnumbered step, fails', () => {
  assert.match(roadmap(ROADMAP.replace('plans/a-plan.md', 'plans/no-such-plan.md')).problems.join('\n'), /no-such-plan/);
  assert.match(roadmap(ROADMAP.replace('3. The casual queue', '4. The casual queue')).problems.join('\n'), /out of order/);
});

test('an undated decision or a crossed-out open question fails', () => {
  assert.match(roadmap(ROADMAP.replace('| 2026-11-27 | Public |', '| soon | Public |')).problems.join('\n'), /no YYYY-MM-DD date/);
  assert.match(roadmap(ROADMAP.replace('- **Queue formats.**', '- ~~**Queue formats.**~~')).problems.join('\n'), /crossed-out/);
});

// TL-known-failures: areas, leftovers in finished areas, known failures by area, findings by week.

const AREAS_PLAN = `# Areas plan

## Where it stands

**Status:** active. Updated 2026-12-02.

Area 1 is done.

## Waiting on you

Nothing.

## Slices

### Areas, in run order

| ID | Area | Status | PR |
|---|---|---|---|
| 1 | Hosting | done | engine #1 |
| 14 | Run flow | to do | |
| 5a | Corp install, part 1 | done | engine #2 |
| 5b | Corp install, part 2 | running | |
| 5c | Corp install, part 3 | to do | |
| Cut A1 | Cut A, part 1 | done | cards #1 |
| Cut A2 | Cut A, part 2 | done | cards #2 |
| Cut B | Paired cut B | to do | |

## Findings

| Area | Finding | Status |
|---|---|---|
| 1 Hosting | Left behind | open |
| 1 Hosting | ~~Fixed one~~ | fixed |
| 14 Run flow (moved from area 1) | Moved on | open |
| Cut B (cleanup) | For the cut | open |
| Cut A (card JSON) | Left in cut A | open |
| Tooling | No area | open |

## Done

It works.
`;

test('an area id comes from a findings group or a known-failure tag', () => {
  assert.equal(areaId('14 Run flow'), '14');
  assert.equal(areaId('area 14'), '14');
  assert.equal(areaId('Cut B (cleanup)'), 'Cut B');
  assert.equal(areaId('cut B'), 'Cut B');
  assert.equal(areaId('Cut A1'), 'Cut A1');
  assert.equal(areaId('Tooling'), null);
  assert.equal(areaId('RF (fidelity)'), null);
  assert.equal(areaId('1.21 Visibility'), null);
  assert.equal(findingGroup('14 Run flow (moved from area 2)'), '14 Run flow');
  assert.equal(findingGroup('TL-x (moved from Tooling) (moved from area 4)'), 'TL-x');
});

test('an open findings row left in a finished area is listed; a moved one counts under its new area', () => {
  const p = plan(AREAS_PLAN);
  assert.deepEqual(p.findings.doneAreaOpen, [
    { area: '1', group: '1 Hosting', finding: 'Left behind' },
    { area: 'Cut A', group: 'Cut A (card JSON)', finding: 'Left in cut A' },
  ]);
  assert.deepEqual(p.findings.byGroup['14 Run flow'], { open: 1, fixed: 0, dropped: 0 });
});

function engine(lists) {
  const dir = mkdtempSync(join(tmpdir(), 'engine-'));
  mkdirSync(join(dir, 'tests/generated'), { recursive: true });
  const total = Object.fromEntries(Object.entries(lists).map(([l, c]) => [l, Object.values(c).reduce((a, b) => a + b, 0)]));
  writeFileSync(join(dir, 'tests/generated/known-failures-by-area.json'), JSON.stringify({ areas: [], total, lists }));
  return dir;
}

test('known failures are counted by area in run order, and a tag for a done or missing slice is a problem', () => {
  const p = plan(AREAS_PLAN);
  const k = readKnownFailures(engine({ invariants: { 'cut B': 2, 'area 14': 3 }, 'skipped tests': { 'area 1': 1, 'area 99': 1 } }), [p]);
  assert.deepEqual(k.rows.map((r) => [r.list, r.area, r.count]), [
    ['skipped tests', '1', 1],
    ['invariants', '14', 3],
    ['invariants', 'Cut B', 2],
    ['skipped tests', '99', 1],
  ]);
  assert.equal(k.problems.length, 2);
  assert.match(k.problems.join('\n'), /"area 1", whose slice is done/);
  assert.match(k.problems.join('\n'), /"area 99", which is not a slice/);
  assert.match(report({ known: k, weeks: [], leftovers: [] }), /\| 14 Run flow \| 3 \| 0 \| 3 \|/);
  assert.equal(readKnownFailures(mkdtempSync(join(tmpdir(), 'no-engine-')), [p]), null);
});

test('findings by week read the last commit of each week from git, and the working tree for this week', () => {
  const dir = mkdtempSync(join(tmpdir(), 'plan-git-'));
  const g = (date, ...args) => execFileSync('git', ['-C', dir, ...args], { env: { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' } });
  g('2026-11-02T10:00:00Z', 'init', '-q');
  const file = join(dir, 'a-plan.md');
  const commit = (date, text) => {
    writeFileSync(file, text);
    g(date, 'add', '.');
    g(date, 'commit', '-q', '-m', date);
  };
  commit('2026-11-03T10:00:00Z', GOOD); // 1 open, 1 fixed
  commit('2026-11-05T10:00:00Z', GOOD.replace('| S2 | A bug | open |', '| S2 | A bug | open |\n| 1 | B bug | open |')); // later that week: 2 open
  commit('2026-11-11T10:00:00Z', GOOD.replace('| S2 | A bug | open |', '| S2 | ~~A bug~~ | fixed |')); // next week: 0 open, 2 fixed
  writeFileSync(file, GOOD.replace('| S2 | A bug | open |', '| S2 | A bug | open |\n| 1 | C | open |\n| 1 | D | open |'));
  const weeks = findingsByWeek(file);
  assert.deepEqual(weeks.map((w) => [w.week, w.open, w.fixed]), [
    ['2026-11-02', 2, 1],
    ['2026-11-09', 0, 2],
    [weekOf(new Date()), 3, 1],
  ]);
  assert.match(report({ known: null, weeks, leftovers: [] }), /2026-11-09 .* 0 open, 2 fixed/);
});

test('a week starts on Monday, UTC', () => {
  assert.equal(weekOf('2026-12-02T23:00:00Z'), '2026-11-30');
  assert.equal(weekOf('2026-11-30T00:00:00Z'), '2026-11-30');
  assert.equal(weekOf('2026-11-29T23:59:59Z'), '2026-11-23');
});

test('a tag for an area run as slices counts against its first slice not done', () => {
  const p = plan(AREAS_PLAN);
  const k = readKnownFailures(engine({ invariants: { 'area 5': 4 } }), [p]);
  assert.deepEqual(k.rows.map((r) => [r.area, r.name, r.status, r.count]), [['5', 'Corp install, part 2', 'running', 4]]);
  assert.deepEqual(k.problems, []);
});

// TL-finding-owners: every open finding names what will fix it (docs/how-we-work.md, Findings).

test('the plan check fails on a planted open finding with no owner, and passes once it names one', () => {
  const planted = (area, status = 'open') => GOOD.replace('| 1 | ~~Another~~ | fixed |', `| 1 | ~~Another~~ | fixed |\n| ${area} | Planted | ${status} |`);
  assert.equal(problems(GOOD), '');
  assert.match(problems(planted('Tooling')), /open finding "Planted" under "Tooling" has no owner/);
  // Its slice, named as its group, is still to run (S2 is next).
  assert.equal(problems(planted('S2')), '');
  assert.equal(problems(planted('S2 (moved from Tooling)')), '');
  // The Area column is read wherever it sits.
  assert.equal(problems(GOOD.replace('| Area | Finding | Status |', '| Finding | Area | Status |').replace('| S2 | A bug | open |', '| A bug | S2 | open |')), '');
  // A slice that is done owns nothing, nor does a group that names no slice.
  assert.match(problems(planted('S1')), /"Planted" under "S1" has no owner/);
  assert.match(problems(planted('RF (fidelity)')), /"Planted" under "RF \(fidelity\)" has no owner/);
  // Only open rows need one.
  assert.equal(problems(planted('Tooling', 'fixed')), '');
  assert.equal(problems(planted('Tooling', 'dropped')), '');
});

test('an open finding passes only under an area or cut with a slice still to run, counting areas cut into parts', () => {
  const owned = (area) => plan(AREAS_PLAN.replace(/\| Area \| Finding \| Status \|\n\|---\|---\|---\|\n[\s\S]*?\n\n/, `| Area | Finding | Status |\n|---|---|---|\n| ${area} | Row | open |\n\n`)).problems.join('\n');
  for (const area of ['14 Run flow', '14 Run flow (moved from area 1)', '5 Corp install', '5b Corp install, part 2', '5c', 'Cut B', 'Cut B (cleanup)', 'Cut B (card JSON) (moved from area 1)']) {
    assert.equal(owned(area), '', area);
  }
  // Area 1 is done, 5a is done, both parts of cut A are done, and area 99 has no slice.
  for (const area of ['1 Hosting', '5a Corp install, part 1', 'Cut A (card JSON)', 'Cut A2', '99 Nowhere', 'Tooling', 'All']) {
    assert.match(owned(area), /has no owner/, area);
  }
});

test('the check names each unowned row and where it may go', () => {
  const msgs = plan(AREAS_PLAN).problems;
  assert.deepEqual(msgs.filter((m) => /has no owner/.test(m)).map((m) => /under "([^"]+)"/.exec(m)[1]), ['1 Hosting', 'Cut A (card JSON)', 'Tooling']);
  assert.match(msgs[0], /area or cut with a slice to do, next or running, or the id of such a slice/);
  assert.match(msgs[0], /area 1 is finished, and a finished area keeps no open findings/);
  assert.match(msgs[0], /rework slice such as "4-rework"/);
  assert.doesNotMatch(msgs[2], /is finished/);
});

test('a plan-owned finding fails, naming the plan, once that plan has no slice left to run', () => {
  const noArea = GOOD.replace('| Area | Finding | Status |\n|---|---|---|\n| S2 | A bug | open |\n| 1 | ~~Another~~ | fixed |', '| Finding | Status |\n|---|---|\n| A bug | open |');
  assert.equal(problems(noArea), '');
  assert.match(problems(noArea.replace('| S2 | **Second** | next |', '| S2 | **Second** | done | game #2 |')), /"A bug" has no owner: plan a-plan has no slice to do, next or running left/);
});

test('a findings row cut off from its table by a line of text fails', () => {
  const dir = mkdtempSync(join(tmpdir(), 'plan-status-'));
  writeFileSync(join(dir, 'a-plan.md'), GOOD.replace(/## Findings[\s\S]*?## Not yet decided/, '## Not yet decided'));
  mkdirSync(join(dir, 'a-plan'));
  writeFileSync(join(dir, 'a-plan', 'findings.md'), '| Area | Finding | Status |\n|---|---|---|\n| S2 | X | open |\n\nA note about the rows.\n| Tooling | Y | open |\n');
  const [p] = readPlans(dir);
  assert.match(p.problems.join('\n'), /line 6 of a-plan\/findings\.md is a table row outside a table/);
  // It is not counted, so its missing owner is not reported either.
  assert.equal(p.findings.open, 1);
});

// --read: a coordinator reads one section, slice row or area's findings, not the whole plan.
function partsPlan() {
  const dir = mkdtempSync(join(tmpdir(), 'plan-status-'));
  const file = join(dir, 'a-plan.md');
  writeFileSync(file, GOOD.replace('| S2 | **Second** | next | | Two |', '| S2 | **Second** | next | | Two |\n| 5a | **Area 5a** | to do | | Three |'));
  mkdirSync(join(dir, 'a-plan'));
  writeFileSync(
    join(dir, 'a-plan', 'findings.md'),
    '# Findings\n\n| Area | Finding | Status |\n|---|---|---|\n| 5a Installs | X | open |\n| 6 Runner | Y | open |\n| 7 Rez (moved from area 5) | Z | open |\n| Tooling | W | fixed |\n',
  );
  return file;
}

test('--read prints one section, one slice row with its header, and one area\'s findings', () => {
  const file = partsPlan();
  const where = readParts(file, [{ section: 'where it stands' }]);
  assert.match(where, /^## Where it stands\n\n\*\*Status:\*\* active/);
  assert.doesNotMatch(where, /Waiting on you/);

  const slice = readParts(file, [{ slice: 'S2' }]);
  assert.equal(slice, '### Slices\n\n| ID | Slice | Status | PR | What it does |\n|---|---|---|---|---|\n| S2 | **Second** | next | | Two |');

  // Area 5 takes in its part 5a; a row moved from area 5 belongs to area 7 now.
  const five = readParts(file, [{ findings: '5' }]);
  assert.match(five, /\| 5a Installs \| X \| open \|/);
  assert.doesNotMatch(five, /\| (6 Runner|7 Rez)/);
  assert.match(readParts(file, [{ findings: 'area 7' }]), /7 Rez \(moved from area 5\)/);
  assert.match(readParts(file, [{ findings: 'tooling' }]), /\| Tooling \| W \| fixed \|/);
  // The plan's own "## Findings" table is read too.
  assert.match(readParts(file, [{ findings: 'S2' }]), /## Findings, Findings:[\s\S]*\| S2 \| A bug \| open \|/);
});

test('--read with nothing asked lists the sections and their sizes; a miss names what there is', () => {
  const file = partsPlan();
  assert.match(readParts(file), /Sections:\n- Where it stands \(\d+\)[\s\S]*- findings\.md \(\d+\)/);
  assert.throws(() => readParts(file, [{ section: 'Nope' }]), /No section "Nope" in a-plan\. Its sections: Where it stands; Waiting on you/);
  assert.throws(() => readParts(file, [{ slice: 'S9' }]), /No slice "S9"/);
  assert.throws(() => readParts(file, [{ findings: '12' }]), /No findings rows under "12"/);
});

test('--read on the command line prints the parts in the order asked', () => {
  const file = partsPlan();
  const script = join(dirname(fileURLToPath(import.meta.url)), 'plan-status.mjs');
  const out = execFileSync('node', [script, '--read', file, '--slice', 'S1', '--section', 'Done'], { encoding: 'utf8' });
  assert.match(out, /\| S1 \| \*\*First\*\*[\s\S]*## Done\n\nIt works\./);
});
