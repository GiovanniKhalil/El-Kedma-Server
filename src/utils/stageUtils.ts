import { AttendanceRecord, StageItem, StageType } from '../types';

export function getStageType(stage?: StageItem | null): StageType {
  return stage?.type === 'activity' ? 'activity' : 'class';
}

export function getStageTypeByName(stageName: string, stages: StageItem[]): StageType {
  if (!stageName) return 'class';
  const clean = stageName.trim();
  const matched = stages.find(s => s.name === clean || s.id === clean);
  return getStageType(matched);
}

export function isRegularStageName(stageName: string, stages: StageItem[]): boolean {
  const clean = (stageName || '').trim();
  if (!clean || clean === 'عامة' || clean === 'في انتظار التعيين' || clean === 'all') {
    return false;
  }
  return getStageTypeByName(clean, stages) === 'class';
}

export function getStageTypeLabel(type: StageType): string {
  return type === 'activity' ? 'نشاط' : 'فصل عادي';
}

export function getStageTypeBadgeClass(type: StageType): string {
  return type === 'activity'
    ? 'bg-indigo-100 text-indigo-800 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-200 dark:border-indigo-800/60'
    : 'bg-[#7A1523]/10 text-[#7A1523] border-[#7A1523]/25 dark:bg-[#7A1523]/30 dark:text-[#F4E6C1] dark:border-[#D4AF37]/40';
}

export function getAssignmentRoleLabel(role: string): string {
  if (role === 'amin_fasl' || role === 'captain') return 'أمين فصل';
  if (role === 'mosaed_amin' || role === 'first_mate') return 'مساعد أمين فصل';
  if (role === 'general_dock') return 'تحت التوزيع';
  return 'خادم';
}

export interface PersonAttendanceStats {
  presentCount: number;
  absentCount: number;
  totalRecorded: number;
  rate: number | null;
}

export function computePersonAttendanceStats(
  attendance: AttendanceRecord[],
  targetType: 'child' | 'servant' | 'supervisor',
  personId: string
): PersonAttendanceStats {
  let presentCount = 0;
  let absentCount = 0;

  for (const rec of attendance) {
    if (rec.targetType !== targetType) continue;
    const entry = rec.records?.[personId];
    if (!entry) continue;
    if (entry.status === 'present') presentCount++;
    else if (entry.status === 'absent') absentCount++;
  }

  const totalRecorded = presentCount + absentCount;
  const rate = totalRecorded > 0 ? Math.round((presentCount / totalRecorded) * 100) : null;
  return { presentCount, absentCount, totalRecorded, rate };
}

export function getAttendanceBadgeClass(rate: number | null): string {
  if (rate === null) {
    return 'bg-stone-100 text-stone-600 border-stone-200 dark:bg-stone-800 dark:text-stone-400 dark:border-stone-700';
  }
  if (rate >= 75) {
    return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/60';
  }
  if (rate >= 50) {
    return 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/60';
  }
  return 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800/60';
}
