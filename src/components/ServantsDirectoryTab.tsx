import React, { useState, useRef } from 'react';
import { useApp } from '../context/AppContext';
import { Servant, ClassAssignment, ClassAssignmentRole } from '../types';
import { MONTHS } from '../data/mockData';
import { 
  Search, ShieldCheck, Plus, Phone, MessageCircle, 
  Edit3, Trash2, Download, Printer, User, BarChart2, Filter, X,
  UserX, CheckCircle2, KeyRound, Crown, Users, Check,
  Clock, AlertCircle, RefreshCw, Copy, Upload, FileSpreadsheet, Sparkles
} from 'lucide-react';
import { PersonAttendanceModal } from './PersonAttendanceModal';
import { PersonDetailsModal } from './PersonDetailsModal';
import { PrintReportModal } from './PrintReportModal';
import { getStageBadgeClass } from '../utils/themeColors';
import { getWhatsAppHref } from '../utils/phoneHelper';
import { generateRandomTempPassword } from '../utils/cryptoUtils';
import { calculateExactAge } from '../utils/ageUtils';
import {
  exportServantsToXLSX,
  parseServantsExcelFile,
  downloadServantsExcelTemplate,
  findMissingStages,
  normalizeStageKey,
  ParsedServantExcelRow,
  UNASSIGNED_STAGE_VALUE
} from '../utils/excelService';
import {
  computePersonAttendanceStats,
  getAttendanceBadgeClass,
  getStageType,
  getStageTypeByName,
  getStageTypeBadgeClass,
  getStageTypeLabel,
  getAssignmentRoleLabel
} from '../utils/stageUtils';

export const ServantsDirectoryTab: React.FC<{
  onAddServant: () => void;
  onEditServant: (servant: Servant) => void;
}> = ({ onAddServant, onEditServant }) => {
  const { 
    servants, users, attendance, addServant, updateServant, deleteServant, selectedStageScope, activeStageName,
    role, currentUser, stagesList, addStage, resetUserTempPassword,
    moveServantsToGeneralDock
  } = useApp();

  const isStageLeader = role === 'amin_fasl' || role === 'mosaed_amin';
  const contextStage =
    activeStageName !== 'all'
      ? activeStageName
      : (currentUser?.assignedStage || selectedStageScope);

  const [showPendingOnly, setShowPendingOnly] = useState(false);
  const [showPrintModal, setShowPrintModal] = useState(false);
  const [viewingAttendanceServant, setViewingAttendanceServant] = useState<Servant | null>(null);
  const [selectedDetailsServant, setSelectedDetailsServant] = useState<Servant | null>(null);
  const [unassignSuccessMsg, setUnassignSuccessMsg] = useState<string | null>(null);
  const [resetNotice, setResetNotice] = useState<{
    servantName: string;
    username: string;
    phone?: string;
    tempPass: string;
  } | null>(null);
  const [copiedResetNotice, setCopiedResetNotice] = useState(false);

  // Reallocation Modal State for Individual Servant (Structured Multi-Assignment)
  const [reassignModalServant, setReassignModalServant] = useState<Servant | null>(null);
  const [reassignAssignments, setReassignAssignments] = useState<ClassAssignment[]>([]);
  const [reassignError, setReassignError] = useState<string | null>(null);
  const [isReassigning, setIsReassigning] = useState(false);

  // Bulk Reallocation Modal State
  const [showBulkResetModal, setShowBulkResetModal] = useState(false);

  // Excel Import State
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [importPreviewList, setImportPreviewList] = useState<ParsedServantExcelRow[]>([]);
  const [importFileName, setImportFileName] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const [missingStages, setMissingStages] = useState<string[]>([]);
  const [isImporting, setIsImporting] = useState(false);
  const [importProgress, setImportProgress] = useState<{ done: number; total: number } | null>(null);

  const canCreateStages = role === 'amin_khedma_am' || Boolean(currentUser?.isAdminAssistant);

  // Tab filter: all vs assigned vs dock
  const [dockFilterTab, setDockFilterTab] = useState<'all' | 'assigned' | 'dock'>('all');
  const [servantToDelete, setServantToDelete] = useState<Servant | null>(null);
  const [servantToResetPass, setServantToResetPass] = useState<Servant | null>(null);
  const [resetPassInput, setResetPassInput] = useState('');
  const [resetPassError, setResetPassError] = useState<string | null>(null);
  const [isResettingPass, setIsResettingPass] = useState(false);

  const handleResetPassword = (servant: Servant) => {
    setServantToResetPass(servant);
    setResetPassInput(generateRandomTempPassword());
    setResetPassError(null);
  };

  const [searchQuery, setSearchQuery] = useState('');
  const [stageFilter, setStageFilter] = useState(
    role === 'amin_khedma_am' ? selectedStageScope : contextStage
  );
  const [birthMonthFilter, setBirthMonthFilter] = useState('all');
  const [filterCriterion, setFilterCriterion] = useState<'all' | 'stage' | 'month'>('all');

  React.useEffect(() => {
    if (role === 'amin_khedma_am') {
      setStageFilter(selectedStageScope);
    } else {
      setStageFilter(contextStage);
    }
  }, [selectedStageScope, role, contextStage]);

  // Execute Individual Servant Structured Multi-Assignment Reallocation
  const handleConfirmReassign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reassignModalServant) return;

    setReassignError(null);
    const cleanAssignments = reassignAssignments.filter(a => a.stageName && a.stageName !== 'عامة' && a.stageName !== 'في انتظار التعيين');
    const seen = new Set<string>();
    for (const a of cleanAssignments) {
      if (seen.has(a.stageName)) {
        setReassignError(`لا يمكن تكرار (${a.stageName}) أكثر من مرة لنفس الخادم.`);
        return;
      }
      seen.add(a.stageName);
    }

    setIsReassigning(true);
    try {
      const primaryStage = cleanAssignments[0]?.stageName || 'في انتظار التعيين';
      await updateServant(reassignModalServant.id, {
        assignedStage: primaryStage,
        assignedStages: cleanAssignments.slice(1).map(a => a.stageName),
        assignments: cleanAssignments
      });

      setUnassignSuccessMsg(
        cleanAssignments.length === 0
          ? `تم تحويل "${reassignModalServant.name}" إلى (تحت التوزيع) بنجاح!`
          : `تم تحديث تسكين الخادم "${reassignModalServant.name}" (${cleanAssignments.length} ${cleanAssignments.length === 1 ? 'مجموعة' : 'مجموعات'}) بنجاح!`
      );
      setTimeout(() => setUnassignSuccessMsg(null), 6000);
      setReassignModalServant(null);
    } catch (err: any) {
      setReassignError(err?.message || 'تعذر حفظ التسكين. يرجى مراجعة عدم تكرار أمين الفصل في نفس المرحلة.');
    } finally {
      setIsReassigning(false);
    }
  };

  // Execute Bulk Reset to General Servants
  const handleExecuteBulkReset = async (targetScope: 'current' | 'all') => {
    const stageToMove = targetScope === 'current' ? stageFilter : 'all';
    const movedCount = await moveServantsToGeneralDock(stageToMove);
    setShowBulkResetModal(false);
    setUnassignSuccessMsg(`تم تحويل ${movedCount} خادم إلى صفة (خادم عام) بنجاح.`);
    setTimeout(() => setUnassignSuccessMsg(null), 7000);
  };

  const visibleServants = servants.filter(
    s => s.is_directory_visible !== false && !s.roleTitle?.includes('أمين الخدمة العام')
  );

  const isDockServant = (s: Servant): boolean => {
    const isUnassigned = (st?: string) => !st || st === 'عامة' || st === 'في انتظار التعيين' || st === 'تحت التوزيع';
    const hasClassAssignment =
      Boolean(s.assignments && s.assignments.some(a => !isUnassigned(a.stageName))) ||
      !isUnassigned(s.assignedStage);
    if (hasClassAssignment) return false;
    return s.roleType === 'general_dock' || isUnassigned(s.assignedStage);
  };

  const filteredServants = visibleServants.filter(servant => {
    // 1. أمين المرحلة ومساعد الأمين يرى كافة خدام فصله النشط دون إخفاء
    if (isStageLeader) {
      const myStage = contextStage;
      const servesWithMe =
        servant.assignedStage === myStage ||
        Boolean(servant.assignedStages && servant.assignedStages.includes(myStage)) ||
        Boolean(servant.assignments && servant.assignments.some(a => a.stageName === myStage));
      if (!servesWithMe) return false;
    }

    const query = searchQuery.toLowerCase().trim();
    const matchesSearch = !query ||
      servant.name.toLowerCase().includes(query) ||
      servant.phone.includes(query) ||
      (servant.roleTitle && servant.roleTitle.toLowerCase().includes(query));

    // Show pending unassigned filter (for general admin)
    if (!isStageLeader && showPendingOnly) {
      return matchesSearch && isDockServant(servant);
    }

    const matchesStage = isStageLeader ? true : (
      stageFilter === 'all' || 
      servant.assignedStage === stageFilter ||
      Boolean(servant.assignedStages && servant.assignedStages.includes(stageFilter)) ||
      Boolean(servant.assignments && servant.assignments.some(a => a.stageName === stageFilter))
    );
    const matchesMonth = birthMonthFilter === 'all' || servant.birthMonth === Number(birthMonthFilter);

    // Dock tab filtering (only applied when not a stage leader)
    if (!isStageLeader) {
      const isDock = isDockServant(servant);
      if (dockFilterTab === 'dock' && !isDock) return false;
      if (dockFilterTab === 'assigned' && isDock) return false;
    }

    return matchesSearch && matchesStage && matchesMonth;
  });

  const pendingServantsCount = visibleServants.filter(s => isDockServant(s)).length;
  const dockCount = visibleServants.filter(s => isDockServant(s)).length;
  const assignedCount = visibleServants.length - dockCount;

  const exportToExcel = () => {
    exportServantsToXLSX(filteredServants, stageFilter === 'all' ? 'جميع المراحل' : stageFilter);
  };

  const openImportModal = () => {
    setImportError(null);
    setImportFileName('');
    setImportPreviewList([]);
    setMissingStages([]);
    setImportProgress(null);
    setIsImportModalOpen(true);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setImportFileName(file.name);
    setImportError(null);

    try {
      const existingNames = stagesList.map(s => s.name);
      const parsedRows = await parseServantsExcelFile(file, existingNames);
      if (parsedRows.length === 0) {
        setImportError('لم يتم العثور على أي أسماء خدام صالحة في ملف الإكسيل.');
        return;
      }
      const detectedMissing = findMissingStages(
        parsedRows.map(r => r.assignedStage),
        stagesList
      );
      setImportPreviewList(parsedRows);
      setMissingStages(detectedMissing);
      setIsImportModalOpen(true);
    } catch (err: any) {
      setImportError('حدث خطأ أثناء قراءة ملف الإكسيل: ' + (err.message || 'تنسيق غير مدعوم'));
    } finally {
      e.target.value = '';
    }
  };

  const confirmImport = async (strategy: 'normal' | 'create_stages' | 'unassigned' = 'normal') => {
    setIsImporting(true);
    setImportError(null);
    setImportProgress({ done: 0, total: importPreviewList.length });

    let succeeded = 0;
    const failedNames: string[] = [];

    try {
      let rowsToSave = [...importPreviewList];

      if (strategy === 'create_stages' && missingStages.length > 0) {
        for (const stageName of missingStages) {
          await addStage(stageName);
          await new Promise(resolve => setTimeout(resolve, 15));
        }
      } else if (strategy === 'unassigned' && missingStages.length > 0) {
        const missingKeys = new Set(missingStages.map(s => normalizeStageKey(s)));
        rowsToSave = rowsToSave.map(row =>
          missingKeys.has(normalizeStageKey(row.assignedStage))
            ? {
                ...row,
                assignedStage: UNASSIGNED_STAGE_VALUE,
                roleType: 'general_dock',
                roleTitle: 'في انتظار التعيين'
              }
            : row
        );
      }

      for (let i = 0; i < rowsToSave.length; i++) {
        const row = rowsToSave[i];
        try {
          await addServant({
            name: row.name,
            assignedStage: row.assignedStage,
            assignedStages: row.assignedStages || [],
            roleType: row.roleType,
            roleTitle: row.roleTitle,
            phone: row.phone,
            birthDate: row.birthDate,
            birthMonth: row.birthMonth,
            area: row.area || '',
            notes: row.notes || ''
          });
          succeeded++;
        } catch (err) {
          console.warn('Failed to import servant:', row.name, err);
          failedNames.push(row.name);
        }
        setImportProgress({ done: i + 1, total: rowsToSave.length });
        if (!row.phone) {
          await new Promise(resolve => setTimeout(resolve, 15));
        }
      }

      const extraNote =
        strategy === 'create_stages' && missingStages.length > 0
          ? ` (مع إنشاء ${missingStages.length} فصول جديدة)`
          : strategy === 'unassigned' && missingStages.length > 0
          ? ' (تم وضع الفصول الجديدة تحت التوزيع)'
          : '';
      const failedNote = failedNames.length > 0 ? ` — تعذر استيراد ${failedNames.length} حساب` : '';

      setUnassignSuccessMsg(`تم استيراد ${succeeded} من ${rowsToSave.length} خادم بنجاح${extraNote}${failedNote}!`);
      setIsImportModalOpen(false);
      setImportPreviewList([]);
      setMissingStages([]);
      setImportFileName('');
      setTimeout(() => setUnassignSuccessMsg(null), 7000);
    } catch (err: any) {
      setImportError('فشل استيراد البيانات: ' + (err?.message || 'حدث خطأ غير متوقع'));
    } finally {
      setIsImporting(false);
      setImportProgress(null);
    }
  };

  const hasActiveFilters = Boolean(searchQuery.trim()) || stageFilter !== 'all' || birthMonthFilter !== 'all' || dockFilterTab !== 'all';

  return (
    <div className="space-y-3 sm:space-y-4 font-['Cairo',sans-serif]">
      
      {/* Title & Actions Bar */}
      <div className="bg-white dark:bg-[#1a0a12] p-3 sm:p-4 rounded-2xl border border-amber-200/90 dark:border-[#3e1423] shadow-2xs space-y-2.5 lg:space-y-0 lg:flex lg:items-center lg:justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-churchgold-500/15 border border-churchgold-400/40 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-4 h-4 text-churchgold-600 dark:text-churchgold-400" />
          </div>
          <h2 className="text-sm sm:text-base font-black text-slate-950 dark:text-stone-50 truncate">
            دليل وسجلات خدام الكنيسة
          </h2>
          <span className="whitespace-nowrap px-2.5 py-0.5 rounded-lg bg-amber-50 dark:bg-[#2e101d] text-burgundy-950 dark:text-churchgold-300 text-xs font-black border border-amber-300/80 dark:border-[#4d1d2c] shrink-0">
            {filteredServants.length} خادم
          </span>
        </div>

        {/* Unified Action Buttons Order: Add | Import Excel | Export Excel | Print PDF | Reallocate */}
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          {role === 'amin_khedma_am' && (
            <button
              onClick={onAddServant}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-churchgold-600 to-amber-600 hover:from-churchgold-700 hover:to-amber-700 text-burgundy-950 font-black text-xs transition-all shadow-xs cursor-pointer border border-churchgold-400/40 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span>إضافة خادم جديد</span>
            </button>
          )}

          {role === 'amin_khedma_am' && (
            <>
              <button
                onClick={openImportModal}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-[#28131d] hover:bg-amber-100 dark:hover:bg-[#381a28] text-amber-900 dark:text-churchgold-300 text-xs font-bold border border-amber-300/80 dark:border-[#541e33] transition-colors cursor-pointer whitespace-nowrap"
                title="استيراد كشف خدام من ملف Excel أو تحميل النموذج"
              >
                <Upload className="w-3.5 h-3.5 text-amber-700 dark:text-churchgold-400 shrink-0" />
                <span>استيراد Excel</span>
              </button>
              <input
                type="file"
                ref={fileInputRef}
                accept=".xlsx, .xls, .csv, text/csv, application/vnd.openxmlformats-officedocument.spreadsheetml.sheet, application/vnd.ms-excel"
                onChange={handleFileUpload}
                className="hidden"
              />
            </>
          )}

          <button
            onClick={exportToExcel}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-stone-100 dark:bg-[#250d18] hover:bg-amber-100/60 dark:hover:bg-[#341121] text-slate-700 dark:text-stone-300 text-xs font-bold border border-amber-200/70 dark:border-[#4d1d2c] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 text-churchgold-600 dark:text-churchgold-400 shrink-0" />
            <span>تصدير Excel</span>
          </button>

          <button
            onClick={() => setShowPrintModal(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-stone-100 dark:bg-[#250d18] hover:bg-amber-100/60 dark:hover:bg-[#341121] text-slate-700 dark:text-stone-300 text-xs font-bold border border-amber-200/70 dark:border-[#4d1d2c] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5 text-churchgold-600 dark:text-churchgold-400 shrink-0" />
            <span>طباعة PDF</span>
          </button>

          {role === 'amin_khedma_am' && (
            <button
              onClick={() => setShowBulkResetModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-amber-500/20 to-churchgold-500/30 hover:from-amber-500/30 hover:to-churchgold-500/40 text-burgundy-950 dark:text-churchgold-200 text-xs font-black border border-churchgold-400/50 shadow-2xs transition-all cursor-pointer whitespace-nowrap"
              title="إعادة توزيع الخدام وتحويلهم إلى صفة خادم عام"
            >
              <Users className="w-3.5 h-3.5 text-churchgold-600 dark:text-churchgold-400 shrink-0" />
              <span>إعادة توزيع الخدام</span>
            </button>
          )}
        </div>
      </div>

      {/* Filter Tabs & Pending Badge for General Amin */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {role === 'amin_khedma_am' && pendingServantsCount > 0 && (
          <button
            onClick={() => {
              setShowPendingOnly(!showPendingOnly);
              setDockFilterTab('all');
            }}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer shrink-0 flex items-center gap-1.5 ${
              showPendingOnly
                ? 'bg-amber-600 text-white shadow-xs font-black'
                : 'bg-amber-100 dark:bg-[#341822] text-amber-900 dark:text-amber-300 border border-amber-400 dark:border-amber-700 animate-pulse'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            <span>بانتظار تعيين المرحلة ({pendingServantsCount})</span>
          </button>
        )}
        <button
          onClick={() => setDockFilterTab('all')}
          className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer shrink-0 ${
            dockFilterTab === 'all'
              ? 'bg-burgundy-800 text-white shadow-xs font-black'
              : 'bg-white dark:bg-[#1f0b16] text-slate-700 dark:text-stone-300 hover:bg-amber-50 border border-amber-200/60 dark:border-[#3d1523]'
          }`}
        >
          كافة الخدام ({visibleServants.length})
        </button>

        <button
          onClick={() => setDockFilterTab('assigned')}
          className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer shrink-0 flex items-center gap-1.5 ${
            dockFilterTab === 'assigned'
              ? 'bg-burgundy-800 text-white shadow-xs font-black'
              : 'bg-white dark:bg-[#1f0b16] text-slate-700 dark:text-stone-300 hover:bg-amber-50 border border-amber-200/60 dark:border-[#3d1523]'
          }`}
        >
          <Users className="w-3 h-3 text-churchgold-500" />
          <span>خدام المراحل المسكنون ({assignedCount})</span>
        </button>

        <button
          onClick={() => setDockFilterTab('dock')}
          className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer shrink-0 flex items-center gap-1.5 ${
            dockFilterTab === 'dock'
              ? 'bg-amber-600 text-burgundy-950 shadow-xs font-black'
              : 'bg-amber-50 dark:bg-[#28131d] text-amber-900 dark:text-churchgold-300 hover:bg-amber-100 border border-amber-300/80 dark:border-[#4d1d2c]'
          }`}
        >
          <span>خدام عامون (غير مسكنين) ({dockCount})</span>
        </button>
      </div>

      {resetNotice && (() => {
        const msg = `سلام ونعمة يا ${resetNotice.servantName}،\nتم تعيين كلمة سر مؤقتة جديدة لحسابك في منظومة خدمة كنيسة ماريوحنا بالمعراج:\n• اسم المستخدم: ${resetNotice.username}\n• كلمة السر المؤقتة: ${resetNotice.tempPass}\n(يُرجى تغيير كلمة السر عند أول تسجيل دخول)`;
        const waHref = getWhatsAppHref(resetNotice.phone, msg);
        return (
          <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-[#2c131f] border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-churchgold-300 text-xs font-bold flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 animate-in fade-in">
            <div className="flex items-start gap-2">
              <KeyRound className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <div>
                  تم تصفير كلمة سر الخادم (<strong>{resetNotice.servantName}</strong>) بنجاح!
                </div>
                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  <span>اسم المستخدم: <strong className="font-mono select-all" dir="ltr">{resetNotice.username}</strong></span>
                  <span>• كلمة السر المؤقتة: <span className="font-mono bg-amber-200/70 dark:bg-amber-950/80 px-2 py-0.5 rounded-md font-black select-all" dir="ltr">{resetNotice.tempPass}</span></span>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(msg);
                    setCopiedResetNotice(true);
                    setTimeout(() => setCopiedResetNotice(false), 2500);
                  } catch {
                    // ignore
                  }
                }}
                className="px-2.5 py-1.5 rounded-xl bg-burgundy-900 text-churchgold-100 hover:bg-burgundy-950 text-[11px] font-black flex items-center gap-1 cursor-pointer"
              >
                {copiedResetNotice ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedResetNotice ? 'تم النسخ' : 'نسخ'}</span>
              </button>
              {waHref && (
                <a
                  href={waHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black flex items-center gap-1"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>واتساب</span>
                </a>
              )}
              <button onClick={() => setResetNotice(null)} className="text-amber-700 dark:text-churchgold-400 hover:text-amber-900 cursor-pointer px-1">✕</button>
            </div>
          </div>
        );
      })()}

      {unassignSuccessMsg && (
        <div className="p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200 text-xs font-bold flex items-center gap-2 animate-in fade-in">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{unassignSuccessMsg}</span>
        </div>
      )}

      {/* Unified Compact Search & Filter Bar */}
      <div className="bg-white dark:bg-[#1a0a12] p-2.5 sm:p-3 rounded-2xl border border-amber-200/80 dark:border-[#3e1423] shadow-2xs space-y-2">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          
          {/* Search Box */}
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-churchgold-600 dark:text-churchgold-400 absolute right-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ابحث باسم الخادم، الوظيفة، المنطقة، أو التليفون..."
              className="w-full pl-7 pr-9 py-2 bg-stone-50 dark:bg-[#240b17] border border-amber-200/80 dark:border-[#4d1d2c] rounded-xl text-xs font-semibold text-slate-800 dark:text-stone-100 placeholder:text-slate-400 dark:placeholder:text-stone-500 focus:bg-white dark:focus:bg-[#2c0e1c] focus:outline-none focus:ring-2 focus:ring-burgundy-600/30"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 p-0.5 rounded-full text-slate-400 hover:text-slate-600"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Quick Filter Criterion Selection */}
          <div className="flex items-center gap-1.5">
            <div className="flex items-center gap-1 bg-stone-50 dark:bg-[#240b17] border border-amber-200/80 dark:border-[#4d1d2c] rounded-xl px-2 py-1.5 shrink-0">
              <Filter className="w-3.5 h-3.5 text-churchgold-600 dark:text-churchgold-400 shrink-0" />
              <select
                value={filterCriterion}
                onChange={(e) => setFilterCriterion(e.target.value as any)}
                className="bg-transparent text-xs font-bold text-slate-800 dark:text-stone-200 focus:outline-none cursor-pointer"
              >
                <option value="all">تصفية: عام</option>
                {role === 'amin_khedma_am' && <option value="stage">المرحلة الخدمية</option>}
                <option value="month">شهر الميلاد</option>
              </select>
            </div>

            {filterCriterion === 'stage' && role === 'amin_khedma_am' && (
              <select
                value={stageFilter}
                onChange={(e) => setStageFilter(e.target.value)}
                className="bg-amber-50 dark:bg-[#2e0f1d] border border-burgundy-300 dark:border-[#521c32] rounded-xl px-2 py-1.5 text-xs font-bold text-slate-800 dark:text-stone-200 focus:outline-none"
              >
                <option value="all">جميع المراحل</option>
                <option value="عامة">خادم عام لجميع المراحل</option>
                {stagesList.filter(s => s.name !== 'عامة').map(s => (
                  <option key={s.id || s.name} value={s.name}>{s.name}</option>
                ))}
              </select>
            )}

            {filterCriterion === 'month' && (
              <select
                value={birthMonthFilter}
                onChange={(e) => setBirthMonthFilter(e.target.value)}
                className="bg-amber-50 dark:bg-[#2e0f1d] border border-burgundy-300 dark:border-[#521c32] rounded-xl px-2 py-1.5 text-xs font-bold text-slate-800 dark:text-stone-200 focus:outline-none"
              >
                <option value="all">جميع الشهور</option>
                {MONTHS.map(m => (
                  <option key={m.value} value={m.value}>{m.label}</option>
                ))}
              </select>
            )}
          </div>
        </div>

        {hasActiveFilters && (
          <div className="flex items-center justify-between text-[11px] pt-1 border-t border-amber-100/60 dark:border-[#33111d]">
            <span className="text-slate-500 dark:text-stone-400 font-bold">
              مطابق: {filteredServants.length} من {visibleServants.length}
            </span>
            <button
              onClick={() => {
                setSearchQuery('');
                setStageFilter('all');
                setBirthMonthFilter('all');
                setFilterCriterion('all');
                setDockFilterTab('all');
              }}
              className="text-burgundy-700 dark:text-churchgold-300 hover:underline font-black cursor-pointer"
            >
              إلغاء التصفية ✕
            </button>
          </div>
        )}
      </div>

      {/* Servants Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        {filteredServants.length === 0 ? (
          <div className="col-span-full p-8 text-center bg-white dark:bg-[#1a0a12] rounded-2xl border border-amber-200/80 dark:border-[#3e1423]">
            <ShieldCheck className="w-10 h-10 text-stone-300 dark:text-stone-600 mx-auto mb-2" />
            <p className="font-bold text-slate-600 dark:text-stone-300 text-sm">لا يوجد خدام مطابقين للبحث أو التصفية.</p>
          </div>
        ) : (
          filteredServants.map(servant => {
            const targetCtxStage = isStageLeader ? contextStage : (stageFilter !== 'all' ? stageFilter : null);
            const scopedAssignment = targetCtxStage
              ? servant.assignments?.find(a => a.stageName === targetCtxStage)
              : undefined;

            const isDock = servant.assignedStage === 'عامة' || servant.roleType === 'general_dock';
            const isCaptain = scopedAssignment
              ? scopedAssignment.role === 'amin_fasl'
              : (servant.roleType === 'captain' || Boolean(servant.roleTitle && (servant.roleTitle.includes('أمين مرحلة') || servant.roleTitle.includes('أمين فصل'))));
            const isFirstMate = scopedAssignment
              ? scopedAssignment.role === 'mosaed_amin'
              : (servant.roleType === 'first_mate' || Boolean(servant.roleTitle && servant.roleTitle.includes('مساعد')));
            const displayRoleLabel = scopedAssignment
              ? getAssignmentRoleLabel(scopedAssignment.role)
              : isDock
              ? 'تحت التوزيع'
              : (servant.roleTitle || (isCaptain ? 'أمين فصل' : isFirstMate ? 'مساعد أمين فصل' : 'خادم'));
            const { rate: attendanceRate } = computePersonAttendanceStats(attendance, 'servant', servant.id);
            const allAssignments: ClassAssignment[] =
              Array.isArray(servant.assignments) && servant.assignments.length > 0
                ? servant.assignments
                : !isDock && servant.assignedStage
                ? [
                    { stageId: servant.assignedStage, stageName: servant.assignedStage, role: isCaptain ? 'amin_fasl' : isFirstMate ? 'mosaed_amin' : 'khadem' },
                    ...(servant.assignedStages || []).map(st => ({ stageId: st, stageName: st, role: 'khadem' as ClassAssignmentRole }))
                  ]
                : [];

            return (
              <div
                key={servant.id}
                className="bg-white dark:bg-[#1c0a13] hover:bg-amber-50/30 dark:hover:bg-[#250d1a] border border-amber-200/90 dark:border-[#3d1423] rounded-2xl p-3.5 sm:p-4 flex flex-col justify-between gap-3 transition-all shadow-2xs hover:shadow-xs"
              >
                {/* 1. Structured 3-Row Vertical Card Content (Zero name truncation, zero duplicate role badge) */}
                <div className="flex flex-col gap-2 w-full min-w-0">
                  {/* Row 1: Full Name (full width, never truncated) */}
                  <div className="flex items-center gap-2.5 w-full min-w-0">
                    <div className={`w-9 h-9 rounded-xl flex items-center justify-center font-black text-sm shrink-0 shadow-xs ${
                      isCaptain 
                        ? 'bg-gradient-to-tr from-churchgold-600 to-amber-500 text-burgundy-950 font-black' 
                        : isFirstMate
                        ? 'bg-blue-600 text-white'
                        : isDock
                        ? 'bg-amber-100 dark:bg-[#341121] text-amber-950 dark:text-churchgold-300'
                        : 'bg-burgundy-900 text-amber-100'
                    }`}>
                      {isCaptain ? '👑' : isFirstMate ? '🤝' : isDock ? '🌐' : servant.name.charAt(0)}
                    </div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-stone-100 leading-snug break-words flex-1 min-w-0">
                      {servant.name}
                    </h3>
                  </div>

                  {/* Row 2: Account Role & Assignment(s) — shown once, concise & clear */}
                  <div className="flex flex-wrap items-center gap-1.5 w-full">
                    {allAssignments.length === 0 ? (
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-lg border text-xs font-bold bg-amber-100 dark:bg-[#351424] text-amber-950 dark:text-churchgold-300 border-amber-300">
                        تحت التوزيع
                      </span>
                    ) : (
                      allAssignments.map((a, idx) => {
                        const stType = getStageTypeByName(a.stageName, stagesList);
                        return (
                          <span
                            key={`${a.stageName}-${idx}`}
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-lg border text-xs font-bold leading-snug ${getStageTypeBadgeClass(stType)}`}
                          >
                            {getAssignmentRoleLabel(a.role)} - {a.stageName}
                          </span>
                        );
                      })
                    )}
                  </div>

                  {/* Row 3: Concise Details (age, phone & attendance rate badge) */}
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-bold text-slate-600 dark:text-stone-300 w-full">
                    {servant.birthDate && calculateExactAge(servant.birthDate) > 0 && (
                      <span className="tabular-nums whitespace-nowrap">
                        {calculateExactAge(servant.birthDate)} سنة
                      </span>
                    )}
                    {servant.phone && (
                      <span className="font-mono font-bold text-slate-700 dark:text-stone-200 whitespace-nowrap" dir="ltr">
                        {servant.phone}
                      </span>
                    )}
                    <span className={`px-2 py-0.5 rounded-md text-[11px] font-black border tabular-nums whitespace-nowrap ${getAttendanceBadgeClass(attendanceRate)}`}>
                      حضور: {attendanceRate !== null ? `${attendanceRate}%` : '—'}
                    </span>
                  </div>
                </div>

                {/* 2. Direct Contact Box: Visible Phone & 1-Tap Buttons */}
                <div className="bg-amber-50/70 dark:bg-[#220c17] p-3 rounded-xl border border-amber-200 dark:border-[#381422] flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs text-slate-700 dark:text-stone-300 font-bold">
                      رقم تليفون الخادم:
                    </div>
                    {servant.phone ? (
                      <div className="font-mono font-black text-xs sm:text-sm text-slate-950 dark:text-stone-100 mt-0.5" dir="ltr">
                        {servant.phone}
                      </div>
                    ) : (
                      <div className="text-xs text-stone-500 italic mt-0.5">لا يوجد رقم مسجل</div>
                    )}
                  </div>

                  {servant.phone && (
                    <div className="flex items-center gap-2 shrink-0" onClick={(e) => e.stopPropagation()}>
                      <a
                        href={`tel:${servant.phone}`}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-2xs transition-colors"
                        title="اتصال بالخادم"
                      >
                        <Phone className="w-3.5 h-3.5" />
                        <span>اتصال</span>
                      </a>
                      <a
                        href={getWhatsAppHref(servant.phone) || '#'}
                        target="_blank"
                        rel="noreferrer"
                        className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-bold flex items-center gap-1.5 shadow-2xs transition-colors"
                        title="واتساب"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span>واتساب</span>
                      </a>
                    </div>
                  )}
                </div>

                {/* 3. Card Footer: Details & Administrative actions */}
                <div className="flex items-center justify-between pt-1.5 border-t border-amber-200/60 dark:border-[#2f101b]">
                  <button
                    onClick={() => setSelectedDetailsServant(servant)}
                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-burgundy-900 hover:bg-burgundy-950 text-churchgold-200 text-xs sm:text-sm font-black shadow-xs border border-churchgold-500/40 transition-colors cursor-pointer"
                  >
                    <User className="w-4 h-4 text-churchgold-300" />
                    <span>البيانات والتفاصيل ➔</span>
                  </button>

                  <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                    {/* Reallocation & Promotion Button for General Supervisor */}
                    {role === 'amin_khedma_am' && (
                      <button
                        onClick={() => {
                          setReassignError(null);
                          setReassignModalServant(servant);
                          const initial: ClassAssignment[] =
                            Array.isArray(servant.assignments) && servant.assignments.length > 0
                              ? servant.assignments
                                  .filter(a => a.stageName && a.stageName !== 'عامة' && a.stageName !== 'في انتظار التعيين')
                                  .map(a => ({ ...a }))
                              : [];
                          if (initial.length === 0 && servant.assignedStage && servant.assignedStage !== 'عامة' && servant.assignedStage !== 'في انتظار التعيين') {
                            const matched = stagesList.find(s => s.name === servant.assignedStage);
                            initial.push({
                              stageId: matched?.id || servant.assignedStage,
                              stageName: servant.assignedStage,
                              role: servant.roleType === 'captain' ? 'amin_fasl' : servant.roleType === 'first_mate' ? 'mosaed_amin' : 'khadem'
                            });
                            (servant.assignedStages || []).forEach(st => {
                              if (st && st !== 'عامة' && st !== 'في انتظار التعيين' && st !== servant.assignedStage) {
                                const m2 = stagesList.find(s => s.name === st);
                                initial.push({ stageId: m2?.id || st, stageName: st, role: 'khadem' });
                              }
                            });
                          }
                          setReassignAssignments(initial);
                        }}
                        className="px-2 py-1 rounded-lg bg-gradient-to-r from-amber-500 to-churchgold-600 hover:from-amber-600 hover:to-churchgold-700 text-burgundy-950 font-black text-[11px] shadow-2xs flex items-center gap-1 cursor-pointer"
                        title="تسكين الخادم أو تغيير مرحلة الخدمة"
                      >
                        <Crown className="w-3 h-3" />
                        <span>تسكين</span>
                      </button>
                    )}

                    <button
                      onClick={() => setViewingAttendanceServant(servant)}
                      className="p-1.5 rounded-lg bg-stone-100 dark:bg-[#250d18] text-burgundy-700 dark:text-churchgold-300 hover:bg-amber-100 border border-amber-200/60 dark:border-[#4d1d2c] transition-colors cursor-pointer"
                      title="سجل الحضور"
                    >
                      <BarChart2 className="w-3.5 h-3.5" />
                    </button>

                    {role === 'amin_khedma_am' && (
                      <button
                        onClick={() => handleResetPassword(servant)}
                        className="p-1.5 rounded-lg bg-amber-50 dark:bg-[#28131d] text-amber-700 dark:text-churchgold-300 hover:bg-amber-100 dark:hover:bg-[#3d192c] border border-amber-300/70 dark:border-[#541e33] transition-colors cursor-pointer"
                        title="تصفير كلمة السر وإصدار كلمة مؤقتة"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                      </button>
                    )}

                    {role === 'amin_khedma_am' && (
                      <button
                        onClick={() => onEditServant(servant)}
                        className="p-1.5 rounded-lg bg-stone-100 dark:bg-[#250d18] text-churchgold-700 dark:text-churchgold-300 hover:bg-amber-100 border border-amber-200/60 dark:border-[#4d1d2c] transition-colors cursor-pointer"
                        title="تعديل"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                    )}

                    {role === 'amin_khedma_am' && (
                      <button
                        onClick={() => setServantToDelete(servant)}
                        className="p-1.5 rounded-lg bg-rose-50 dark:bg-[#290d16] text-rose-600 hover:bg-rose-100 border border-rose-200/60 dark:border-rose-900/60 transition-colors cursor-pointer"
                        title="حذف"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

              </div>
            );
          })
        )}
      </div>

      {/* Individual Servant Structured Multi-Assignment Modal */}
      {reassignModalServant && (() => {
        const assignableStages = stagesList.filter(s => s.name !== 'عامة' && s.name !== 'في انتظار التعيين');
        const usedNames = new Set(reassignAssignments.map(a => a.stageName));
        const availableStages = assignableStages.filter(s => !usedNames.has(s.name));

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs overflow-y-auto">
            <div className="bg-white dark:bg-[#1a0a12] rounded-3xl max-w-xl w-full shadow-2xl border border-amber-300/80 dark:border-[#4d1d2c] overflow-hidden animate-in fade-in zoom-in-95 duration-200">
              <div className="bg-gradient-to-r from-burgundy-950 via-burgundy-900 to-burgundy-950 p-4 text-white flex items-center justify-between border-b border-churchgold-400/20">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-churchgold-600 to-amber-500 flex items-center justify-center font-bold text-burgundy-950">
                    <Crown className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-extrabold text-sm text-stone-100">تسكين الخادم في الفصول والأنشطة</h3>
                    <p className="text-[11px] text-churchgold-300">{reassignModalServant.name}</p>
                  </div>
                </div>
                <button
                  onClick={() => setReassignModalServant(null)}
                  className="p-1 text-stone-400 hover:text-white cursor-pointer"
                >
                  ✕
                </button>
              </div>

              <form onSubmit={handleConfirmReassign} className="p-5 space-y-4 text-xs font-medium">
                {reassignError && (
                  <div className="p-3 bg-rose-50 dark:bg-rose-950/50 border border-rose-300 dark:border-rose-800 text-rose-800 dark:text-rose-200 rounded-xl flex items-center gap-2 text-xs font-bold">
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                    <span>{reassignError}</span>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-black text-slate-900 dark:text-stone-100 block">
                      قائمة التسكينات والأدوار
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-stone-400">
                      اختر فصلاً أو نشاطاً وحدد الدور داخل كل منها، أو احذف الكل لجعله (تحت التوزيع)
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {reassignAssignments.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setReassignAssignments([])}
                        className="px-2.5 py-1.5 rounded-xl bg-amber-100 hover:bg-amber-200 dark:bg-[#341121] text-amber-900 dark:text-churchgold-300 text-[11px] font-bold cursor-pointer"
                      >
                        تحت التوزيع
                      </button>
                    )}
                    {availableStages.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          const next = availableStages[0];
                          setReassignAssignments(prev => [
                            ...prev,
                            { stageId: next.id, stageName: next.name, role: 'khadem' }
                          ]);
                        }}
                        className="px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-black flex items-center gap-1 cursor-pointer shadow-xs"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>+ إضافة فصل / نشاط آخر</span>
                      </button>
                    )}
                  </div>
                </div>

                {reassignAssignments.length === 0 ? (
                  <div className="p-4 rounded-2xl bg-amber-50/70 dark:bg-[#240b17] border border-dashed border-amber-300 dark:border-[#5a3a18] text-center space-y-1.5">
                    <span className="inline-block px-3 py-0.5 rounded-full text-xs font-black bg-amber-200/80 text-amber-950 dark:bg-amber-950/60 dark:text-amber-300">
                      تحت التوزيع
                    </span>
                    <p className="text-[11px] text-slate-600 dark:text-stone-400">
                      لن يكون الخادم مسكّناً في أي فصل أو نشاط عند الحفظ.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                    {reassignAssignments.map((row, idx) => {
                      const otherUsed = new Set(reassignAssignments.filter((_, i) => i !== idx).map(a => a.stageName));
                      const options = assignableStages.filter(s => s.name === row.stageName || !otherUsed.has(s.name));
                      const stType = getStageTypeByName(row.stageName, stagesList);
                      return (
                        <div
                          key={`${row.stageName}-${idx}`}
                          className="p-2.5 rounded-xl bg-stone-50 dark:bg-[#240b17] border border-amber-200/80 dark:border-[#4d1d2c] flex flex-col sm:flex-row sm:items-center gap-2"
                        >
                          <div className="flex-1 flex items-center gap-2">
                            <select
                              value={row.stageName}
                              onChange={(e) => {
                                const chosen = stagesList.find(s => s.name === e.target.value);
                                setReassignAssignments(prev =>
                                  prev.map((item, i) =>
                                    i === idx
                                      ? { ...item, stageId: chosen?.id || e.target.value, stageName: chosen?.name || e.target.value }
                                      : item
                                  )
                                );
                              }}
                              className="flex-1 bg-white dark:bg-[#1a0a12] border border-stone-300 dark:border-[#4d1d2c] rounded-lg px-2.5 py-2 text-xs font-bold text-slate-900 dark:text-stone-100 focus:outline-none cursor-pointer"
                            >
                              {options.map(s => (
                                <option key={s.id || s.name} value={s.name}>
                                  {s.name} ({getStageTypeLabel(getStageType(s))})
                                </option>
                              ))}
                            </select>
                            <span className={`px-2 py-0.5 rounded-md text-[10px] font-black border shrink-0 ${getStageTypeBadgeClass(stType)}`}>
                              {getStageTypeLabel(stType)}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <select
                              value={row.role}
                              onChange={(e) => {
                                const nextRole = e.target.value as ClassAssignmentRole;
                                setReassignAssignments(prev =>
                                  prev.map((item, i) => (i === idx ? { ...item, role: nextRole } : item))
                                );
                              }}
                              className="flex-1 sm:w-36 bg-white dark:bg-[#1a0a12] border border-stone-300 dark:border-[#4d1d2c] rounded-lg px-2.5 py-2 text-xs font-bold text-slate-900 dark:text-stone-100 focus:outline-none cursor-pointer"
                            >
                              <option value="khadem">خادم</option>
                              <option value="mosaed_amin">مساعد أمين فصل</option>
                              <option value="amin_fasl">أمين فصل</option>
                            </select>
                            <button
                              type="button"
                              onClick={() => setReassignAssignments(prev => prev.filter((_, i) => i !== idx))}
                              className="p-2 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 cursor-pointer shrink-0"
                              title="حذف التسكين"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="pt-3 flex items-center justify-end gap-2 border-t border-amber-100 dark:border-[#381421]">
                  <button
                    type="button"
                    onClick={() => setReassignModalServant(null)}
                    className="px-4 py-2 rounded-xl bg-stone-100 dark:bg-[#250d18] text-slate-700 dark:text-stone-300 font-bold cursor-pointer"
                  >
                    إلغاء
                  </button>
                  <button
                    type="submit"
                    disabled={isReassigning}
                    className="px-5 py-2 rounded-xl bg-gradient-to-r from-churchgold-600 to-amber-600 hover:from-churchgold-700 hover:to-amber-700 text-burgundy-950 font-black shadow-md flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Check className="w-4 h-4" />
                    <span>{isReassigning ? 'جاري الحفظ...' : 'حفظ التسكين'}</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      {/* Bulk Reset Modal */}
      {showBulkResetModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs overflow-y-auto">
          <div className="bg-white dark:bg-[#1a0a12] rounded-3xl max-w-md w-full shadow-2xl border border-amber-300/80 dark:border-[#4d1d2c] overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            <div className="bg-gradient-to-r from-burgundy-950 to-[#2c0e1e] p-4 text-white flex items-center justify-between border-b border-churchgold-400/20">
              <div className="flex items-center gap-2">
                <Users className="w-5 h-5 text-churchgold-400" />
                <h3 className="font-extrabold text-sm text-stone-100">إعادة توزيع وتعيين الخدام</h3>
              </div>
              <button onClick={() => setShowBulkResetModal(false)} className="text-stone-400 hover:text-white">✕</button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <p className="text-slate-600 dark:text-stone-300 leading-relaxed">
                هذا الإجراء يقوم بتحويل صفة الخدام إلى <strong>خادم عام (خدمة عامة)</strong> لإتاحة إعادة توزيعهم على المراحل والفصول بحرية.
              </p>

              <div className="space-y-2 pt-2">
                {stageFilter !== 'all' && (
                  <button
                    onClick={() => handleExecuteBulkReset('current')}
                    className="w-full py-2.5 px-3 rounded-xl bg-amber-50 hover:bg-amber-100 dark:bg-[#29111e] text-amber-900 dark:text-churchgold-300 border border-amber-300 dark:border-[#4d1d2c] font-bold text-right flex items-center justify-between transition-colors cursor-pointer"
                  >
                    <span>تحويل خدام مرحلة ({stageFilter}) إلى خدام عامين</span>
                    <Users className="w-4 h-4 text-churchgold-600 shrink-0" />
                  </button>
                )}

                <button
                  onClick={() => handleExecuteBulkReset('all')}
                  className="w-full py-2.5 px-3 rounded-xl bg-gradient-to-r from-burgundy-700 to-burgundy-800 hover:from-burgundy-800 hover:to-burgundy-900 text-white font-bold text-right flex items-center justify-between transition-colors cursor-pointer shadow-md"
                >
                  <span>تحويل جميع خدام الكنيسة إلى خدام عامين</span>
                  <UserX className="w-4 h-4 text-churchgold-300 shrink-0" />
                </button>
              </div>

              <div className="pt-2 text-left">
                <button
                  onClick={() => setShowBulkResetModal(false)}
                  className="px-4 py-1.5 rounded-xl bg-slate-100 dark:bg-[#250d18] text-slate-700 dark:text-stone-300 font-bold"
                >
                  إلغاء
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Person Attendance History Modal */}
      <PersonAttendanceModal
        isOpen={!!viewingAttendanceServant}
        onClose={() => setViewingAttendanceServant(null)}
        person={viewingAttendanceServant}
        targetType="servant"
      />

      {/* Full Person Details Modal */}
      <PersonDetailsModal
        isOpen={!!selectedDetailsServant}
        onClose={() => setSelectedDetailsServant(null)}
        person={selectedDetailsServant}
        type="servant"
        onEdit={(s) => onEditServant(s as Servant)}
        onDelete={(id) => deleteServant(id)}
        onViewAttendanceHistory={(s) => setViewingAttendanceServant(s as Servant)}
      />

      {/* In-App Delete Servant Confirmation Modal */}
      {servantToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="bg-white dark:bg-[#1a0813] border border-stone-200 dark:border-[#421527] rounded-3xl p-6 max-w-md w-full shadow-2xl space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-rose-100 dark:bg-rose-950/60 flex items-center justify-center text-rose-600 shrink-0">
                <Trash2 className="w-6 h-6" />
              </div>
              <div>
                <h4 className="text-base font-bold text-stone-900 dark:text-stone-100">تأكيد حذف الخادم</h4>
                <p className="text-xs text-stone-500 dark:text-stone-400">حذف نهائي من سجلات الكنيسة والسحابة</p>
              </div>
            </div>

            <p className="text-sm text-stone-700 dark:text-stone-300 bg-rose-50/50 dark:bg-rose-950/30 p-3.5 rounded-2xl border border-rose-100 dark:border-rose-900/40">
              هل أنت متأكد من حذف الخادم <strong className="text-rose-700 dark:text-rose-400 font-bold">"{servantToDelete.name}"</strong>؟ سيتم مسح حسابه وسجلات حضوره بالكامل.
            </p>

            <div className="flex items-center gap-3 pt-2">
              <button
                onClick={() => {
                  deleteServant(servantToDelete.id);
                  setServantToDelete(null);
                }}
                className="flex-1 py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-colors cursor-pointer shadow-sm"
              >
                نعم، احذف الخادم
              </button>
              <button
                onClick={() => setServantToDelete(null)}
                className="py-2.5 px-4 rounded-xl bg-stone-100 dark:bg-[#250c1b] text-stone-700 dark:text-stone-300 hover:bg-stone-200 text-xs font-bold transition-colors cursor-pointer"
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}

      {/* In-App Reset Password Confirmation Modal */}
      {servantToResetPass && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="bg-white dark:bg-[#1a0813] border border-stone-200 dark:border-[#421527] rounded-3xl p-6 max-w-md w-full shadow-2xl space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-amber-100 dark:bg-amber-950/60 flex items-center justify-center text-amber-600 shrink-0">
                <ShieldCheck className="w-6 h-6" />
              </div>
              <div>
                <h4 className="text-base font-bold text-stone-900 dark:text-stone-100">تصفير كلمة سر الخادم</h4>
                <p className="text-xs text-stone-500 dark:text-stone-400">تحديث مباشر في Firebase Authentication</p>
              </div>
            </div>

            <p className="text-xs text-stone-700 dark:text-stone-300 bg-amber-50/50 dark:bg-amber-950/30 p-3.5 rounded-2xl border border-amber-100 dark:border-amber-900/40 leading-relaxed">
              تعيين كلمة سر مؤقتة جديدة للخادم <strong className="text-amber-800 dark:text-amber-300 font-bold">"{servantToResetPass.name}"</strong> مع تفعيل إجبارية التغيير فور تسجيل دخوله القادم.
            </p>

            {resetPassError && (
              <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-300 text-rose-800 dark:text-rose-200 text-xs font-bold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                <span>{resetPassError}</span>
              </div>
            )}

            <div>
              <label className="block text-xs font-bold mb-1.5 text-stone-800 dark:text-stone-200">
                كلمة السر المؤقتة (6 خانات على الأقل) *
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  minLength={6}
                  value={resetPassInput}
                  onChange={(e) => setResetPassInput(e.target.value)}
                  placeholder="أدخل 6 خانات على الأقل..."
                  className="flex-1 bg-amber-50/80 dark:bg-[#2a101b] border border-amber-300 dark:border-[#4d1d2c] text-amber-950 dark:text-churchgold-300 font-mono font-bold rounded-xl px-3 py-2 text-xs focus:outline-none"
                  dir="ltr"
                />
                <button
                  type="button"
                  onClick={() => setResetPassInput(generateRandomTempPassword())}
                  className="px-2.5 py-2 rounded-xl bg-amber-100 hover:bg-amber-200 dark:bg-[#381424] text-amber-950 dark:text-churchgold-300 border border-amber-300 dark:border-[#5a2237] text-xs font-bold flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>توليد عشوائي</span>
                </button>
              </div>
            </div>

            <div className="flex items-center gap-3 pt-2">
              <button
                type="button"
                disabled={isResettingPass}
                onClick={async () => {
                  const cleanPass = resetPassInput.trim();
                  if (cleanPass.length < 6) {
                    setResetPassError('يجب ألا تقل كلمة السر المؤقتة عن 6 خانات.');
                    return;
                  }
                  setResetPassError(null);
                  setIsResettingPass(true);
                  const res = await resetUserTempPassword(servantToResetPass.id, cleanPass);
                  setIsResettingPass(false);
                  if (!res.success) {
                    setResetPassError(res.error || 'تعذر تصفير كلمة المرور.');
                    return;
                  }
                  const matchedUser = users.find(u => u.id === servantToResetPass.id);
                  setCopiedResetNotice(false);
                  setResetNotice({
                    servantName: servantToResetPass.name,
                    username: matchedUser?.username || servantToResetPass.id,
                    phone: matchedUser?.phone || servantToResetPass.phone,
                    tempPass: cleanPass
                  });
                  setServantToResetPass(null);
                }}
                className="flex-1 py-2.5 px-4 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition-colors cursor-pointer shadow-sm disabled:opacity-50"
              >
                {isResettingPass ? 'جاري التحديث...' : 'تصفير كلمة المرور'}
              </button>
              <button
                type="button"
                disabled={isResettingPass}
                onClick={() => setServantToResetPass(null)}
                className="py-2.5 px-4 rounded-xl bg-stone-100 dark:bg-[#250c1b] text-stone-700 dark:text-stone-300 hover:bg-stone-200 text-xs font-bold transition-colors cursor-pointer"
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Excel / CSV Import Modal for Servants (with Template Download & Smart Missing-Stage Resolution) */}
      {isImportModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="bg-white dark:bg-[#1a0a12] border border-amber-200/80 dark:border-[#3e1423] rounded-3xl max-w-2xl w-full p-4 sm:p-6 space-y-4 shadow-2xl text-slate-800 dark:text-stone-200 max-h-[90vh] flex flex-col">
            
            <div className="flex items-center justify-between pb-3 border-b border-amber-100 dark:border-[#381622]">
              <div className="flex items-center gap-2 min-w-0">
                <div className="p-2 rounded-xl bg-amber-100 dark:bg-[#341121] text-amber-900 dark:text-churchgold-300 shrink-0">
                  <FileSpreadsheet className="w-5 h-5 text-emerald-600" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-stone-100">استيراد كشف الخدام من Excel</h3>
                  <p className="text-xs text-slate-500 dark:text-stone-400 truncate">
                    {importFileName ? `الملف: ${importFileName}` : 'ارفع ملف Excel (.xlsx / .csv) أو حمّل النموذج الفارغ'}
                  </p>
                </div>
              </div>
              <button
                onClick={() => !isImporting && setIsImportModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-stone-200 cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* File picker & template download controls inside modal */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isImporting}
                onClick={() => fileInputRef.current?.click()}
                className="flex-1 min-w-[160px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-burgundy-700 to-burgundy-800 hover:from-burgundy-800 hover:to-burgundy-900 disabled:opacity-50 text-white text-xs font-black shadow-xs border border-churchgold-400/30 cursor-pointer"
              >
                <Upload className="w-4 h-4 text-churchgold-300 shrink-0" />
                <span>{importFileName ? 'اختيار ملف آخر' : 'اختيار ملف Excel / CSV'}</span>
              </button>
              <button
                type="button"
                onClick={downloadServantsExcelTemplate}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 text-emerald-800 dark:text-emerald-300 text-xs font-bold border border-emerald-300/80 dark:border-emerald-800 cursor-pointer whitespace-nowrap"
              >
                <Download className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>تحميل النموذج الفارغ</span>
              </button>
            </div>

            {importError && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-300 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-xs font-bold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>{importError}</span>
              </div>
            )}

            {importProgress && (
              <div className="p-3 rounded-xl bg-amber-50 dark:bg-[#2a141d] border border-amber-300 dark:border-amber-700 text-xs font-bold text-amber-900 dark:text-churchgold-200 flex items-center justify-between gap-2">
                <span>جاري إنشاء حسابات الخدام وحفظها...</span>
                <span className="font-mono tabular-nums">
                  {importProgress.done} / {importProgress.total}
                </span>
              </div>
            )}

            {importPreviewList.length > 0 ? (
              <>
                <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 rounded-2xl border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 text-xs font-bold flex flex-wrap items-center justify-between gap-2">
                  <span>تم العثور على {importPreviewList.length} خادم جاهزين للاستيراد.</span>
                  <span className="text-[11px] text-emerald-700 dark:text-emerald-400">
                    سيتم إنشاء حساب مبدئي لكل خادم تلقائياً
                  </span>
                </div>

                {/* Smart Missing Stages Alert & 2-Choice Resolution */}
                {missingStages.length > 0 && (
                  <div className="p-3.5 bg-amber-50 dark:bg-[#2a141d] border border-amber-300 dark:border-amber-700/80 rounded-2xl space-y-2.5">
                    <div className="flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                      <div className="space-y-1 text-xs">
                        <div className="font-black text-amber-950 dark:text-churchgold-200">
                          تم اكتشاف {missingStages.length} فصول/مراحل غير مسجلة في النظام:
                        </div>
                        <div className="flex flex-wrap gap-1.5 pt-0.5">
                          {missingStages.map(st => (
                            <span
                              key={st}
                              className="px-2 py-0.5 rounded-lg bg-white dark:bg-[#1a0a12] border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-churchgold-300 font-bold text-[11px]"
                            >
                              {st}
                            </span>
                          ))}
                        </div>
                        <p className="text-[11px] text-amber-800 dark:text-stone-300 pt-0.5">
                          اختر كيف تريد استيراد هؤلاء الخدام قبل الحفظ:
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={isImporting || !canCreateStages}
                        onClick={() => confirmImport('create_stages')}
                        className="px-3.5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-black text-xs shadow-sm cursor-pointer transition-all flex items-center justify-center gap-1.5 text-center"
                      >
                        <Sparkles className="w-4 h-4 shrink-0" />
                        <span>إنشاء الفصول الجديدة تلقائياً</span>
                      </button>

                      <button
                        type="button"
                        disabled={isImporting}
                        onClick={() => confirmImport('unassigned')}
                        className="px-3.5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white font-black text-xs shadow-sm cursor-pointer transition-all flex items-center justify-center gap-1.5 text-center"
                      >
                        <Check className="w-4 h-4 shrink-0" />
                        <span>الاستيراد كـ &quot;تحت التوزيع&quot;</span>
                      </button>
                    </div>
                  </div>
                )}

                <div className="overflow-y-auto max-h-60 border border-amber-200/60 dark:border-[#4d1d2c] rounded-2xl p-2 space-y-2 bg-stone-50/50 dark:bg-[#14060d]">
                  {importPreviewList.map((s, i) => {
                    const isStageMissing = missingStages.some(
                      ms => normalizeStageKey(ms) === normalizeStageKey(s.assignedStage)
                    );
                    return (
                      <div
                        key={i}
                        className="p-3 bg-white dark:bg-[#1c0812] rounded-xl border border-amber-200/60 dark:border-[#381422] flex flex-col sm:flex-row sm:items-center justify-between gap-2 shadow-2xs"
                      >
                        <div className="flex items-center gap-2.5">
                          <span className="w-6 h-6 rounded-lg bg-amber-100 dark:bg-[#341121] text-burgundy-900 dark:text-churchgold-300 font-mono font-black text-xs flex items-center justify-center shrink-0">
                            {i + 1}
                          </span>
                          <div>
                            <div className="font-black text-sm text-slate-900 dark:text-stone-100">
                              {s.name}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-stone-400 mt-0.5 flex flex-wrap items-center gap-1.5">
                              <span>
                                المرحلة:{' '}
                                <strong className={isStageMissing ? 'text-amber-700 dark:text-amber-400' : 'text-burgundy-800 dark:text-churchgold-300'}>
                                  {s.assignedStage === UNASSIGNED_STAGE_VALUE ? 'تحت التوزيع' : s.assignedStage}
                                </strong>
                              </span>
                              {isStageMissing && (
                                <span className="px-1.5 py-0.2 rounded bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 text-[10px] font-bold">
                                  فصل جديد
                                </span>
                              )}
                              {s.roleTitle && <span>• {s.roleTitle}</span>}
                            </div>
                          </div>
                        </div>

                        {s.phone && (
                          <span className="font-mono font-bold text-xs text-slate-800 dark:text-stone-200" dir="ltr">
                            📞 {s.phone}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </>
            ) : (
              <div className="p-6 text-center rounded-2xl border-2 border-dashed border-amber-200 dark:border-[#4d1d2c] bg-stone-50/70 dark:bg-[#14060d] space-y-2">
                <FileSpreadsheet className="w-10 h-10 mx-auto text-emerald-600/70" />
                <p className="text-xs font-bold text-slate-700 dark:text-stone-300">
                  اختر ملف Excel لمعاينة بيانات الخدام واكتشاف أي فصول جديدة تلقائياً.
                </p>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-amber-100 dark:border-[#381622]">
              <button
                type="button"
                disabled={isImporting}
                onClick={() => setIsImportModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-stone-100 dark:bg-[#250d18] text-slate-700 dark:text-stone-300 font-bold text-xs hover:bg-stone-200 cursor-pointer"
              >
                إغلاق
              </button>
              {importPreviewList.length > 0 && missingStages.length === 0 && (
                <button
                  type="button"
                  disabled={isImporting}
                  onClick={() => confirmImport('normal')}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-black text-xs shadow-md cursor-pointer transition-all flex items-center gap-1.5"
                >
                  <Check className="w-4 h-4" />
                  <span>{isImporting ? 'جاري الاستيراد...' : `تأكيد استيراد ${importPreviewList.length} خادم`}</span>
                </button>
              )}
            </div>

          </div>
        </div>
      )}

      {importError && !isImportModalOpen && (
        <div className="fixed bottom-5 left-5 z-50 p-3.5 bg-rose-800 text-white rounded-2xl shadow-xl flex items-center gap-2 text-xs font-bold animate-in slide-in-from-bottom duration-200">
          <AlertCircle className="w-4 h-4 text-rose-300 shrink-0" />
          <span>{importError}</span>
          <button onClick={() => setImportError(null)} className="mr-2 text-rose-200 hover:text-white">✕</button>
        </div>
      )}

      <PrintReportModal
        isOpen={showPrintModal}
        onClose={() => setShowPrintModal(false)}
      />

    </div>
  );
};
