import assert from "node:assert/strict";
import test from "node:test";
import { refresh } from "../my-open-prs/cache.js";
import { github, page, pr } from "./fixtures.js";

function storage() {
  const io = {
    path: "cache", text: null, account: "self",
    readTextFile: async () => io.text,
    writeTextFile: async (_, text, expected) => {
      if (io.text !== expected) throw new Error("conflict");
      io.text = text;
    },
    exec: async (cmd, args) => {
      if (cmd === "mkdir") return { code: 0 };
      if (args[0] === "config") return { code: 0, stdout: io.account };
      return io.live();
    }
  };
  const poll = (force = true, show = () => {}) => refresh(io, force, show);
  return { io, poll };
}

test("fresh cache avoids a retry, failures preserve previous results, account switch clears access", async () => {
  const { io, poll } = storage();
  io.live = github(page([pr(1)]));
  await poll();
  const saved = io.text;
  io.live = async () => ({ code: 1, stderr: "offline" });
  assert.equal((await poll(false)).snapshot.pulls[0].number, 1);
  let fallback;
  await assert.rejects(poll(true, data => { fallback = data; }), /connection/);
  assert.equal(fallback.login, "self");
  assert.equal(io.text, saved);
  io.login = "self";
  io.account = "other";
  await assert.rejects(poll(false, () => assert.fail("cross-account cache")), { auth: true });
});

test("only one of two simultaneous refreshes consumes a saved review cycle", async () => {
  const { io, poll } = storage();
  io.live = github(page([pr(1, { reviewDecision: "REVIEW_REQUIRED" })]));
  await poll();
  io.text = JSON.stringify({ ...JSON.parse(io.text), updated: 1 });
  io.live = github(page([pr(1)]), page([pr(1)]));
  const results = await Promise.all([poll(), poll()]);
  assert.equal(results.flatMap(result => result.alerts).length, 1);
  assert.ok(results.every(result => !result.cacheError));
  assert.deepEqual(JSON.parse(io.text).pending, []);
});

test("corrupt or unwritable storage does not prevent a live result", async () => {
  const { io, poll } = storage();
  io.text = "{";
  io.live = github(page([pr(1)]), page([pr(2)]));
  assert.equal((await poll()).snapshot.pulls[0].number, 1);
  io.writeTextFile = async () => { throw new Error("unwritable"); };
  const result = await poll();
  assert.equal(result.snapshot.pulls[0].number, 2);
  assert.equal(result.cacheError, true);
});
