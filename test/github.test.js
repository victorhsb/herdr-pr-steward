import test from "node:test";
import assert from "node:assert/strict";
import { age, latestChecks, loadPulls } from "../my-open-prs/github.js";
import { connection, github, job, page, pr } from "./fixtures.js";

test("pages PRs, checks, and reviews separately, skipping pending review comments and superseded jobs", async () => {
  const p = pr(4);
  const review = { id: "r", state: "COMMENTED", comments: { totalCount: 3 } };
  p.commits.nodes[0].commit.statusCheckRollup.contexts = connection([job(1, "FAILURE")], "check");
  p.reviews = connection([review], "review");
  const node = fields => ({ viewer: { login: "self" }, node: { headRefOid: "abc", ...fields } });
  const { pulls } = await loadPulls(github(
    page([p], "next"),
    node({ commits: { nodes: [{ commit: { statusCheckRollup: { contexts: connection([job(2)]) } } }] } }),
    node({ reviews: connection([{ ...review, id: "p", state: "PENDING" }, { ...review, id: "d", state: "DISMISSED" }]) }),
    page([p, pr(8)])
  ));
  assert.deepEqual(pulls.map(row => row.number), [4, 8]);
  assert.equal(pulls[0].inline, 6);
  assert.equal(pulls[0].discussion, 2);
  assert.equal(pulls[0].failed, false);
  assert.equal(pulls[0].checks[0].url, "https://example.com/job/2");
});

test("keeps separate workflows and contexts, newest attempt, running, skipped and unknown states", () => {
  const checks = latestChecks([job(2), job(1, "FAILURE"), job(3, "TIMED_OUT", "test"),
    { ...job(4, null, "lint"), status: "IN_PROGRESS" }, job(5, "CANCELLED", "win"),
    job(6, "NEUTRAL", "docs"), job(7, "FUTURE", "unit"),
    { id: "external", context: "build", state: "ERROR", targetUrl: "javascript:bad" }]);
  assert.deepEqual(checks.map(c => c.bucket), ["failed", "failed", "running", "unknown", "success", "skipped", "skipped"]);
  assert.equal(checks[1].url, null);
});

test("rejects partial, looping, mixed account or mixed commit data", async () => {
  assert.deepEqual((await loadPulls(github(page([])))).pulls, []);
  await assert.rejects(loadPulls(() => ({ code: 1, stderr: "401" })), /auth status/);
  await assert.rejects(loadPulls(() => ({ code: 0, stdout: '{"errors":[{}]}' })), /incomplete/);
  await assert.rejects(loadPulls(github(page([], "a"), page([], "a"))), /incomplete/);
  await assert.rejects(loadPulls(github(page([], "a"), page([], null, "other"))), /account changed/);
  const p = pr(1, { reviews: connection([], "a") });
  await assert.rejects(loadPulls(github(page([p]), { viewer: { login: "self" }, node: { headRefOid: "def" } })), /incomplete/);
});

test("supports both numeric cache times and GitHub ISO timestamps", () => {
  const date = "2026-12-01T00:00:00Z";
  for (const [minutes, label] of [[0, "just now"], [1, "1m ago"], [60, "1h ago"], [1440, "1d ago"]]) {
    for (const value of [date, Date.parse(date)]) assert.equal(age(value, Date.parse(date) + minutes * 60000), label);
  }
});
