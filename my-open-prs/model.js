export function ready(pr, stale = false) {
  const c = pr.counts;
  return !stale && !pr.isDraft && pr.mergeable === "MERGEABLE" && pr.mergeStateStatus === "CLEAN"
    && (pr.reviewDecision === "APPROVED" || pr.reviewDecision === null)
    && c.success > 0 && !c.failed && !c.running && !c.unknown;
}

export function review(pr) {
  switch (pr.reviewDecision) {
    case "APPROVED": return "Approved";
    case "CHANGES_REQUESTED": return "Changes requested";
    case "REVIEW_REQUIRED": return "Review required";
    default: return "No review decision";
  }
}

function conflict(pr) {
  return pr.mergeable === "CONFLICTING" || pr.mergeStateStatus === "DIRTY";
}

export function attention(pr) {
  return conflict(pr) || pr.failed || pr.reviewDecision === "CHANGES_REQUESTED"
    || ["BLOCKED", "BEHIND"].includes(pr.mergeStateStatus);
}

// The compact label explains the most actionable state. The dialog still
// displays all three independent facts (review, merge state and checks).
export function status(pr, stale) {
  if (stale) return ["Stale", "muted"];
  if (ready(pr)) return ["Ready to merge", "ansi2"];
  if (conflict(pr)) return ["Conflict", "ansi1"];
  if (pr.failed) return [pr.counts.failed + " failed", "ansi1"];
  if (pr.reviewDecision === "CHANGES_REQUESTED") return ["Changes requested", "ansi1"];
  if (pr.isDraft) return ["Draft", "muted"];
  if (pr.counts.running) return [pr.counts.running + " running", "ansi3"];
  if (pr.mergeStateStatus === "BEHIND") return ["Behind", "ansi3"];
  if (pr.mergeStateStatus === "BLOCKED") return ["Blocked", "ansi3"];
  if (pr.counts.unknown || pr.mergeable === "UNKNOWN" || pr.mergeStateStatus === "UNKNOWN")
    return ["Unknown", "muted"];
  if (!pr.checks.length) return ["No checks", "muted"];
  if (pr.reviewDecision === "REVIEW_REQUIRED") return ["Review required", "ansi3"];
  if (pr.mergeStateStatus === "UNSTABLE") return ["Unstable", "ansi3"];
  return ["Open", "muted"];
}

export const filters = {
  All: () => true,
  "Needs attention": attention,
  Failing: pr => pr.failed,
  Ready: ready,
  Running: pr => pr.counts.running > 0,
  Drafts: pr => pr.isDraft
};

// Group before filtering. A search must not renumber or reorder a stack.
export function groups(pulls, query = "", mode = "All", stale = false) {
  const terms = query.trim().toLowerCase().split(/\s+/);
  const grouped = new Map();
  for (const pr of pulls) {
    const key = pr.stack ? pr.repo + "#" + pr.stack.number : pr.url;
    if (!grouped.has(key)) grouped.set(key, { key, rows: [] });
    const group = grouped.get(key);
    if (!group.updated || group.updated < pr.updatedAt) group.updated = pr.updatedAt;
    const search = [pr.repo, "#" + pr.number, pr.title, pr.headRefName,
      pr.stack ? "stack #" + pr.stack.number : ""].join(" ").toLowerCase();
    if (filters[mode](pr, stale) && terms.every(term => search.includes(term))) group.rows.push(pr);
  }
  return [...grouped.values()].filter(group => group.rows.length)
    .sort((a, b) => b.updated.localeCompare(a.updated))
    .map(group => ({ ...group, rows: group.rows.sort((a, b) => a.stack.position - b.stack.position) }));
}

export function checkSummary(pr) {
  return Object.entries(pr.counts).filter(([, n]) => n)
    .map(([key, n]) => n + " " + (key === "success" ? "passed" : key)).join(" · ") || "No checks";
}

// Only a fresh, complete response advances a review cycle. An approval may
// precede the last green CI job by several polls.
export function advance(previous, data, now = Date.now()) {
  const pending = new Set(previous?.login === data.login ? previous.pending : []);
  const alerts = [], next = [];
  for (const pr of data.pulls) {
    if (pr.reviewDecision === "REVIEW_REQUIRED" || pr.reviewDecision === "CHANGES_REQUESTED") {
      next.push(pr.url);
    } else if (pending.has(pr.url)) {
      if (pr.reviewDecision === "APPROVED" && ready(pr)) alerts.push(pr);
      else next.push(pr.url);
    }
  }
  return { snapshot: { ...data, updated: now, pending: next }, alerts };
}
