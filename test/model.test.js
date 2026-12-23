import test from "node:test";
import assert from "node:assert/strict";
import { loadPulls } from "../my-open-prs/github.js";
import { advance, groups, ready, status } from "../my-open-prs/model.js";
import { github, page, pr } from "./fixtures.js";

const { pulls: [clean] } = await loadPulls(github(page([pr(1)])));

test("readiness requires a clean merge, review eligibility, fresh data and positive CI evidence", () => {
  assert.equal(ready(clean), true);
  assert.equal(ready(clean, true), false);
  assert.equal(ready({ ...clean, reviewDecision: null }), true);
  for (const override of [{ isDraft: true }, { reviewDecision: "REVIEW_REQUIRED" },
    { mergeStateStatus: "BLOCKED" }, { mergeable: "CONFLICTING" }, { mergeStateStatus: "UNKNOWN" }]) {
    assert.equal(ready({ ...clean, ...override }), false);
  }
  for (const overrides of [{ unknown: 1 }, { running: 2 }, { success: 0 }, { failed: 1 }]) {
    assert.equal(ready({ ...clean, counts: { ...clean.counts, ...overrides } }), false);
  }
  assert.equal(ready({ ...clean, counts: { ...clean.counts, skipped: 3 } }), true);
  assert.equal(status({ ...clean, mergeStateStatus: "DIRTY" })[0], "Conflict");
  assert.equal(status({ ...clean, mergeStateStatus: "BLOCKED" })[0], "Blocked");
});

test("groups by repo and stack, latest group first, preserving positions under filters", async () => {
  const entry = position => ({ position, stack: { number: 44, size: 3 } });
  const { pulls } = await loadPulls(github(page([
    pr(1, { stackEntry: entry(3), isDraft: true, updatedAt: "2026-12-03T00:00:00Z" }),
    pr(2, { updatedAt: "2026-12-02T00:00:00Z" }),
    pr(3, { stackEntry: entry(1), mergeStateStatus: "BLOCKED" }),
    pr(4, { stackEntry: entry(2), repository: { nameWithOwner: "other/widgets" } })
  ])));
  assert.deepEqual(groups(pulls).map(group => group.rows.map(row => row.number)), [[3, 1], [2], [4]]);
  assert.equal(groups(pulls, "WIDGETS  fix #1", "Drafts")[0].rows[0].stack.position, 3);
  assert.equal(groups(pulls, "edge-3", "Needs attention")[0].rows[0].number, 3);
  assert.equal(groups(pulls, "", "Ready", true).length, 0);
  assert.equal(groups(pulls, "stack #44", "Ready").length, 1);
});

test("notifies once per review cycle even if approval precedes green CI", () => {
  const step = (snapshot, row, login = "self") => advance(snapshot, { login, pulls: [row] });
  assert.deepEqual(step(null, clean).alerts, []);
  const required = step(null, { ...clean, reviewDecision: "REVIEW_REQUIRED" });
  const delayed = step(required.snapshot, { ...clean, counts: { ...clean.counts, running: 1 } });
  assert.deepEqual(delayed.alerts, []);
  const approved = step(delayed.snapshot, clean);
  assert.deepEqual(approved.alerts, [clean]);
  assert.deepEqual(step(approved.snapshot, clean).alerts, []);
  const next = step(approved.snapshot, { ...clean, reviewDecision: "CHANGES_REQUESTED" });
  assert.deepEqual(step(next.snapshot, clean).alerts, [clean]);
  assert.deepEqual(step(next.snapshot, clean, "other").alerts, []);
});

test("running, failing and draft filters overlap while stale results never qualify as ready", () => {
  const running = { ...clean, url: "running", counts: { ...clean.counts, running: 1 } };
  const failing = { ...clean, url: "failure", isDraft: true, failed: true, counts: { ...clean.counts, failed: 1 } };
  const pulls = [clean, running, failing];
  for (const [mode, expected] of [["Running", running], ["Failing", failing], ["Drafts", failing], ["Ready", clean]]) {
    assert.deepEqual(groups(pulls, "", mode).flatMap(group => group.rows), [expected]);
  }
  assert.deepEqual(groups(pulls, "", "Ready", true), []);
  assert.equal(status(clean, true)[0], "Stale");
});
