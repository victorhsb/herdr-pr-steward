import test from "node:test";
import assert from "node:assert/strict";
import { addSidebar } from "../sidebar.js";

test("adds a resizable section after Agents and preserves it across updates", () => {
  const lists = { id: "sidebar-lists", type: "column", children: [{ id: "agents" }, { id: "other" }] };
  const layout = { children: [{ id: "sidebar", children: [lists] }] };
  assert.equal(addSidebar(layout), true);
  const pr = lists.children[1];
  assert.equal(pr.content.mod, "my-open-prs");
  assert.equal(layout.options.pull_requests.set.off[pr.id].hidden, true);
  pr.size = { px: 200 };
  const before = structuredClone(layout);
  assert.equal(addSidebar(layout), false);
  assert.deepEqual(layout, before);
});

test("leaves incompatible layouts alone", () => {
  const layout = { children: [] };
  assert.throws(() => addSidebar(layout), /Agents/);
  assert.deepEqual(layout, { children: [] });
});
