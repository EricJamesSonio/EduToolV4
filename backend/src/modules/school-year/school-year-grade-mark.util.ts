import { ClassMark } from './dto/school-year-grades.dto';

export type PassFail = Extract<ClassMark, 'passed' | 'failed'>;

const PERCENT_PASSING = 75;
const SCALE_FAILING = 5;

export function resolvePassFail(
  finalGrade: string | null | undefined,
  outcome: string | null | undefined,
): PassFail | null {
  if (outcome === 'passed') return 'passed';
  if (outcome === 'failed') return 'failed';
  if (!finalGrade) return null;

  const text = finalGrade.trim();
  if (/^(f|failed)$/i.test(text)) return 'failed';
  if (/^(p|passed)$/i.test(text)) return 'passed';

  const value = Number.parseFloat(text);
  if (Number.isNaN(value)) return null;

  if (value <= SCALE_FAILING) {
    return value >= SCALE_FAILING ? 'failed' : 'passed';
  }
  return value < PERCENT_PASSING ? 'failed' : 'passed';
}