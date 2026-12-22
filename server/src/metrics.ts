// Tiny in-memory ring of recent fan-out timings, shown on the admin screen.
const samples: number[] = [];
export function recordFanout(ms: number): void {
  samples.push(ms);
  if (samples.length > 200) samples.shift();
}
export function fanoutStats(): { lastMs: number | null; p95Ms: number | null; samples: number } {
  if (!samples.length) return { lastMs: null, p95Ms: null, samples: 0 };
  const sorted = [...samples].sort((a, b) => a - b);
  return { lastMs: samples[samples.length - 1]!, p95Ms: sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))]!, samples: samples.length };
}
