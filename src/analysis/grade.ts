/** Scores `v` 100 inside [lo, hi], falling linearly to 0 at `tol` outside the band. */
export function band(v: number, lo: number, hi: number, tol: number) {
  if (!isFinite(v)) return 0;
  if (v >= lo && v <= hi) return 100;
  const d = v < lo ? lo - v : v - hi;
  return Math.max(0, Math.round(100 * (1 - d / tol)));
}

export function letter(score: number) {
  if (score >= 93) return 'A+';
  if (score >= 87) return 'A';
  if (score >= 80) return 'B+';
  if (score >= 73) return 'B';
  if (score >= 66) return 'C+';
  if (score >= 58) return 'C';
  if (score >= 45) return 'D';
  return 'F';
}

export interface Criterion { name: string; weight: number; score: number; detail: string; tip: string }

export function gradeCriteria(items: Criterion[]) {
  const wsum = items.reduce((a, c) => a + c.weight, 0) || 1;
  const score = Math.round(items.reduce((a, c) => a + c.weight * c.score, 0) / wsum);
  const sorted = [...items].sort((a, b) => a.score - b.score);
  const feedback = sorted.filter((c) => c.score < 85).slice(0, 3).map((c) => c.tip);
  const best = [...items].sort((a, b) => b.score - a.score)[0];
  if (best && best.score >= 85) feedback.push(`Strength: ${best.name.toLowerCase()} — ${best.detail}.`);
  if (!feedback.length) feedback.push('Pro-level execution. Increase the speed or duration next time.');
  return {
    score,
    letter: letter(score),
    feedback,
    breakdown: items.map((c) => ({ name: c.name, score: c.score, detail: c.detail })),
  };
}
