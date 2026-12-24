// Tests for how play-check follows a match over the seats' sockets, on a
// stand-in game: a folder with a small host and a small `ws`, so they run
// offline and each case comes up every time. The stand-in host leaves out a
// snapshot equal to the last one it sent that socket, as the game's
// `sendSnapshot` (src/server.ts) does since netrunner-game #411.
// Run: node --test .claude/skills/play-check/

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const script = join(dirname(fileURLToPath(import.meta.url)), "play-check.mjs");

// Only the Corp ever acts here. PLAN names, for each intent, the seats whose
// view it changes (`sees`), and what goes wrong, if anything: `loses`, a seat
// the host forgets to send its changed snapshot; `deaf`, a seat whose socket
// stops answering; `slow`, a seat whose socket takes 50 ms to deliver from then
// on; `mute`, the host never answers the intent at all. Past the end of PLAN
// every intent changes both views.
const HOST = `
import { createServer } from "node:http";
const plan = JSON.parse(process.env.PLAN);
const version = { corp: 0, runner: 0 };
const clients = new Set();
let step = 0;
const http = createServer((req, res) => {
  res.writeHead(201, { "content-type": "application/json" });
  res.end(JSON.stringify({ matchId: "m", seats: { corp: "corp", runner: "runner" } }));
});
const snapshot = (seat) => ({
  type: "snapshot",
  view: { version: version[seat], turnNumber: 1, activeSide: "corp" },
  legal: seat === "corp" ? [{ label: "Go", intent: { type: "go" } }] : [],
  logPosition: version[seat],
  timing: { label: "a step" },
  result: { done: false },
});
const write = (c, frame) => {
  const line = JSON.stringify(frame) + "\\n";
  if (c.slow) setTimeout(() => c.socket.write(line), 50);
  else if (!c.deaf) c.socket.write(line);
};
function sendSnapshot(c) {
  const message = JSON.stringify(snapshot(c.seat));
  if (message === c.last) return;
  c.last = message;
  write(c, { data: message });
}
http.on("upgrade", (req, socket) => {
  socket.write("HTTP/1.1 101 Switching Protocols\\r\\nConnection: Upgrade\\r\\nUpgrade: lines\\r\\n\\r\\n");
  const c = { socket, seat: new URL(req.url, "http://x").searchParams.get("token"), deaf: false, slow: false };
  clients.add(c);
  socket.on("error", () => {});
  socket.on("close", () => clients.delete(c));
  sendSnapshot(c);
  let rest = "";
  socket.on("data", (d) => {
    const lines = (rest + d).split("\\n");
    rest = lines.pop();
    for (const line of lines) {
      const { ping } = JSON.parse(line);
      if (ping) { write(c, { pong: ping }); continue; }
      const now = plan[step++] ?? { sees: ["corp", "runner"] };
      if (now.mute) continue;
      for (const seat of now.sees) version[seat] += 1;
      for (const o of clients) if (o.seat === now.deaf) o.deaf = true;
      for (const o of clients) if (o.seat === now.slow) o.slow = true;
      for (const o of clients) if (o.seat !== now.loses) sendSnapshot(o);
    }
  });
});
http.listen(Number(process.env.PORT), "127.0.0.1", () => console.log("listening on http://127.0.0.1:" + process.env.PORT));
`;

// The part of the `ws` client play-check uses, with one JSON line per frame.
const WS = `
const { EventEmitter } = require("node:events");
const { request } = require("node:http");
module.exports = class extends EventEmitter {
  constructor(url) {
    super();
    const u = new URL(url);
    const req = request({ host: u.hostname, port: u.port, path: u.pathname + u.search, headers: { Connection: "Upgrade", Upgrade: "lines" } });
    req.on("error", (e) => this.emit("error", e));
    req.on("upgrade", (res, socket, head) => {
      this.socket = socket;
      let rest = "";
      const read = (d) => {
        const lines = (rest + d).split("\\n");
        rest = lines.pop();
        for (const line of lines) {
          const frame = JSON.parse(line);
          if (frame.pong) this.emit("pong", Buffer.from(frame.pong)); else this.emit("message", Buffer.from(frame.data));
        }
      };
      socket.on("error", () => {});
      socket.on("data", read);
      if (head.length) read(head);
    });
    req.end();
  }
  send(data) { this.socket.write(data + "\\n"); }
  ping(data) { this.socket.write(JSON.stringify({ ping: String(data) }) + "\\n"); }
  close() { this.socket?.end(); }
};
`;

/** One smoke run of play-check on the stand-in game: its exit code, output and summary.json. */
function smoke(plan, ...args) {
  const game = mkdtempSync(join(tmpdir(), "play-check-test-"));
  const write = (path, text) => {
    mkdirSync(dirname(join(game, path)), { recursive: true });
    writeFileSync(join(game, path), text);
  };
  try {
    write("package.json", '{ "type": "module" }');
    write("src/server.ts", HOST);
    write("node_modules/ws/index.js", WS);
    write("node_modules/tsx/index.js", ""); // the host is plain JavaScript
    const r = spawnSync(process.execPath, [script, "--smoke", "--steps", "8", "--game", game, ...args], {
      encoding: "utf8",
      env: { ...process.env, PLAN: JSON.stringify(plan) },
    });
    return { code: r.status, out: `${r.stdout}${r.stderr}`, summary: JSON.parse(readFileSync(join(game, "test-results/play-check-smoke/summary.json"), "utf8")) };
  } finally {
    rmSync(game, { recursive: true, force: true });
  }
}
const both = { sees: ["corp", "runner"] };

test("a move that changes nothing the other seat can see does not end the match", () => {
  const r = smoke([both, { sees: ["corp"] }, both, { sees: ["corp"] }]);
  assert.equal(r.summary.ended, "budget", r.out);
  assert.equal(r.summary.steps, 8);
  assert.equal(r.code, 0, r.out);
  assert.deepEqual(r.summary.nothingNew, { corp: 0, runner: 2 });
  assert.ok(r.summary.seconds < 5, `took ${r.summary.seconds} s: it waited out a snapshot that was never coming`);
});

test("a move that changes nothing the acting seat can see does not end the match", () => {
  const r = smoke([both, { sees: ["runner"] }]);
  assert.equal(r.summary.ended, "budget", r.out);
  assert.deepEqual(r.summary.nothingNew, { corp: 1, runner: 0 });
  assert.ok(r.summary.seconds < 5, `took ${r.summary.seconds} s`);
});

for (const [name, loses] of [["the other seat", "runner"], ["the acting seat", "corp"]]) {
  test(`a snapshot the host should have sent ${name} and did not ends snapshot_desync`, () => {
    const r = smoke([both, { ...both, loses }]);
    assert.equal(r.summary.ended, "snapshot_desync", r.out);
    assert.equal(r.summary.steps, 2);
    assert.match(r.summary.detail, new RegExp(`${loses}'s kept snapshot is not the one the host has now`));
    assert.equal(r.code, 1);
  });
}

// Its answer to one move's ping comes in during the next move, ahead of that
// move's snapshot.
test("a slow seat's late answer is not taken for an answer to the next move", () => {
  const r = smoke([{ ...both, slow: "runner" }]);
  assert.equal(r.summary.ended, "budget", r.out);
  assert.deepEqual(r.summary.nothingNew, { corp: 0, runner: 0 });
});

test("a seat whose socket has gone silent ends snapshot_desync", () => {
  const r = smoke([both, { ...both, deaf: "runner" }]);
  assert.equal(r.summary.ended, "snapshot_desync", r.out);
  assert.match(r.summary.detail, /runner's socket answered nothing in 5 s/);
  assert.equal(r.code, 1);
});

test("a move the host never answers is still a crash, not an unchanged view", () => {
  const r = smoke([both, { mute: true }]);
  assert.equal(r.summary.ended, "crash", r.out);
  assert.match(r.summary.detail, /No reply from the host in 15 s/);
  assert.equal(r.code, 1);
});

test("--self-test drop-snapshot ends snapshot_desync at step 4", () => {
  const r = smoke([], "--self-test", "drop-snapshot");
  assert.equal(r.summary.ended, "snapshot_desync", r.out);
  assert.equal(r.summary.steps, 4);
});

test("--self-test drop-snapshot ends snapshot_desync when the dropped snapshot was the only one sent", () => {
  const r = smoke([both, both, both, { sees: ["runner"] }], "--self-test", "drop-snapshot");
  assert.equal(r.summary.ended, "snapshot_desync", r.out);
  assert.equal(r.summary.steps, 4);
});

test("--self-test drop-snapshot waits for a snapshot to drop when step 4 sends the other seat none", () => {
  const r = smoke([both, both, both, { sees: ["corp"] }], "--self-test", "drop-snapshot");
  assert.equal(r.summary.ended, "snapshot_desync", r.out);
  assert.equal(r.summary.steps, 5);
});
