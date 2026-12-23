export function connection(nodes, endCursor = null) {
  return { nodes, pageInfo: { hasNextPage: !!endCursor, endCursor } };
}

export const job = (id, conclusion = "SUCCESS", workflow = "ci") => ({
  id: "job" + id, __typename: "CheckRun", name: "build", databaseId: id,
  status: "COMPLETED", conclusion, checkSuite: { id: "suite", app: { id: "app" },
    workflowRun: { workflow: { id: workflow } } },
  detailsUrl: "https://example.com/job/" + id
});

export function pr(number, overrides = {}) {
  return {
    id: "p" + number, number, title: "Fix task " + number, headRefName: "feature/edge-" + number,
    url: "https://github.com/example/widgets/pull/" + number, repository: { nameWithOwner: "example/widgets" },
    isDraft: false, reviewDecision: "APPROVED", mergeStateStatus: "CLEAN", mergeable: "MERGEABLE",
    updatedAt: "2026-12-01T00:00:00Z", comments: { totalCount: 2 }, reviews: connection([]),
    commits: { nodes: [{ commit: { oid: "abc", statusCheckRollup: { contexts: connection([job(1)]) } } }] },
    ...overrides
  };
}

export function page(nodes, cursor, login = "self") {
  return { viewer: { login, pullRequests: connection(nodes, cursor) } };
}

export function github(...pages) {
  return async () => ({ code: 0, stdout: JSON.stringify({ data: pages.shift() }) });
}
