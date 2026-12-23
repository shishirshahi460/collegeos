export interface GradeBandInput {
  grade: string;
  minPercent: number;
  gradePoint: number;
  description?: string;
}

/** Scale thik chha bhane null, natra problem ko message. */
export function scaleProblem(scale: readonly GradeBandInput[], maxGpa: number): string | null {
  if (scale.length < 2) return 'A grading scale needs at least 2 grades';

  const sorted = [...scale].sort((a, b) => a.minPercent - b.minPercent);
  if (sorted[0].minPercent !== 0) return 'The lowest grade must start at 0%';

  const labels = new Set<string>();
  for (let i = 0; i < sorted.length; i += 1) {
    const band = sorted[i];
    const label = band.grade.trim().toUpperCase();
    if (labels.has(label)) return `Grade "${band.grade}" is listed more than once`;
    labels.add(label);

    if (band.gradePoint > maxGpa) {
      return `The grade point for "${band.grade}" is above the maximum of ${maxGpa}`;
    }
    if (i > 0) {
      const prev = sorted[i - 1];
      if (band.minPercent === prev.minPercent) return `Two grades start at ${band.minPercent}%`;
      if (band.gradePoint < prev.gradePoint) {
        return `A higher percentage cannot give a lower grade point ("${band.grade}")`;
      }
    }
  }
  return null;
}

/** Percentage ko grade: sabaibhanda thulo minPercent jo percentage bhanda sano/barabar chha. */
export function gradeFor<T extends GradeBandInput>(scale: readonly T[], percent: number): T | null {
  if (!Number.isFinite(percent) || percent < 0 || percent > 100) return null;
  let best: T | null = null;
  for (const band of scale) {
    if (band.minPercent <= percent && (!best || band.minPercent > best.minPercent)) best = band;
  }
  return best;
}