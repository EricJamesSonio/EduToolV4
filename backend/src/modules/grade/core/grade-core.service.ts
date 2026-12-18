import { Injectable } from '@nestjs/common';
import { MANUAL_ONLY_TYPES } from '@/modules/grading-scheme/constants/assessment-type.constants';

export interface SchemeCategory {
  name: string;
  type: string;
  weight: number;
  maxScore?: number | null;
}

export type RubricCategory = SchemeCategory;

/**
 * TICK-GRADE-005: is this category scored directly by the educator?
 *
 * Historically the only marker was the literal `type === 'manual'`, but that
 * value is never persisted: schemes store Behavior as `type='behavior'`. So a
 * manually-entered Behavior score was silently ignored by the grade engine,
 * which instead looked for assessments of `type='behavior'` and found none.
 *
 * `'manual'` is still honored (legacy rows and the frontend data-seeder both
 * emit it, even though the DTO rejects it — see FOLLOW_UPS.md), but the real
 * signal is the type set: participation / behavior / attendance /
 * performance_task are educator-scored categories that are entered directly on
 * the Grades page rather than produced by an assessment.
 *
 * Kept in one place because this decision is load-bearing for authoritative
 * grade math — it must be identical in `computeWeightedScore`,
 * `buildCategoryBreakdown`, and the totalActiveWeight reducers.
 */
export function isManualScoredCategory(type: string): boolean {
  return (
    type === 'manual' ||
    (MANUAL_ONLY_TYPES as readonly string[]).includes(type)
  );
}

/**
 * The maximum an educator may enter for a manually-scored category.
 *
 * TICK-GRADE-005: the editor needs a real cap, not an unbounded 0-100. Prefers
 * the scheme's explicit `maxScore`; otherwise falls back to the category weight
 * (Behavior at 20% behaves like "/20"). Returns null when neither is usable, so
 * callers can degrade to the previous unbounded behavior rather than guess.
 */
export function manualCategoryMax(
  category: Pick<SchemeCategory, 'maxScore' | 'weight'>,
): number | null {
  if (category.maxScore != null && category.maxScore > 0) {
    return category.maxScore;
  }
  if (category.weight != null && category.weight > 0) {
    return category.weight;
  }
  return null;
}

export interface GradeRange {
  minPercent: number;
  maxPercent: number;
  gradeValue: string;
  remark: string;
  isPassing: boolean;
}

export interface GradeComputationOptions {
  /**
   * Assessment ids excluded by the late-enrollment rule (Phase 2).
   * Excluded assessments are treated like exempted ones for averaging: they
   * contribute no percentage and do not count toward the category's active
   * status, so when every assessment in a category is excluded the category
   * drops out and the remaining weights renormalize. This is deliberately a
   * separate check from is_missed/is_exempted — it only decides presence in
   * the computation, never a score.
   */
  excludedAssessmentIds?: Set<string>;
}

@Injectable()
export class GradeCoreService {
  /**
   * Group assessments by type once so per-student scoring is O(A) lookups
   * instead of O(C·A) repeated filters. (Perf Phase 2 — pure refactor.)
   */
  private groupAssessmentsByType(allAssessments: any[]): Map<string, any[]> {
    const byType = new Map<string, any[]>();
    for (const assessment of allAssessments) {
      const list = byType.get(assessment.type);
      if (list) list.push(assessment);
      else byType.set(assessment.type, [assessment]);
    }
    return byType;
  }

  /**
   * Index a student's submissions by assessment id once so per-assessment
   * scoring is O(1) instead of O(N) linear scans. First row wins, matching
   * the previous Array.find() semantics exactly.
   */
  private indexSubmissionsByAssessment(
    studentSubmissions: any[],
  ): Map<string, any> {
    const byAssessment = new Map<string, any>();
    for (const sub of studentSubmissions) {
      if (!byAssessment.has(sub.assessment_id)) {
        byAssessment.set(sub.assessment_id, sub);
      }
    }
    return byAssessment;
  }

  /**
   * Index a student's manual scores by lowercased category once. First row
   * wins, matching the previous Array.find() semantics exactly.
   */
  private indexManualsByCategory(
    studentManualScores: any[],
  ): Map<string, any> {
    const byCategory = new Map<string, any>();
    for (const manual of studentManualScores) {
      const key = manual.category.toLowerCase();
      if (!byCategory.has(key)) {
        byCategory.set(key, manual);
      }
    }
    return byCategory;
  }
  /**
   * Compute weighted score for a student considering ALL assessments in the term.
   * Missing assessments (no submission or draft) count as 0.
   * Exempted submissions are skipped entirely; if a category's submissions are
   * all exempted, the category is excluded and the remaining weights renormalize.
   * Assessment ids in options.excludedAssessmentIds (late-enrollment rule) are
   * likewise skipped without penalty, mirroring the exempted pattern.
   * Per-assessment percentages are bounded at 100 (hybrid scores are summed).
   * Hybrid assessments use system_section_score + manual_section_score.
   */
  computeWeightedScore(
    studentSubmissions: any[],
    studentManualScores: any[],
    allAssessments: any[],
    categories: SchemeCategory[],
    options?: GradeComputationOptions,
  ): number {
    let totalWeightedScore = 0;
    let totalWeight = 0;

    // Perf Phase 2: build lookup maps once per call instead of
    // filter()/find() inside the category × assessment loops.
    const assessmentsByType = this.groupAssessmentsByType(allAssessments);
    const subByAssessment = this.indexSubmissionsByAssessment(
      studentSubmissions,
    );
    const manualByCategory = this.indexManualsByCategory(studentManualScores);

    for (const category of categories) {
      const weight = category.weight;

      if (isManualScoredCategory(category.type)) {
        const manual = manualByCategory.get(category.name.toLowerCase());
        if (manual !== undefined) {
          totalWeightedScore += manual.score * weight;
          totalWeight += weight;
        }
      } else {
        const categoryAssessments = assessmentsByType.get(category.type) ?? [];
        if (categoryAssessments.length === 0) continue;

        const percentages: number[] = [];
        let hasCounted = false;

        for (const assessment of categoryAssessments) {
          // Late-enrollment exclusion: skipped like an exempted submission —
          // no percentage pushed, doesn't keep the category "active".
          if (options?.excludedAssessmentIds?.has(assessment.id)) continue;
          const sub = subByAssessment.get(assessment.id);
          if (!sub) {
            // Missing assessment counts as zero instead of being dropped from
            // the average — handed-out assessments are not optional work.
            hasCounted = true;
            percentages.push(0);
            continue;
          }
          if (sub.status === 'exempted' || sub.is_exempted) continue;
          if (sub.is_missed) {
            hasCounted = true;
            percentages.push(0);
            continue;
          }
          hasCounted = true;
          const pct = this.percentageOfMerge(sub, assessment);
          percentages.push(pct);
        }

        // A category whose submissions are all exempted contributes nothing so
        // the remaining weights renormalize — it is never penalty-scored as 0
        // at its full weight.
        if (hasCounted) {
          const average =
            percentages.reduce((sum, p) => sum + p, 0) / percentages.length;
          totalWeightedScore += average * weight;
          totalWeight += weight;
        }
      }
    }

    if (totalWeight === 0) return 0;
    return Math.round((totalWeightedScore / totalWeight) * 100) / 100;
  }

  /**
   * Merge hybrid scores: for hybrid grading, use system + manual section scores.
   * Otherwise use manual_score ?? score.
   *
   * An educator-entered custom score (status 'custom' with a manual_score) is
   * an explicit override of the whole assessment, so it wins over the hybrid
   * section scores. Without this, a custom score on a hybrid assessment was
   * silently ignored by the grade computation.
   */
  mergeHybridScores(submission: any): number {
    if (submission.status === 'custom' && submission.manual_score != null) {
      return submission.manual_score;
    }
    if (
      submission.assessment?.grading_mode === 'hybrid' ||
      submission.manual_section_score != null
    ) {
      return (
        (submission.system_section_score ?? 0) +
        (submission.manual_section_score ?? 0)
      );
    }
    return submission.manual_score ?? submission.score ?? 0;
  }

  /**
   * Convert a single submission into a per-assessment percentage of its total.
   * Bounding at 100 keeps hybrid system+manual sums (or over-full manual
   * scores) from inflating the weighted average past a perfect score.
   */
  private percentageOfMerge(submission: any, assessment: any): number {
    const rawScore = this.mergeHybridScores(submission);
    const effectiveTotal =
      assessment.grading_mode === 'manual'
        ? (assessment.manual_max_score ?? assessment.total_items ?? 1)
        : assessment.total_items;
    if (!effectiveTotal || effectiveTotal <= 0) return 0;
    return Math.min(100, (rawScore / effectiveTotal) * 100);
  }

  buildCategoryBreakdown(
    studentSubmissions: any[],
    studentManualScores: any[],
    allAssessments: any[],
    categories: SchemeCategory[],
    totalActiveWeight: number,
    options?: GradeComputationOptions,
  ) {
    // Perf Phase 2: same lookup maps as computeWeightedScore — O(1) per
    // assessment instead of filter()/find() inside the loops.
    const assessmentsByType = this.groupAssessmentsByType(allAssessments);
    const subByAssessment = this.indexSubmissionsByAssessment(
      studentSubmissions,
    );
    const manualByCategory = this.indexManualsByCategory(studentManualScores);

    return categories.map((category) => {
      let rawAverage = 0;
      let manualScore: number | null = null;
      let isAllExempted = false;

      if (isManualScoredCategory(category.type)) {
        const manual = manualByCategory.get(category.name.toLowerCase());
        manualScore = manual?.score ?? null;
        if (manualScore != null) {
          rawAverage = manualScore;
        } else {
          isAllExempted = true;
        }
      } else {
        const categoryAssessments = assessmentsByType.get(category.type) ?? [];
        if (categoryAssessments.length > 0) {
          if (category.maxScore != null && category.maxScore > 0) {
            let totalRawScore = 0;
            let hasActive = false;
            for (const assessment of categoryAssessments) {
              // Late-enrollment exclusion mirrors the exempted skip below.
              if (options?.excludedAssessmentIds?.has(assessment.id)) continue;
              const sub = subByAssessment.get(assessment.id);
              if (!sub) continue;
              if (sub.status === 'exempted' || sub.is_exempted) continue;
              if (sub.is_missed) continue;
              totalRawScore += this.mergeHybridScores(sub);
              hasActive = true;
            }
            if (hasActive) {
              rawAverage = (totalRawScore / category.maxScore) * 100;
            } else if (categoryAssessments.length > 0) {
              isAllExempted = true;
            }
          } else {
            const percentages: number[] = [];
            let anyNonExemptedFound = false;

            for (const assessment of categoryAssessments) {
              // Late-enrollment exclusion mirrors the exempted skip below.
              if (options?.excludedAssessmentIds?.has(assessment.id)) continue;
              const sub = subByAssessment.get(assessment.id);
              if (!sub) {
                // No submission at all — cannot contribute a score
                continue;
              }
              if (sub.status === 'exempted' || sub.is_exempted) {
                continue;
              }
              if (sub.is_missed) {
                anyNonExemptedFound = true;
                percentages.push(0);
              } else {
                anyNonExemptedFound = true;
                const rawScore = this.mergeHybridScores(sub);
                const effectiveTotal =
                  assessment.grading_mode === 'manual'
                    ? (assessment.manual_max_score ??
                      assessment.total_items ??
                      1)
                    : assessment.total_items;
                const pct =
                  effectiveTotal > 0 ? (rawScore / effectiveTotal) * 100 : 0;
                percentages.push(pct);
              }
            }

            if (anyNonExemptedFound) {
              rawAverage =
                percentages.reduce((sum, p) => sum + p, 0) / percentages.length;
            } else if (categoryAssessments.length > 0) {
              isAllExempted = true;
            }
          }
        } else {
          // No assessments of this type — treat as non-contributing
          isAllExempted = true;
        }
      }

      const effectiveWeight =
        totalActiveWeight > 0 && !isAllExempted
          ? Math.round((category.weight / totalActiveWeight) * 10000) / 100
          : null;

      return {
        category: category.name,
        type: category.type,
        // TICK-GRADE-005: the frontend needs the cap to label the column
        // ("Behavior /20") and clamp the input, and needs `type` to decide the
        // column is editable at all (previously it inferred that from a
        // non-null manualScore, which could never bootstrap).
        isManualScored: isManualScoredCategory(category.type),
        maxScore: manualCategoryMax(category),
        weight: category.weight,
        rawAverage: isAllExempted ? null : Math.round(rawAverage * 100) / 100,
        manualScore,
        weightedScore: isAllExempted
          ? null
          : Math.round(rawAverage * category.weight * 100) / 100,
        isAllExempted,
        effectiveWeight,
      };
    });
  }

  resolveGrade(score: number, ranges: GradeRange[]): string {
    // Ranges are configured as contiguous integer bands (e.g. 75-79, 80-84).
    // Scores are floating point, so a boundary fraction like 79.95 would fall
    // between two bands; round to the nearest integer before matching so it
    // resolves inside the valid range instead of silently yielding 'N/A'.
    const rounded = Math.round(score);
    const match = ranges.find(
      (r) => rounded >= r.minPercent && rounded <= r.maxPercent,
    );
    return match?.gradeValue ?? 'N/A';
  }
}