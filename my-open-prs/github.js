// The viewer connection includes drafts and private repos accessible to gh.
// gh follows pageInfo, then --slurp returns the pages as one JSON array.
const query = `query($endCursor: String) {
  viewer {
    login
    pullRequests(first: 50, after: $endCursor, states: OPEN,
                 orderBy: {field: UPDATED_AT, direction: DESC}) {
      nodes {
        url number title isDraft reviewDecision updatedAt headRefName
        repository { nameWithOwner }
        commits(last: 1) { nodes { commit { statusCheckRollup { state } } } }
      }
      pageInfo { hasNextPage endCursor }
    }
  }
}`;

export async function loadPulls(exec) {
  let result;
  try {
    result = await exec("gh", ["api", "graphql", "--paginate", "--slurp", "-f", "query=" + query],
                        { timeout: 30000 });
  } catch (err) {
    throw new Error(/timed? out|timeout/i.test(String(err))
      ? "GitHub timed out. Try refreshing."
      : "Herdr could not start gh. Check that GitHub CLI is on your PATH.");
  }
  if (result.code !== 0) {
    if (/rate limit/i.test(result.stderr)) throw new Error("GitHub rate limit reached. Try again later.");
    if (/auth login|401|403|credentials|SSO/i.test(result.stderr))
      throw new Error("Check your GitHub access with gh auth status.");
    throw new Error("Could not load PRs. Check your connection and gh auth status.");
  }
  const pages = JSON.parse(result.stdout);
  const login = pages[0]?.data?.viewer?.login;
  const pulls = new Map();
  for (const page of pages) {
    const viewer = page.data?.viewer;
    if (!login || page.errors?.length || viewer?.login !== login || !viewer.pullRequests?.nodes)
      throw new Error("GitHub returned incomplete results. Try refreshing.");
    for (const pr of viewer.pullRequests.nodes) {
      const repo = pr.repository.nameWithOwner;
      const check = pr.commits.nodes[0]?.commit?.statusCheckRollup?.state;
      pulls.set(pr.url, {
        ...pr, repo, check, failed: check === "ERROR" || check === "FAILURE",
        search: [repo, "#" + pr.number, pr.title, pr.headRefName].join(" ").toLowerCase()
      });
    }
  }
  return { login, pulls: [...pulls.values()] };
}

export function filtered(pulls, query, failedOnly) {
  const terms = query.trim().toLowerCase().split(/\s+/);
  return pulls.filter(pr => (!failedOnly || pr.failed) && terms.every(term => pr.search.includes(term)));
}

export function age(date, now = Date.now()) {
  const mins = Math.floor((now - Date.parse(date)) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return mins + "m ago";
  if (mins < 1440) return Math.floor(mins / 60) + "h ago";
  return Math.floor(mins / 1440) + "d ago";
}
