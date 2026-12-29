import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { getTodayLocalIsoDate } from '../utils/dateUtils';
import {
  X,
  FileSpreadsheet,
  Printer,
  Download,
  ArrowRight,
  Check,
  Users,
  Crown,
  ShieldCheck
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Child, Servant, Supervisor } from '../types';
import {
  exportChildrenToXLSX,
  exportServantsToXLSX,
  exportSupervisorsToXLSX
} from '../utils/excelService';
import { calculateExactAge } from '../utils/ageUtils';
import { getStageTypeByName } from '../utils/stageUtils';

export type DirectoryExportFormat = 'xlsx' | 'pdf';
export type DirectoryTargetType = 'child' | 'servant' | 'supervisor';

export interface DirectoryExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  targetType: DirectoryTargetType;
  initialStage?: string;
  initialRoleFilter?: 'all' | 'supervisor' | 'assistant';
  initialFormat?: DirectoryExportFormat;
}

export const DirectoryExportModal: React.FC<DirectoryExportModalProps> = ({
  isOpen,
  onClose,
  targetType,
  initialStage = 'all',
  initialRoleFilter = 'all',
  initialFormat = 'xlsx'
}) => {
  const {
    children,
    servants,
    supervisors,
    stagesList,
    role,
    currentUser
  } = useApp();

  const [selectedStage, setSelectedStage] = useState<string>(initialStage || 'all');
  const [supRoleFilter, setSupRoleFilter] = useState<'all' | 'supervisor' | 'assistant'>(initialRoleFilter);
  const [exportFormat, setExportFormat] = useState<DirectoryExportFormat>(initialFormat);
  const [showPdfPreview, setShowPdfPreview] = useState(false);

  // Sync defaults each time modal opens
  useEffect(() => {
    if (isOpen) {
      setSelectedStage(initialStage || 'all');
      setSupRoleFilter(initialRoleFilter || 'all');
      setExportFormat(initialFormat);
      setShowPdfPreview(false);
    }
  }, [isOpen, initialStage, initialRoleFilter, initialFormat]);

  // Cleanup print class on unmount or after printing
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

  // Base scoped records before stage filter inside modal
  const baseChildren = useMemo<Child[]>(() => {
    if (targetType !== 'child') return [];
    if (role === 'amin_khedma_am' || userStages.length === 0) return children;
    return children.filter(
      c =>
        userStages.includes(c.stage) ||
        Boolean(c.secondaryStages?.some(s => userStages.includes(s)))
    );
  }, [targetType, children, role, userStages]);

  const baseServants = useMemo<Servant[]>(() => {
    if (targetType !== 'servant') return [];
    const visible = servants.filter(
      s => s.is_directory_visible !== false && !s.roleTitle?.includes('أمين الخدمة العام')
    );
    if (role === 'amin_khedma_am' || userStages.length === 0) return visible;
    return visible.filter(
      s =>
        userStages.includes(s.assignedStage) ||
        Boolean(s.assignedStages?.some(st => userStages.includes(st))) ||
        Boolean(s.assignments?.some(a => userStages.includes(a.stageName)))
    );
  }, [targetType, servants, role, userStages]);

  const baseSupervisors = useMemo<Supervisor[]>(() => {
    if (targetType !== 'supervisor') return [];
    const visible = supervisors.filter(
      s => s.is_directory_visible !== false && !s.title?.includes('أمين الخدمة العام')
    );
    return visible.filter(s => {
      const isAssistant = Boolean(s.isAssistant || s.roleType === 'assistant_supervisor');
      if (supRoleFilter === 'supervisor' && isAssistant) return false;
      if (supRoleFilter === 'assistant' && !isAssistant) return false;
      return true;
    });
  }, [targetType, supervisors, supRoleFilter]);

  const matchesStageChild = (c: Child, stageName: string) =>
    stageName === 'all' || c.stage === stageName || Boolean(c.secondaryStages?.includes(stageName));

  const matchesStageServant = (s: Servant, stageName: string) =>
    stageName === 'all' ||
    s.assignedStage === stageName ||
    Boolean(s.assignedStages?.includes(stageName)) ||
    Boolean(s.assignments?.some(a => a.stageName === stageName));

  const matchesStageSupervisor = (s: Supervisor, stageName: string) =>
    stageName === 'all' || s.supervisedStage === stageName || s.assignedStage === stageName;

  // Filtered records for export/preview
  const filteredChildren = useMemo(
    () => baseChildren.filter(c => matchesStageChild(c, selectedStage)),
    [baseChildren, selectedStage]
  );

  const filteredServants = useMemo(
    () => baseServants.filter(s => matchesStageServant(s, selectedStage)),
    [baseServants, selectedStage]
  );

  const filteredSupervisors = useMemo(
    () => baseSupervisors.filter(s => matchesStageSupervisor(s, selectedStage)),
    [baseSupervisors, selectedStage]
  );

  const filteredCount =
    targetType === 'child'
      ? filteredChildren.length
      : targetType === 'servant'
      ? filteredServants.length
      : filteredSupervisors.length;

  // Stage chip counts
  const stageCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    if (targetType === 'child') {
      counts.all = baseChildren.length;
      for (const st of availableStages) {
        counts[st.name] = baseChildren.filter(c => matchesStageChild(c, st.name)).length;
      }
    } else if (targetType === 'servant') {
      counts.all = baseServants.length;
      for (const st of availableStages) {
        counts[st.name] = baseServants.filter(s => matchesStageServant(s, st.name)).length;
      }
    } else {
      counts.all = baseSupervisors.length;
      for (const st of availableStages) {
        counts[st.name] = baseSupervisors.filter(s => matchesStageSupervisor(s, st.name)).length;
      }
    }
    return counts;
  }, [targetType, availableStages, baseChildren, baseServants, baseSupervisors]);

  // Extra summary metrics
  const withPhoneCount = useMemo(() => {
    if (targetType === 'child') {
      return filteredChildren.filter(c => Boolean(c.phone || c.parentPhone || c.parent2Phone)).length;
    }
    if (targetType === 'servant') {
      return filteredServants.filter(s => Boolean(s.phone)).length;
    }
    return filteredSupervisors.filter(s => Boolean(s.phone)).length;
  }, [targetType, filteredChildren, filteredServants, filteredSupervisors]);

  const distinctStagesCount = useMemo(() => {
    const set = new Set<string>();
    if (targetType === 'child') {
      filteredChildren.forEach(c => {
        if (c.stage) set.add(c.stage);
      });
    } else if (targetType === 'servant') {
      filteredServants.forEach(s => {
        if (s.assignedStage && s.assignedStage !== 'في انتظار التعيين') set.add(s.assignedStage);
      });
    } else {
      filteredSupervisors.forEach(s => {
        const st = s.supervisedStage || s.assignedStage;
        if (st && st !== 'عامة') set.add(st);
      });
    }
    return set.size;
  }, [targetType, filteredChildren, filteredServants, filteredSupervisors]);

  if (!isOpen) return null;

  const targetTitle =
    targetType === 'child'
      ? 'كشف بيانات المخدومين (الأولاد)'
      : targetType === 'servant'
      ? 'كشف بيانات خدام الكنيسة'
      : 'كشف بيانات أمناء الفصول ومساعديهم';

  const peopleUnitLabel =
    targetType === 'child' ? 'عدد المخدومين' : targetType === 'servant' ? 'عدد الخدام' : 'عدد الأمناء';

  const stageDisplayLabel =
    selectedStage === 'all' ? 'جميع المراحل والفصول' : selectedStage;

  const HeaderIcon =
    targetType === 'child' ? Users : targetType === 'servant' ? ShieldCheck : Crown;

  const handlePrimaryAction = () => {
    const safeLabel = selectedStage === 'all' ? 'جميع المراحل' : selectedStage;
    if (exportFormat === 'xlsx') {
      if (targetType === 'child') {
        exportChildrenToXLSX(filteredChildren, safeLabel);
      } else if (targetType === 'servant') {
        exportServantsToXLSX(filteredServants, safeLabel);
      } else {
        exportSupervisorsToXLSX(filteredSupervisors, safeLabel);
      }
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

  const renderReportSheet = (isPortal = false) => (
    <div
      dir="rtl"
      className={
        isPortal
          ? 'attendance-export-print-portal bg-white text-stone-900 p-4 font-["Cairo",sans-serif]'
          : 'bg-white text-stone-900 p-4 sm:p-6 rounded-2xl border border-[#D4AF37]/40 shadow-sm space-y-5'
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
              مطرانية المعادي للأقباط الأرثوذكس • {targetTitle}
            </p>
          </div>
        </div>
        <div className="text-xs font-bold text-stone-700 bg-[#FAF7F2] border border-[#D4AF37]/50 rounded-xl px-3 py-2 space-y-0.5">
          <div>
            النطاق / المرحلة: <span className="text-[#7A1523] font-black">{stageDisplayLabel}</span>
          </div>
          <div>
            الإجمالي: <span className="font-black">{filteredCount}</span> • تاريخ الطباعة:{' '}
            <span className="font-mono">{getTodayLocalIsoDate()}</span>
          </div>
        </div>
      </div>

      {/* Directory Table */}
      <div className="overflow-x-auto rounded-xl border border-[#D4AF37]/50">
        {targetType === 'child' && (
          <table className="w-full text-xs border-collapse min-w-[640px]">
            <thead>
              <tr className="bg-[#7A1523] text-[#FAF7F2]">
                <th className="p-2 border border-[#966411]/40 font-black whitespace-nowrap w-9">م</th>
                <th className="p-2 border border-[#966411]/40 font-black text-right whitespace-nowrap">اسم المخدوم</th>
                <th className="p-2 border border-[#966411]/40 font-black whitespace-nowrap">المرحلة / الفصل</th>
                <th className="p-2 border border-[#966411]/40 font-black whitespace-nowrap">السن</th>
                <th className="p-2 border border-[#966411]/40 font-black whitespace-nowrap">ولي الأمر</th>
                <th className="p-2 border border-[#966411]/40 font-black whitespace-nowrap">التليفون</th>
                <th className="p-2 border border-[#966411]/40 font-black whitespace-nowrap">السكن / المنطقة</th>
              </tr>
            </thead>
            <tbody>
              {filteredChildren.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-6 text-center text-stone-500 font-bold">
                    لا توجد بيانات مطابقة للنطاق المختار
                  </td>
                </tr>
              ) : (
                filteredChildren.map((c, idx) => (
                  <tr key={c.id} className="even:bg-[#FAF7F2]/60">
                    <td className="p-1.5 border border-stone-200 text-center font-mono font-bold">{idx + 1}</td>
                    <td className="p-1.5 border border-stone-200 text-right font-bold whitespace-nowrap">{c.name}</td>
                    <td className="p-1.5 border border-stone-200 text-center whitespace-nowrap">
                      {c.stage || '—'}
                      {c.secondaryStages && c.secondaryStages.length > 0 && (
                        <span className="block text-[10px] text-stone-500">
                          {c.secondaryStages.join('، ')}
                        </span>
                      )}
                    </td>
                    <td className="p-1.5 border border-stone-200 text-center font-mono">
                      {calculateExactAge(c.birthDate, c.age)}
                    </td>
                    <td className="p-1.5 border border-stone-200 text-center whitespace-nowrap">
                      {c.parentName || '—'}
                    </td>
                    <td className="p-1.5 border border-stone-200 text-center font-mono whitespace-nowrap" dir="ltr">
                      {c.parentPhone || c.phone || '—'}
                    </td>
                    <td className="p-1.5 border border-stone-200 text-center whitespace-nowrap">
                      {c.area || '—'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}

        {targetType === 'servant' && (
          <table className="w-full text-xs border-collapse min-w-[600px]">
            <thead>
              <tr className="bg-[#7A1523] text-[#FAF7F2]">
                <th className="p-2 border border-[#966411]/40 font-black whitespace-nowrap w-9">م</th>
                <th className="p-2 border border-[#966411]/40 font-black text-right whitespace-nowrap">اسم الخادم</th>
                <th className="p-2 border border-[#966411]/40 font-black whitespace-nowrap">الصفة / الدور</th>
                <th className="p-2 border border-[#966411]/40 font-black whitespace-nowrap">المرحلة / الفصل</th>
                <th className="p-2 border border-[#966411]/40 font-black whitespace-nowrap">التليفون</th>
                <th className="p-2 border border-[#966411]/40 font-black whitespace-nowrap">تاريخ الميلاد</th>
                <th className="p-2 border border-[#966411]/40 font-black whitespace-nowrap">السكن</th>
              </tr>
            </thead>
            <tbody>
              {filteredServants.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-6 text-center text-stone-500 font-bold">
                    لا توجد بيانات مطابقة للنطاق المختار
                  </td>
                </tr>
              ) : (
                filteredServants.map((s, idx) => (
                  <tr key={s.id} className="even:bg-[#FAF7F2]/60">
                    <td className="p-1.5 border border-stone-200 text-center font-mono font-bold">{idx + 1}</td>
                    <td className="p-1.5 border border-stone-200 text-right font-bold whitespace-nowrap">{s.name}</td>
                    <td className="p-1.5 border border-stone-200 text-center whitespace-nowrap">
                      {s.roleTitle || 'خادم'}
                    </td>
                    <td className="p-1.5 border border-stone-200 text-center whitespace-nowrap">
                      {s.assignedStage || 'في انتظار التعيين'}
                      {s.assignedStages && s.assignedStages.length > 0 && (
                        <span className="block text-[10px] text-stone-500">
                          {s.assignedStages.join('، ')}
                        </span>
                      )}
                    </td>
                    <td className="p-1.5 border border-stone-200 text-center font-mono whitespace-nowrap" dir="ltr">
                      {s.phone || '—'}
                    </td>
                    <td className="p-1.5 border border-stone-200 text-center font-mono whitespace-nowrap">
                      {s.birthDate || '—'}
                    </td>
                    <td className="p-1.5 border border-stone-200 text-center whitespace-nowrap">
                      {s.area || '—'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}

        {targetType === 'supervisor' && (
          <table className="w-full text-xs border-collapse min-w-[560px]">
            <thead>
              <tr className="bg-[#7A1523] text-[#FAF7F2]">
                <th className="p-2 border border-[#966411]/40 font-black whitespace-nowrap w-9">م</th>
                <th className="p-2 border border-[#966411]/40 font-black text-right whitespace-nowrap">الاسم</th>
                <th className="p-2 border border-[#966411]/40 font-black whitespace-nowrap">الدور / الصفة</th>
                <th className="p-2 border border-[#966411]/40 font-black whitespace-nowrap">المرحلة المسئول عنها</th>
                <th className="p-2 border border-[#966411]/40 font-black whitespace-nowrap">التليفون</th>
                <th className="p-2 border border-[#966411]/40 font-black whitespace-nowrap">تاريخ الميلاد</th>
                <th className="p-2 border border-[#966411]/40 font-black whitespace-nowrap">السكن</th>
              </tr>
            </thead>
            <tbody>
              {filteredSupervisors.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-6 text-center text-stone-500 font-bold">
                    لا توجد بيانات مطابقة للنطاق المختار
                  </td>
                </tr>
              ) : (
                filteredSupervisors.map((s, idx) => {
                  const isAssistant = Boolean(s.isAssistant || s.roleType === 'assistant_supervisor');
                  return (
                    <tr key={s.id} className="even:bg-[#FAF7F2]/60">
                      <td className="p-1.5 border border-stone-200 text-center font-mono font-bold">{idx + 1}</td>
                      <td className="p-1.5 border border-stone-200 text-right font-bold whitespace-nowrap">{s.name}</td>
                      <td className="p-1.5 border border-stone-200 text-center whitespace-nowrap">
                        {isAssistant ? 'مساعد أمين مرحلة' : 'أمين مرحلة'}
                      </td>
                      <td className="p-1.5 border border-stone-200 text-center whitespace-nowrap">
                        {s.supervisedStage || s.assignedStage || 'عامة'}
                      </td>
                      <td className="p-1.5 border border-stone-200 text-center font-mono whitespace-nowrap" dir="ltr">
                        {s.phone || '—'}
                      </td>
                      <td className="p-1.5 border border-stone-200 text-center font-mono whitespace-nowrap">
                        {s.birthDate || '—'}
                      </td>
                      <td className="p-1.5 border border-stone-200 text-center whitespace-nowrap">
                        {s.area || '—'}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        )}
      </div>

      {/* Footer / Signatures */}
      <div className="pt-5 mt-4 border-t-2 border-[#D4AF37]/60 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs font-bold text-stone-700">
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
                  <HeaderIcon className="w-5 h-5" />
                )}
              </div>
              <div className="min-w-0">
                <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-stone-100 leading-tight">
                  {showPdfPreview
                    ? `معاينة طباعة — ${targetTitle}`
                    : 'تصدير وطباعة البيانات'}
                </h2>
                <p className="text-xs text-slate-600 dark:text-stone-400 mt-0.5 leading-snug">
                  {showPdfPreview
                    ? 'نسخة منظمة بالهوية الخمرية والذهبية وجاهزة للطباعة أو الحفظ كـ PDF'
                    : targetTitle}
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

          {/* Body */}
          {showPdfPreview ? (
            <div className="flex-1 overflow-y-auto p-3 sm:p-5 bg-[#FAF7F2] dark:bg-[#14060d]">
              {renderReportSheet(false)}
            </div>
          ) : (
            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5 bg-white dark:bg-[#1a0a12]">
              {/* Optional role switcher for supervisors directory */}
              {targetType === 'supervisor' && (
                <div className="space-y-2">
                  <label className="block text-sm font-black text-slate-900 dark:text-stone-100">
                    الفئة المطلوبة:
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { id: 'all' as const, label: 'الكل' },
                      { id: 'supervisor' as const, label: 'أمناء الفصول' },
                      { id: 'assistant' as const, label: 'المساعدين' }
                    ].map(opt => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setSupRoleFilter(opt.id)}
                        className={`py-2.5 px-2 rounded-xl text-xs font-black transition-all cursor-pointer border whitespace-nowrap ${
                          supRoleFilter === opt.id
                            ? 'bg-[#7A1523] text-white border-[#7A1523] shadow-xs'
                            : 'bg-white dark:bg-[#230c17] text-slate-700 dark:text-stone-200 border-amber-200/90 dark:border-[#4d1d2c] hover:bg-[#FAF7F2]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Section 1: Stage / Activity Scope Filter */}
              <div className="space-y-2.5">
                <label className="block text-sm font-black text-slate-900 dark:text-stone-100">
                  اختر النطاق / المرحلة:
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
                    const isActivity = getStageTypeByName(st.name, stagesList) === 'activity';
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
                        {isActivity ? `★ ${st.name}` : st.name} ({count})
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Section 2: File Format Selector (Excel vs PDF) */}
              <div className="space-y-2.5">
                <label className="block text-sm font-black text-slate-900 dark:text-stone-100">
                  اختر صيغة التحميل:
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
                    <div
                      className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                        exportFormat === 'xlsx'
                          ? 'bg-emerald-600 text-white'
                          : 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                      }`}
                    >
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
                        كشف كامل باتجاه RTL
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
                    <div
                      className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                        exportFormat === 'pdf'
                          ? 'bg-[#7A1523] text-white'
                          : 'bg-amber-100 dark:bg-[#381422] text-[#7A1523] dark:text-[#D4AF37]'
                      }`}
                    >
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
                        معاينة منظمة للطباعة
                      </span>
                    </div>
                  </button>
                </div>
              </div>

              {/* Section 3: Live Summary Card */}
              <div className="rounded-2xl bg-[#FAF7F2] dark:bg-[#230d18] border border-[#D4AF37]/45 dark:border-[#4d1d2c] p-4 space-y-3">
                <h3 className="text-xs sm:text-sm font-black text-[#7A1523] dark:text-[#D4AF37]">
                  {exportFormat === 'xlsx'
                    ? 'ملخص ملف Excel الذي سيتم تحميله:'
                    : 'ملخص كشف PDF الجاهز للطباعة:'}
                </h3>

                <div className="grid grid-cols-3 gap-2">
                  <div className="bg-white dark:bg-[#1a0a12] rounded-xl p-2.5 text-center border border-amber-200/70 dark:border-[#3e1423] shadow-2xs">
                    <div className="text-[11px] font-bold text-slate-500 dark:text-stone-400 leading-tight">
                      {peopleUnitLabel}
                    </div>
                    <div className="text-xl font-black text-slate-950 dark:text-stone-100 tabular-nums mt-1">
                      {filteredCount}
                    </div>
                  </div>

                  <div className="bg-white dark:bg-[#1a0a12] rounded-xl p-2.5 text-center border border-amber-200/70 dark:border-[#3e1423] shadow-2xs">
                    <div className="text-[11px] font-bold text-slate-500 dark:text-stone-400 leading-tight">
                      الفصول / المراحل
                    </div>
                    <div className="text-xl font-black text-[#7A1523] dark:text-[#e5bd5c] tabular-nums mt-1">
                      {distinctStagesCount}
                    </div>
                  </div>

                  <div className="bg-white dark:bg-[#1a0a12] rounded-xl p-2.5 text-center border border-amber-200/70 dark:border-[#3e1423] shadow-2xs">
                    <div className="text-[11px] font-bold text-slate-500 dark:text-stone-400 leading-tight">
                      بأرقام هواتف
                    </div>
                    <div className="text-xl font-black text-emerald-700 dark:text-emerald-400 tabular-nums mt-1">
                      {withPhoneCount}
                    </div>
                  </div>
                </div>

                <p className="text-[11px] sm:text-xs font-medium text-slate-600 dark:text-stone-300 leading-relaxed">
                  {exportFormat === 'xlsx'
                    ? 'يُصدَّر ملف Excel منظم بالكامل من اليمين لليسار (RTL) متضمناً الأسماء، الفصول، أرقام التواصل، تواريخ الميلاد، وبيانات السكن والملاحظات.'
                    : 'تُفتح معاينة رسمية منسقة بهوية الكنيسة الخمرية والذهبية متضمنة شعار الكنيسة واسم المرحلة والجدول الكامل مع تذييل للتوقيعات، جاهزة للطباعة أو الحفظ كـ PDF.'}
                </p>
              </div>
            </div>
          )}

          {/* Section 4: Sticky Bottom Footer */}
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
                  disabled={filteredCount === 0}
                  className="flex-1 py-3 px-4 rounded-2xl bg-[#7A1523] hover:bg-[#5f101b] disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs sm:text-sm font-black shadow-md transition-all inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  {exportFormat === 'xlsx' ? (
                    <>
                      <Download className="w-4 h-4 shrink-0" />
                      <span>تحميل ملف Excel</span>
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

      {/* Isolated Print Portal */}
      {showPdfPreview && createPortal(renderReportSheet(true), document.body)}
    </>
  );
};
