import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { getTodayLocalIsoDate } from '../utils/dateUtils';
import {
  X,
  FileSpreadsheet,
  Printer,
  Download,
  Church,
  BookOpen,
  Users,
  ArrowRight,
  Check
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { AttendanceRecord, EventType } from '../types';
import {
  AttendanceExportPerson,
  AttendanceExportServiceConfig,
  exportUnifiedAttendanceXLSX,
  formatArabicDayWithDate,
  getRecordedAttendanceDates
} from '../utils/excelService';

export type AttendanceExportFormat = 'xlsx' | 'pdf';
type EventScopeOption = 'combined' | 'mass' | 'sunday_school' | 'general_meeting';

export interface AttendanceExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  targetType: 'child' | 'servant' | 'supervisor';
  initialStage?: string;
  initialFormat?: AttendanceExportFormat;
}

const SERVICE_META: Record<
  'mass' | 'sunday_school' | 'general_meeting',
  AttendanceExportServiceConfig
> = {
  mass: {
    eventType: 'mass',
    label: 'القداس الإلهي',
    sheetName: 'حضور القداس'
  },
  sunday_school: {
    eventType: 'sunday_school',
    label: 'مدارس الأحد',
    sheetName: 'حضور مدارس الأحد'
  },
  general_meeting: {
    eventType: 'general_meeting',
    label: 'اجتماع الخدمة العام',
    sheetName: 'حضور اجتماع الخدمة'
  }
};

function buildRecordLookup(
  attendance: AttendanceRecord[],
  targetType: 'child' | 'servant' | 'supervisor',
  eventType: EventType
): Map<string, AttendanceRecord['records']> {
  const map = new Map<string, AttendanceRecord['records']>();
  for (const rec of attendance) {
    if (rec.targetType === targetType && rec.eventType === eventType) {
      const prev = map.get(rec.date) || {};
      map.set(rec.date, { ...prev, ...(rec.records || {}) });
    }
  }
  return map;
}

export const AttendanceExportModal: React.FC<AttendanceExportModalProps> = ({
  isOpen,
  onClose,
  targetType,
  initialStage = 'all',
  initialFormat = 'xlsx'
}) => {
  const {
    children,
    servants,
    supervisors,
    attendance,
    stagesList,
    role,
    currentUser
  } = useApp();

  const isStaff = targetType === 'servant' || targetType === 'supervisor';

  const [eventScope, setEventScope] = useState<EventScopeOption>('combined');
  const [selectedStage, setSelectedStage] = useState<string>(initialStage || 'all');
  const [exportFormat, setExportFormat] = useState<AttendanceExportFormat>(initialFormat);
  const [showPdfPreview, setShowPdfPreview] = useState(false);

  // Sync defaults each time modal opens
  useEffect(() => {
    if (isOpen) {
      setSelectedStage(initialStage || 'all');
      setExportFormat(initialFormat);
      setEventScope('combined');
      setShowPdfPreview(false);
    }
  }, [isOpen, initialStage, initialFormat]);

  // Cleanup print class on unmount or close
  useEffect(() => {
    const handleAfterPrint = () => {
      document.body.classList.remove('printing-attendance-export');
    };
    window.addEventListener('afterprint', handleAfterPrint);
    return () => {
      window.removeEventListener('afterprint', handleAfterPrint);
      document.body.classList.remove('printing-attendance-export');
    };
  }, []);

  // Accessible stages scoped by role
  const userStages = useMemo(() => {
    return Array.from(
      new Set(
        [
          currentUser?.assignedStage,
          ...(currentUser?.assignedStages || []),
          ...(currentUser?.assignments || []).map(a => a.stageName)
        ].filter((s): s is string => Boolean(s && s !== 'عامة' && s !== 'في انتظار التعيين'))
      )
    );
  }, [currentUser]);

  const availableStages = useMemo(() => {
    const registered = stagesList.filter(s => s.name && s.name !== 'عامة' && s.name !== 'في انتظار التعيين');
    if (role === 'amin_khedma_am' || userStages.length === 0) {
      return registered;
    }
    return registered.filter(s => userStages.includes(s.name));
  }, [stagesList, role, userStages]);

  // Base list of people for the current targetType
  const basePeople = useMemo<AttendanceExportPerson[]>(() => {
    if (targetType === 'child') {
      const scopedChildren =
        role === 'amin_khedma_am' || userStages.length === 0
          ? children
          : children.filter(
              c =>
                userStages.includes(c.stage) ||
                Boolean(c.secondaryStages?.some(s => userStages.includes(s)))
            );
      return scopedChildren.map(c => ({
        id: c.id,
        name: c.name,
        stageLabel: c.stage || '—'
      }));
    }

    if (targetType === 'supervisor') {
      const visible = supervisors.filter(
        s => s.is_directory_visible !== false && !s.title?.includes('أمين الخدمة العام')
      );
      return visible.map(s => ({
        id: s.id,
        name: s.name,
        stageLabel: s.supervisedStage || s.assignedStage || 'عامة'
      }));
    }

    const visibleServants = servants.filter(
      s => s.is_directory_visible !== false && !s.roleTitle?.includes('أمين الخدمة العام')
    );
    const scopedServants =
      role === 'amin_khedma_am' || userStages.length === 0
        ? visibleServants
        : visibleServants.filter(
            s =>
              userStages.includes(s.assignedStage) ||
              Boolean(s.assignedStages?.some(st => userStages.includes(st))) ||
              Boolean(s.assignments?.some(a => userStages.includes(a.stageName)))
          );

    return scopedServants.map(s => ({
      id: s.id,
      name: s.name,
      stageLabel: s.assignedStage || 'تحت التوزيع'
    }));
  }, [targetType, children, servants, supervisors, role, userStages]);

  // Helper to check if a person belongs to a given stage name
  const matchesStage = useMemo(() => {
    const childMap = new Map(children.map(c => [c.id, c]));
    const servantMap = new Map(servants.map(s => [s.id, s]));
    const supMap = new Map(supervisors.map(s => [s.id, s]));

    return (personId: string, stageName: string): boolean => {
      if (stageName === 'all') return true;
      if (targetType === 'child') {
        const c = childMap.get(personId);
        if (!c) return false;
        return c.stage === stageName || Boolean(c.secondaryStages?.includes(stageName));
      }
      if (targetType === 'supervisor') {
        const s = supMap.get(personId);
        if (!s) return false;
        return s.supervisedStage === stageName || s.assignedStage === stageName;
      }
      const s = servantMap.get(personId);
      if (!s) return false;
      return (
        s.assignedStage === stageName ||
        Boolean(s.assignedStages?.includes(stageName)) ||
        Boolean(s.assignments?.some(a => a.stageName === stageName))
      );
    };
  }, [targetType, children, servants, supervisors]);

  // People matching the currently selected stage filter
  const filteredPeople = useMemo(() => {
    if (selectedStage === 'all') return basePeople;
    return basePeople.filter(p => matchesStage(p.id, selectedStage));
  }, [basePeople, selectedStage, matchesStage]);

  // Stage chip counts
  const stageCounts = useMemo(() => {
    const counts: Record<string, number> = { all: basePeople.length };
    for (const st of availableStages) {
      counts[st.name] = basePeople.filter(p => matchesStage(p.id, st.name)).length;
    }
    return counts;
  }, [availableStages, basePeople, matchesStage]);

  // Selected services list for export/preview
  const selectedServices = useMemo<AttendanceExportServiceConfig[]>(() => {
    if (eventScope === 'mass') return [SERVICE_META.mass];
    if (eventScope === 'sunday_school') return [SERVICE_META.sunday_school];
    if (eventScope === 'general_meeting') return [SERVICE_META.general_meeting];
    if (isStaff) {
      return [SERVICE_META.mass, SERVICE_META.sunday_school, SERVICE_META.general_meeting];
    }
    return [SERVICE_META.mass, SERVICE_META.sunday_school];
  }, [eventScope, isStaff]);

  // Recorded day counts for summary stats
  const massDaysCount = useMemo(
    () => getRecordedAttendanceDates(attendance, targetType, 'mass').length,
    [attendance, targetType]
  );
  const sundayDaysCount = useMemo(
    () => getRecordedAttendanceDates(attendance, targetType, 'sunday_school').length,
    [attendance, targetType]
  );
  const meetingDaysCount = useMemo(
    () => getRecordedAttendanceDates(attendance, targetType, 'general_meeting').length,
    [attendance, targetType]
  );

  // Precomputed report matrices for PDF preview & printing
  const previewMatrices = useMemo(() => {
    return selectedServices.map(service => {
      const dates = getRecordedAttendanceDates(attendance, targetType, service.eventType);
      const recordByDate = buildRecordLookup(attendance, targetType, service.eventType);
      const rows = filteredPeople.map((person, idx) => {
        let presentCount = 0;
        let absentCount = 0;
        const cells = dates.map(d => {
          const entry = recordByDate.get(d)?.[person.id];
          if (entry?.status === 'present') {
            presentCount++;
            return 'present' as const;
          }
          if (entry?.status === 'absent') {
            absentCount++;
            return 'absent' as const;
          }
          return 'none' as const;
        });
        const total = presentCount + absentCount;
        const rate = total > 0 ? Math.round((presentCount / total) * 100) : null;
        return {
          index: idx + 1,
          person,
          cells,
          presentCount,
          absentCount,
          rate
        };
      });
      return { service, dates, rows };
    });
  }, [selectedServices, attendance, targetType, filteredPeople]);

  if (!isOpen) return null;

  const peopleUnitLabel =
    targetType === 'child' ? 'عدد المخدومين' : targetType === 'supervisor' ? 'عدد الأمناء' : 'عدد الخدام';
  const personColHeader =
    targetType === 'child' ? 'اسم المخدوم' : targetType === 'supervisor' ? 'اسم الأمين' : 'اسم الخادم';
  const stageDisplayLabel = selectedStage === 'all' ? 'جميع المراحل والفصول' : selectedStage;
  const reportTitleArabic =
    targetType === 'child'
      ? 'كشف حضور المخدومين (الأولاد)'
      : targetType === 'supervisor'
      ? 'كشف حضور أمناء الفصول والمساعدين'
      : 'كشف حضور الخدام';

  const thirdStatLabel =
    isStaff && eventScope === 'general_meeting'
      ? 'أيام الاجتماع'
      : isStaff && eventScope === 'combined'
      ? 'مدارس الأحد / الاجتماع'
      : 'أيام مدارس الأحد';

  const thirdStatValue =
    isStaff && eventScope === 'general_meeting'
      ? meetingDaysCount
      : isStaff && eventScope === 'combined'
      ? `${sundayDaysCount} / ${meetingDaysCount}`
      : sundayDaysCount;

  const handlePrimaryAction = () => {
    if (exportFormat === 'xlsx') {
      exportUnifiedAttendanceXLSX({
        targetType,
        people: filteredPeople,
        attendance,
        selectedServices,
        stageLabel: selectedStage === 'all' ? 'الكل' : selectedStage
      });
      onClose();
    } else {
      setShowPdfPreview(true);
    }
  };

  const handleTriggerPrint = () => {
    document.body.classList.add('printing-attendance-export');
    setTimeout(() => {
      window.print();
      setTimeout(() => {
        document.body.classList.remove('printing-attendance-export');
      }, 600);
    }, 80);
  };

  // Shared print/PDF sheet markup (rendered inside preview modal AND print portal)
  const renderReportSheet = (isPortal = false) => (
    <div
      dir="rtl"
      className={
        isPortal
          ? 'attendance-export-print-portal bg-white text-stone-900 p-4 font-["Cairo",sans-serif]'
          : 'bg-white text-stone-900 p-4 sm:p-6 rounded-2xl border border-[#D4AF37]/40 shadow-sm space-y-6'
      }
    >
      {/* Church Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b-2 border-[#7A1523]">
        <div className="flex items-center gap-3">
          <img
            src="/church_logo.jpg"
            alt="شعار الكنيسة"
            className="w-12 h-12 rounded-full object-cover ring-2 ring-[#D4AF37] shrink-0"
            referrerPolicy="no-referrer"
          />
          <div>
            <h2 className="text-base sm:text-lg font-black text-[#7A1523]">
              كنيسة ماريوحنا المعمدان بالمعراج
            </h2>
            <p className="text-xs font-bold text-stone-600">
              مطرانية المعادي للأقباط الأرثوذكس • {reportTitleArabic}
            </p>
          </div>
        </div>
        <div className="text-xs font-bold text-stone-700 bg-[#FAF7F2] border border-[#D4AF37]/50 rounded-xl px-3 py-2 space-y-0.5">
          <div>المرحلة / الفصل: <span className="text-[#7A1523] font-black">{stageDisplayLabel}</span></div>
          <div>الإجمالي: <span className="font-black">{filteredPeople.length}</span> • تاريخ الطباعة: <span className="font-mono">{getTodayLocalIsoDate()}</span></div>
        </div>
      </div>

      {/* Tables per selected service */}
      {previewMatrices.map((matrix, mIdx) => (
        <div
          key={matrix.service.eventType}
          className={`space-y-2.5 ${mIdx > 0 ? 'export-page-break pt-4 border-t border-amber-200/70' : 'pt-2'}`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-black text-[#7A1523] flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-[#D4AF37] inline-block" />
              <span>{matrix.service.sheetName}</span>
            </h3>
            <span className="text-[11px] font-bold text-stone-600">
              عدد الأيام المسجلة: {matrix.dates.length}
            </span>
          </div>

          <div className="overflow-x-auto rounded-xl border border-[#D4AF37]/50">
            <table className="w-full text-xs border-collapse min-w-[520px]">
              <thead>
                <tr className="bg-[#7A1523] text-[#FAF7F2]">
                  <th className="p-2 border border-[#966411]/40 font-black whitespace-nowrap w-9">م</th>
                  <th className="p-2 border border-[#966411]/40 font-black text-right whitespace-nowrap">{personColHeader}</th>
                  <th className="p-2 border border-[#966411]/40 font-black whitespace-nowrap">المرحلة</th>
                  {matrix.dates.map(d => (
                    <th key={d} className="p-2 border border-[#966411]/40 font-bold whitespace-nowrap text-[10px]">
                      {formatArabicDayWithDate(d)}
                    </th>
                  ))}
                  <th className="p-2 border border-[#966411]/40 font-black whitespace-nowrap">حضور</th>
                  <th className="p-2 border border-[#966411]/40 font-black whitespace-nowrap">غياب</th>
                  <th className="p-2 border border-[#966411]/40 font-black whitespace-nowrap">النسبة</th>
                </tr>
              </thead>
              <tbody>
                {matrix.rows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={matrix.dates.length + 6}
                      className="p-6 text-center text-stone-500 font-bold"
                    >
                      لا توجد بيانات مطابقة للمرحلة المختارة
                    </td>
                  </tr>
                ) : (
                  matrix.rows.map(r => (
                    <tr key={r.person.id} className="even:bg-[#FAF7F2]/60">
                      <td className="p-1.5 border border-stone-200 text-center font-mono font-bold">{r.index}</td>
                      <td className="p-1.5 border border-stone-200 text-right font-bold whitespace-nowrap">{r.person.name}</td>
                      <td className="p-1.5 border border-stone-200 text-center text-[11px] whitespace-nowrap">{r.person.stageLabel}</td>
                      {r.cells.map((st, cIdx) => (
                        <td
                          key={matrix.dates[cIdx]}
                          className={`p-1.5 border border-stone-200 text-center font-bold whitespace-nowrap ${
                            st === 'present'
                              ? 'status-present bg-emerald-50 text-emerald-700'
                              : st === 'absent'
                              ? 'status-absent bg-rose-50 text-rose-700'
                              : 'text-stone-400'
                          }`}
                        >
                          {st === 'present' ? 'حاضر' : st === 'absent' ? 'غائب' : '—'}
                        </td>
                      ))}
                      <td className="p-1.5 border border-stone-200 text-center font-black text-emerald-700">{r.presentCount}</td>
                      <td className="p-1.5 border border-stone-200 text-center font-black text-rose-700">{r.absentCount}</td>
                      <td className="p-1.5 border border-stone-200 text-center font-black text-[#7A1523]">
                        {r.rate !== null ? `${r.rate}%` : '—'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ))}

      {/* Footer / Signatures */}
      <div className="pt-5 mt-6 border-t-2 border-[#D4AF37]/60 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs font-bold text-stone-700">
        <div>توقيع خادم الفصل: ......................</div>
        <div>توقيع أمين المرحلة: ......................</div>
        <div>اعتماد أمين الخدمة العام: ......................</div>
      </div>
    </div>
  );

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/65 backdrop-blur-xs animate-in fade-in duration-200 no-print"
        onClick={onClose}
        dir="rtl"
      >
        <div
          className={`bg-white dark:bg-[#1a0a12] w-full ${
            showPdfPreview ? 'sm:max-w-5xl' : 'sm:max-w-lg'
          } max-h-[92vh] rounded-t-3xl sm:rounded-3xl shadow-2xl border border-[#D4AF37]/40 dark:border-[#4d1d2c] flex flex-col overflow-hidden transition-all`}
          onClick={e => e.stopPropagation()}
        >
          {/* Header */}
          <div className="bg-[#F7F3EA] dark:bg-[#240d18] px-4 sm:px-5 py-4 border-b border-amber-200/80 dark:border-[#3e1423] flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-11 h-11 rounded-2xl bg-[#7A1523] text-[#FAF7F2] flex items-center justify-center shadow-sm border border-[#D4AF37]/50 shrink-0">
                {showPdfPreview || exportFormat === 'pdf' ? (
                  <Printer className="w-5 h-5" />
                ) : (
                  <FileSpreadsheet className="w-5 h-5" />
                )}
              </div>
              <div className="min-w-0">
                <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-stone-100 leading-tight">
                  {showPdfPreview
                    ? 'معاينة وطباعة جدول الحضور (PDF)'
                    : 'تحميل وتصدير جداول الحضور'}
                </h2>
                <p className="text-xs text-slate-600 dark:text-stone-400 mt-0.5 leading-snug">
                  {showPdfPreview
                    ? 'نسخة منسقة بالهوية الخمرية والذهبية وجاهزة للطباعة أو الحفظ كـ PDF'
                    : 'تصدير جدول منسق بالأسماء والأيام وحالة كل يوم (حاضر / غائب)'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق"
              className="p-2 rounded-xl text-slate-500 hover:text-slate-800 hover:bg-black/5 dark:text-stone-400 dark:hover:text-stone-100 dark:hover:bg-white/10 transition-colors cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Scrollable Body */}
          {showPdfPreview ? (
            <div className="flex-1 overflow-y-auto p-3 sm:p-5 bg-[#FAF7F2] dark:bg-[#14060d]">
              {renderReportSheet(false)}
            </div>
          ) : (
            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5 bg-white dark:bg-[#1a0a12]">
              {/* Section 1: Event / Content Selection */}
              <div className="space-y-2.5">
                <label className="block text-sm font-black text-slate-900 dark:text-stone-100">
                  اختر جدول الحضور المطلوب تحميله:
                </label>

                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={() => setEventScope('combined')}
                    className={`w-full py-3 px-4 rounded-2xl text-sm font-black transition-all flex items-center justify-center gap-2 cursor-pointer border ${
                      eventScope === 'combined'
                        ? 'bg-[#7A1523] text-white border-[#7A1523] shadow-sm'
                        : 'bg-white dark:bg-[#230c17] text-slate-800 dark:text-stone-200 border-amber-200/90 dark:border-[#4d1d2c] hover:bg-[#FAF7F2] dark:hover:bg-[#2e101f]'
                    }`}
                  >
                    <span>
                      {isStaff
                        ? 'القداس ومدارس الأحد والاجتماع معاً'
                        : 'القداس ومدارس الأحد معاً'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setEventScope('mass')}
                    className={`w-full py-3 px-4 rounded-2xl text-sm font-bold transition-all flex items-center justify-center gap-2 cursor-pointer border ${
                      eventScope === 'mass'
                        ? 'bg-[#7A1523] text-white border-[#7A1523] shadow-sm'
                        : 'bg-white dark:bg-[#230c17] text-slate-800 dark:text-stone-200 border-amber-200/90 dark:border-[#4d1d2c] hover:bg-[#FAF7F2] dark:hover:bg-[#2e101f]'
                    }`}
                  >
                    <Church className="w-4 h-4 shrink-0" />
                    <span>القداس فقط</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setEventScope('sunday_school')}
                    className={`w-full py-3 px-4 rounded-2xl text-sm font-bold transition-all flex items-center justify-center gap-2 cursor-pointer border ${
                      eventScope === 'sunday_school'
                        ? 'bg-[#7A1523] text-white border-[#7A1523] shadow-sm'
                        : 'bg-white dark:bg-[#230c17] text-slate-800 dark:text-stone-200 border-amber-200/90 dark:border-[#4d1d2c] hover:bg-[#FAF7F2] dark:hover:bg-[#2e101f]'
                    }`}
                  >
                    <BookOpen className="w-4 h-4 shrink-0" />
                    <span>مدارس الأحد فقط</span>
                  </button>

                  {isStaff && (
                    <button
                      type="button"
                      onClick={() => setEventScope('general_meeting')}
                      className={`w-full py-3 px-4 rounded-2xl text-sm font-bold transition-all flex items-center justify-center gap-2 cursor-pointer border ${
                        eventScope === 'general_meeting'
                          ? 'bg-[#7A1523] text-white border-[#7A1523] shadow-sm'
                          : 'bg-white dark:bg-[#230c17] text-slate-800 dark:text-stone-200 border-amber-200/90 dark:border-[#4d1d2c] hover:bg-[#FAF7F2] dark:hover:bg-[#2e101f]'
                      }`}
                    >
                      <Users className="w-4 h-4 shrink-0" />
                      <span>اجتماع الخدمة العام فقط</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Section 2: Stage / Class Filter Pills */}
              <div className="space-y-2.5">
                <label className="block text-sm font-black text-slate-900 dark:text-stone-100">
                  المرحلة / الفصل:
                </label>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedStage('all')}
                    className={`px-3.5 py-2 rounded-xl text-xs font-black transition-all cursor-pointer border whitespace-nowrap ${
                      selectedStage === 'all'
                        ? 'bg-[#9A6B12] text-white border-[#9A6B12] shadow-xs'
                        : 'bg-white dark:bg-[#230c17] text-slate-700 dark:text-stone-200 border-amber-200/90 dark:border-[#4d1d2c] hover:bg-[#FAF7F2]'
                    }`}
                  >
                    الكل ({stageCounts.all ?? 0})
                  </button>

                  {availableStages.map(st => {
                    const count = stageCounts[st.name] ?? 0;
                    const isActive = selectedStage === st.name;
                    return (
                      <button
                        key={st.id || st.name}
                        type="button"
                        onClick={() => setSelectedStage(st.name)}
                        className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer border whitespace-nowrap ${
                          isActive
                            ? 'bg-[#9A6B12] text-white border-[#9A6B12] shadow-xs'
                            : 'bg-white dark:bg-[#230c17] text-slate-700 dark:text-stone-200 border-amber-200/90 dark:border-[#4d1d2c] hover:bg-[#FAF7F2]'
                        }`}
                      >
                        {st.name} ({count})
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Section 3: File Format Selector (Excel vs PDF) */}
              <div className="space-y-2.5">
                <label className="block text-sm font-black text-slate-900 dark:text-stone-100">
                  صيغة الملف المطلوبة:
                </label>

                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setExportFormat('xlsx')}
                    className={`p-3 rounded-2xl border-2 text-right transition-all cursor-pointer flex items-start gap-2.5 ${
                      exportFormat === 'xlsx'
                        ? 'bg-emerald-50/90 dark:bg-emerald-950/30 border-emerald-600 shadow-xs'
                        : 'bg-white dark:bg-[#230c17] border-amber-200/80 dark:border-[#4d1d2c] hover:bg-[#FAF7F2]'
                    }`}
                  >
                    <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                      exportFormat === 'xlsx' ? 'bg-emerald-600 text-white' : 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                    }`}>
                      <FileSpreadsheet className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs sm:text-sm font-black text-slate-900 dark:text-stone-100 whitespace-nowrap">
                          Excel (.xlsx)
                        </span>
                        {exportFormat === 'xlsx' && (
                          <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        )}
                      </div>
                      <span className="block text-[10px] sm:text-[11px] font-semibold text-slate-500 dark:text-stone-400 mt-0.5 leading-snug">
                        جدول منسق قابل للتعديل
                      </span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setExportFormat('pdf')}
                    className={`p-3 rounded-2xl border-2 text-right transition-all cursor-pointer flex items-start gap-2.5 ${
                      exportFormat === 'pdf'
                        ? 'bg-[#FAF7F2] dark:bg-[#2e101d] border-[#7A1523] shadow-xs'
                        : 'bg-white dark:bg-[#230c17] border-amber-200/80 dark:border-[#4d1d2c] hover:bg-[#FAF7F2]'
                    }`}
                  >
                    <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                      exportFormat === 'pdf' ? 'bg-[#7A1523] text-white' : 'bg-amber-100 dark:bg-[#381422] text-[#7A1523] dark:text-[#D4AF37]'
                    }`}>
                      <Printer className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs sm:text-sm font-black text-slate-900 dark:text-stone-100 whitespace-nowrap">
                          PDF / طباعة
                        </span>
                        {exportFormat === 'pdf' && (
                          <Check className="w-3.5 h-3.5 text-[#7A1523] dark:text-[#D4AF37] shrink-0" />
                        )}
                      </div>
                      <span className="block text-[10px] sm:text-[11px] font-semibold text-slate-500 dark:text-stone-400 mt-0.5 leading-snug">
                        نسخة جاهزة للطباعة والحفظ
                      </span>
                    </div>
                  </button>
                </div>
              </div>

              {/* Section 4: Live Summary Card */}
              <div className="rounded-2xl bg-[#FAF7F2] dark:bg-[#230d18] border border-[#D4AF37]/45 dark:border-[#4d1d2c] p-4 space-y-3">
                <h3 className="text-xs sm:text-sm font-black text-[#7A1523] dark:text-[#D4AF37]">
                  {exportFormat === 'xlsx'
                    ? 'محتوى ملف Excel الذي سيتم تحميله:'
                    : 'ملخص تقرير PDF الجاهز للطباعة:'}
                </h3>

                <div className="grid grid-cols-3 gap-2">
                  <div className="bg-white dark:bg-[#1a0a12] rounded-xl p-2.5 text-center border border-amber-200/70 dark:border-[#3e1423] shadow-2xs">
                    <div className="text-[11px] font-bold text-slate-500 dark:text-stone-400 leading-tight">
                      {peopleUnitLabel}
                    </div>
                    <div className="text-xl font-black text-slate-950 dark:text-stone-100 tabular-nums mt-1">
                      {filteredPeople.length}
                    </div>
                  </div>

                  <div className="bg-white dark:bg-[#1a0a12] rounded-xl p-2.5 text-center border border-amber-200/70 dark:border-[#3e1423] shadow-2xs">
                    <div className="text-[11px] font-bold text-slate-500 dark:text-stone-400 leading-tight">
                      أيام القداس المسجلة
                    </div>
                    <div className="text-xl font-black text-[#7A1523] dark:text-[#e5bd5c] tabular-nums mt-1">
                      {massDaysCount}
                    </div>
                  </div>

                  <div className="bg-white dark:bg-[#1a0a12] rounded-xl p-2.5 text-center border border-amber-200/70 dark:border-[#3e1423] shadow-2xs">
                    <div className="text-[11px] font-bold text-slate-500 dark:text-stone-400 leading-tight">
                      {thirdStatLabel}
                    </div>
                    <div className="text-xl font-black text-emerald-700 dark:text-emerald-400 tabular-nums mt-1">
                      {thirdStatValue}
                    </div>
                  </div>
                </div>

                <p className="text-[11px] sm:text-xs font-medium text-slate-600 dark:text-stone-300 leading-relaxed">
                  {exportFormat === 'xlsx'
                    ? 'يحتوي الملف على أوراق عمل منظمة من اليمين لليسار (RTL): عمود للأسماء وأعمدة للأيام المسجلة مملوءة بحالة كل شخص (حاضر أو غائب أو —)، بالإضافة إلى إجمالي الحضور والغياب والنسبة % وورقة «سجل الأيام التفصيلي».'
                    : 'سيتم فتح معاينة رسمية منسقة بهوية الكنيسة الخمرية والذهبية وتحتوي على ترويسة الكنيسة واسم المرحلة ونفس الجداول المختارة مع تذييل للتوقيعات، جاهزة للطباعة أو الحفظ بصيغة PDF.'}
                </p>
              </div>
            </div>
          )}

          {/* Section 5: Sticky Bottom Footer */}
          <div className="bg-[#FAF7F2] dark:bg-[#220b16] px-4 sm:px-5 py-3.5 border-t border-amber-200/80 dark:border-[#3e1423] flex items-center gap-2.5 shrink-0">
            {showPdfPreview ? (
              <>
                <button
                  type="button"
                  onClick={handleTriggerPrint}
                  className="flex-1 py-3 px-4 rounded-2xl bg-[#7A1523] hover:bg-[#5f101b] text-white text-xs sm:text-sm font-black shadow-md transition-all inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Printer className="w-4 h-4 shrink-0" />
                  <span>طباعة / حفظ كـ PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowPdfPreview(false)}
                  className="py-3 px-4 rounded-2xl bg-white dark:bg-[#2d101f] text-slate-700 dark:text-stone-200 border border-amber-200/90 dark:border-[#4d1d2c] text-xs sm:text-sm font-bold hover:bg-amber-50 transition-colors inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <ArrowRight className="w-4 h-4 shrink-0" />
                  <span>رجوع</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handlePrimaryAction}
                  disabled={filteredPeople.length === 0}
                  className="flex-1 py-3 px-4 rounded-2xl bg-[#7A1523] hover:bg-[#5f101b] disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs sm:text-sm font-black shadow-md transition-all inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  {exportFormat === 'xlsx' ? (
                    <>
                      <Download className="w-4 h-4 shrink-0" />
                      <span>تحميل جدول الحضور الآن (.xlsx)</span>
                    </>
                  ) : (
                    <>
                      <Printer className="w-4 h-4 shrink-0" />
                      <span>طباعة / حفظ كـ PDF</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="py-3 px-5 rounded-2xl bg-white dark:bg-[#2d101f] text-slate-700 dark:text-stone-200 border border-amber-200/90 dark:border-[#4d1d2c] text-xs sm:text-sm font-bold hover:bg-amber-50 transition-colors cursor-pointer shrink-0"
                >
                  إغلاق
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Isolated Print Portal (only visible during window.print() when printing-attendance-export is active) */}
      {showPdfPreview && createPortal(renderReportSheet(true), document.body)}
    </>
  );
};
