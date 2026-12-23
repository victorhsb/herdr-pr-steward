// Fetch one PR page at a time. gh --paginate cannot follow multiple nested
// cursors independently, and a partial page must never signal merge readiness.
const pageInfo = "pageInfo { hasNextPage endCursor }";
const checkFields = `nodes {
  __typename
  ... on CheckRun {
    id name databaseId status conclusion detailsUrl
    checkSuite { id app { id } workflowRun { workflow { id } } }
  }
  ... on StatusContext { id context state targetUrl }
} ${pageInfo}`;
const reviewFields = `nodes { id state comments { totalCount } } ${pageInfo}`;
const checks = after => `commits(last:1) { nodes { commit { oid statusCheckRollup {
  contexts(first:100${after}) { ${checkFields} }
} } } }`;
const reviews = after => `reviews(first:100${after}) { ${reviewFields} }`;
const query = `query($cursor:String) {
  viewer { login
    pullRequests(first:20, after:$cursor, states:OPEN, orderBy:{field:UPDATED_AT,direction:DESC}) {
      nodes {
        id url number title isDraft reviewDecision updatedAt headRefName repository { nameWithOwner }
        mergeable mergeStateStatus comments { totalCount }
        stackEntry { position stack { number size } }
        ${reviews("")}
        ${checks("")}
      }
      ${pageInfo}
    }
  }
}`;

function incomplete() {
  throw new Error("GitHub returned incomplete results. Try refreshing.");
}

async function request(exec, query, variables) {
  const args = ["api", "graphql", "--hostname", "github.com", "-f", "query=" + query];
  for (const [name, value] of Object.entries(variables)) {
    if (value != null) args.push("-f", name + "=" + value);
  }
  let result;
  try {
    result = await exec("gh", args, { timeout: 30000 });
  } catch (err) {
    throw new Error(/timed? out|timeout/i.test(String(err))
      ? "GitHub timed out. Try refreshing."
      : "Herdr could not start gh. Check that GitHub CLI is on your PATH.");
  }
  if (result.code !== 0) {
    if (/rate limit/i.test(result.stderr)) throw new Error("GitHub rate limit reached. Try again later.");
    if (/auth login|401|403|credentials|SSO/i.test(result.stderr)) {
      throw Object.assign(new Error("Check your GitHub access with gh auth status."), { auth: true });
    }
    throw new Error("Could not load PRs. Check your connection and gh auth status.");
  }
  const page = JSON.parse(result.stdout);
  if (page.errors?.length || !page.data?.viewer?.login) incomplete();
  return page.data;
}

function cursorFor(connection, seen) {
  const page = connection?.pageInfo;
  if (!Array.isArray(connection?.nodes) || typeof page?.hasNextPage !== "boolean") incomplete();
  if (!page.hasNextPage) return null;
  if (!page.endCursor || seen.has(page.endCursor)) incomplete();
  seen.add(page.endCursor);
  return page.endCursor;
}

function sameAccount(data, login) {
  if (login && data.viewer.login !== login) {
    throw Object.assign(new Error("GitHub account changed. Refresh again."), { auth: true });
  }
}

async function allNodes(exec, login, pr, kind) {
  const isCI = kind === "checks";
  const commit = pr.commits.nodes[0]?.commit;
  if (!commit?.oid) incomplete();
  if (isCI && commit.statusCheckRollup === null) return [];
  let connection = isCI ? commit.statusCheckRollup?.contexts : pr.reviews;
  const nodes = new Map();
  const seen = new Set();
  for (;;) {
    const cursor = cursorFor(connection, seen);
    for (const node of connection.nodes) {
      if (!node?.id) incomplete();
      nodes.set(node.id, node);
    }
    if (!cursor) return [...nodes.values()];
    const fields = (isCI ? checks : reviews)(", after:$cursor");
    const data = await request(exec, `query($id:ID!, $cursor:String!) {
      viewer { login }
      node(id:$id) { ... on PullRequest { headRefOid ${fields} } }
    }`, { id: pr.id, cursor });
    sameAccount(data, login);
    if (data.node?.headRefOid !== commit.oid) incomplete();
    connection = isCI ? data.node.commits.nodes[0]?.commit.statusCheckRollup?.contexts : data.node.reviews;
  }
}

export const buckets = ["failed", "running", "unknown", "success", "skipped"];
function bucket(status) {
  switch (status) {
    case "SUCCESS": return "success";
    case "SKIPPED": case "NEUTRAL": case "CANCELLED": return "skipped";
    case "QUEUED": case "IN_PROGRESS": case "PENDING": case "WAITING":
    case "REQUESTED": case "EXPECTED": return "running";
    case "FAILURE": case "ERROR": case "TIMED_OUT": case "ACTION_REQUIRED":
    case "STARTUP_FAILURE": case "STALE": return "failed";
    default: return "unknown";
  }
}

export function latestChecks(nodes) {
  const jobs = new Map();
  for (const node of nodes) {
    const run = node.__typename === "CheckRun";
    const suite = node.checkSuite;
    const scope = suite?.workflowRun?.workflow?.id || suite?.id;
    // Never collapse unrelated jobs just because their display names match.
    const key = run && scope && node.databaseId && node.name
      ? JSON.stringify([suite.app?.id, scope, node.name]) : node.id;
    if (jobs.get(key)?.databaseId > node.databaseId) continue;
    jobs.set(key, node);
  }
  return [...jobs.values()].map(node => {
    const status = node.status === "COMPLETED" ? node.conclusion : node.status ?? node.state;
    const link = node.detailsUrl || node.targetUrl;
    return { name: node.name || node.context || "Unknown check", status: status || "UNKNOWN",
      bucket: bucket(status), url: /^https:\/\//i.test(link) ? link : null };
  }).sort((a, b) => buckets.indexOf(a.bucket) - buckets.indexOf(b.bucket));
}

function count(n) {
  if (!Number.isInteger(n) || n < 0) incomplete();
  return n;
}

async function normalize(exec, login, pr) {
  const jobs = latestChecks(await allNodes(exec, login, pr, "checks"));
  const counts = Object.fromEntries(buckets.map(key => [key, 0]));
  for (const job of jobs) counts[job.bucket]++;
  const submitted = await allNodes(exec, login, pr, "reviews");
  const inline = submitted.reduce((sum, review) =>
    sum + (review.state === "PENDING" ? 0 : count(review.comments.totalCount)), 0);
  const entry = pr.stackEntry;
  const stack = entry ? { ...entry.stack, position: entry.position } : null;
  if (stack && (!count(stack.number) || !count(stack.position) || stack.position > count(stack.size))) incomplete();
  const { url, title, headRefName, number, reviewDecision, isDraft, updatedAt, mergeable, mergeStateStatus } = pr;
  if (!url || !title || typeof isDraft !== "boolean" || !mergeStateStatus || !mergeable ||
      reviewDecision === undefined || !Number.isFinite(Date.parse(updatedAt))) incomplete();
  return { url, number, title, headRefName, repo: pr.repository.nameWithOwner, updatedAt,
    reviewDecision, isDraft, mergeable, mergeStateStatus, stack, checks: jobs, counts,
    discussion: count(pr.comments.totalCount), inline, failed: counts.failed > 0 };
}

export async function loadPulls(exec) {
  let cursor, login;
  const seen = new Set();
  const pulls = new Map();
  do {
    const data = await request(exec, query, { cursor });
    sameAccount(data, login);
    login = data.viewer.login;
    const page = data.viewer.pullRequests;
    cursor = cursorFor(page, seen);
    for (const pr of page.nodes) {
      if (!pr?.id) incomplete();
      if (!pulls.has(pr.id)) pulls.set(pr.id, await normalize(exec, login, pr));
    }
  } while (cursor);
  return { login, pulls: [...pulls.values()] };
}

export function age(date, now = Date.now()) {
  const mins = Math.floor((now - (typeof date === "number" ? date : Date.parse(date))) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return mins + "m ago";
  if (mins < 1440) return Math.floor(mins / 60) + "h ago";
  return Math.floor(mins / 1440) + "d ago";
}
