import { buckets, loadPulls } from "./github.js";
import { advance } from "./model.js";

function decode(text) {
  try {
    const data = JSON.parse(text);
    if (data?.version === 1 && Number.isFinite(data.updated) && data.updated <= Date.now()
        && data.login && Array.isArray(data.pending) && Array.isArray(data.pulls)
        && data.pulls.every(pr => pr.url && pr.title && pr.repo && pr.updatedAt && Array.isArray(pr.checks)
          && pr.checks.every(job => job && buckets.includes(job.bucket))
          && buckets.every(key => Number.isInteger(pr.counts?.[key])))) return data;
  } catch { /* Treat malformed cache files as misses. */ }
  return null;
}

// Both views share the last complete snapshot. Only the copy that wins
// Herdr's compare-and-write may notify, even after a restart.
export async function refresh(io, force, showCached) {
  const { exec, readTextFile, writeTextFile, path } = io;
  const file = path + "/snapshot.json";
  let original, previous, account;
  try {
    original = await readTextFile(file);
    if (original || io.login) {
      const result = await exec("gh", ["config", "get", "user", "-h", "github.com"]);
      if (result.code === 0) account = result.stdout.trim();
    }
  } catch { /* A live fetch still works without a cache. */ }

  const cached = decode(original);
  if (account && cached?.login === account) {
    previous = cached;
    if (!force && Date.now() - cached.updated < 30000) return { snapshot: cached, alerts: [] };
    showCached(cached);
  }

  let data;
  try {
    data = await loadPulls(exec);
  } catch (error) {
    if (io.login && account && io.login !== account) error.auth = true;
    throw error;
  }
  const result = advance(previous, data);
  try {
    if (original === undefined) throw new Error("Storage unavailable");
    if (!original) {
      const dir = await exec("mkdir", ["-p", "-m", "700", path]);
      if (dir.code !== 0) throw new Error("Cache directory unavailable");
    }
    const text = JSON.stringify({ version: 1, ...result.snapshot });
    // readTextFile has a 1 MiB UTF-8 limit. Keep larger results in memory.
    if (encodeURIComponent(text).replace(/%../g, "_").length > 1024 * 1024) throw new Error("Cache too large");
    await writeTextFile(file, text, original);
  } catch {
    result.alerts = [];
    const winner = decode(await readTextFile(file).catch(() => null));
    if (winner?.login === data.login && winner.updated > (previous?.updated ?? 0)) {
      result.snapshot = winner;
    } else result.cacheError = true;
  }
  return result;
}
