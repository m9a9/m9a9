// Made-up numbers, used only when nothing has been fetched. Cards that use them say "Sample data".
export function sampleData() {
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const today = new Date();
  const start = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - 364));
  start.setUTCDate(start.getUTCDate() - start.getUTCDay());
  const weeks = [];
  let total = 0;
  for (const d = start; d <= today; d.setUTCDate(d.getUTCDate() + 1)) {
    if (d.getUTCDay() === 0) weeks.push([]);
    const count = rand() < 0.55 ? 0 : Math.ceil(rand() * rand() * 12);
    total += count;
    weeks.at(-1).push({ date: d.toISOString().slice(0, 10), count });
  }
  return {
    fetchedAt: today.toISOString(), commits: 240, pullRequests: 18, issues: 7, stars: 12, repos: 9, followers: 15,
    totalContributions: total, weeks,
    languages: { 'Jupyter Notebook': 620, TSQL: 210, Python: 120, Other: 50 },
  };
}
