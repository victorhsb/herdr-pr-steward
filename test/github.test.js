import test from "node:test";
import assert from "node:assert/strict";
import { age, filtered, loadPulls } from "../my-open-prs/github.js";

const pr = (number, state, isDraft = false) => ({
  number, title: "Fix task " + number, headRefName: "feature/edge-" + number,
  url: "https://github.com/example/widgets/pull/" + number,
  isDraft, repository: { nameWithOwner: "example/widgets" },
  commits: { nodes: [{ commit: { statusCheckRollup: state ? { state } : null } }] }
});
const response = (...pages) => ({
  code: 0, stdout: JSON.stringify(pages.map(nodes => ({
    data: { viewer: { login: "self", pullRequests: { nodes } } }
  })))
});

test("merges pages, deduplicates by URL and filters by repository, branch, number and checks", async () => {
  const { pulls } = await loadPulls(() => response(
    [pr(42, "SUCCESS"), pr(20, "ERROR")],
    [pr(20, "ERROR"), pr(8, "FAILURE", true), pr(77, null)]
  ));
  assert.equal(pulls.length, 4);
  assert.deepEqual(filtered(pulls, "WIDGETS  fix", true).map(p => p.number), [20, 8]);
  assert.equal(filtered(pulls, "#42", true).length, 0);
  assert.equal(filtered(pulls, "edge-8", false)[0].isDraft, true);
  assert.equal(filtered(pulls, "#77", false)[0].failed, false);
});

test("distinguishes no PRs from an incomplete response or failed login", async () => {
  assert.deepEqual((await loadPulls(() => response([]))).pulls, []);
  await assert.rejects(loadPulls(() => ({ code: 1, stderr: "401" })), /auth status/);
  await assert.rejects(loadPulls(() => ({ code: 0, stdout: '[{"errors":[{}]}]' })), /incomplete/);
});

test("shows relative update times at each unit boundary", () => {
  const date = "2026-12-01T00:00:00Z";
  for (const [minutes, label] of [[0, "just now"], [1, "1m ago"], [60, "1h ago"], [1440, "1d ago"]]) {
    assert.equal(age(date, Date.parse(date) + minutes * 60000), label);
  }
});
