import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  Upload,
  Download,
  FileSpreadsheet,
  Check,
  AlertCircle,
  Sparkles,
  RefreshCw,
  CheckCircle2,
  Copy,
  UserPlus,
  SkipForward,
  Layers,
  KeyRound
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Child, Servant } from '../types';
import {
  findMissingStages,
  isUnassignedStageLabel,
  normalizeStageKey,
  UNASSIGNED_STAGE_VALUE
} from '../utils/excelService';
import {
  ChildImportPlanRow,
  DEFAULT_IMPORT_ADDRESS,
  DEFAULT_IMPORT_PHONE,
  ImportRowStatus,
  ServantImportPlanRow,
  TargetStageApplyMode,
  classifyChildImportRows,
  classifyServantImportRows,
  downloadSmartChildrenTemplate,
  downloadSmartServantsTemplate,
  parseSmartChildrenFile,
  parseSmartServantsFile
} from '../utils/smartImportEngine';
import { calculateExactAge } from '../utils/ageUtils';
import { getStageTypeByName } from '../utils/stageUtils';

export interface SmartImportWizardModalProps {
  isOpen: boolean;
  onClose: () => void;
  mode: 'child' | 'servant';
  onSuccess?: (summaryMessage: string) => void;
}

type CreatedCred = { name: string; username: string; tempPassword: string };
type FailedAccount = { name: string; username: string; reason: string };

export const SmartImportWizardModal: React.FC<SmartImportWizardModalProps> = ({
  isOpen,
  onClose,
  mode,
  onSuccess
}) => {
  const {
    children,
    servants,
    users,
    stagesList,
    role,
    currentUser,
    addStage,
    batchMergeChildren,
    batchMergeServants
  } = useApp();

  const fileInputRef = useRef<HTMLInputElement>(null);

  const [targetStage, setTargetStage] = useState<string>('auto');
  const [applyStageMode, setApplyStageMode] = useState<TargetStageApplyMode>('empty_only');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const [childPlan, setChildPlan] = useState<ChildImportPlanRow[]>([]);
  const [servantPlan, setServantPlan] = useState<ServantImportPlanRow[]>([]);
  const [statusFilter, setStatusFilter] = useState<'all' | ImportRowStatus>('all');
  const [missingStageStrategy, setMissingStageStrategy] = useState<'create_stages' | 'unassigned'>('unassigned');

  const [isParsing, setIsParsing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [createdCreds, setCreatedCreds] = useState<CreatedCred[]>([]);
  const [failedAccounts, setFailedAccounts] = useState<FailedAccount[]>([]);
  const [copiedCreds, setCopiedCreds] = useState(false);
  const [doneSummary, setDoneSummary] = useState<string | null>(null);

  const canCreateStages = role === 'amin_khedma_am' || Boolean(currentUser?.isAdminAssistant);

  const availableStages = useMemo(
    () => stagesList.filter(s => s.name && !isUnassignedStageLabel(s.name)),
    [stagesList]
  );

  // Reset state cleanly when modal opens
  useEffect(() => {
    if (isOpen) {
      setTargetStage('auto');
      setApplyStageMode('empty_only');
      setSelectedFile(null);
      setChildPlan([]);
      setServantPlan([]);
      setStatusFilter('all');
      setMissingStageStrategy(canCreateStages ? 'create_stages' : 'unassigned');
      setIsParsing(false);
      setIsSaving(false);
      setErrorMsg(null);
      setCreatedCreds([]);
      setFailedAccounts([]);
      setCopiedCreds(false);
      setDoneSummary(null);
    }
  }, [isOpen, canCreateStages]);

  // Re-parse & re-classify whenever target stage selector changes on an already loaded file
  const processFile = async (
    file: File,
    stageOverride: string,
    overrideMode: TargetStageApplyMode
  ) => {
    setIsParsing(true);
    setErrorMsg(null);
    setStatusFilter('all');
    try {
      const existingStageNames = stagesList.map(s => s.name);
      if (mode === 'child') {
        const parsed = await parseSmartChildrenFile(file, existingStageNames, {
          targetStageOverride: stageOverride,
          applyStageMode: overrideMode
        });
        if (parsed.length === 0) {
          throw new Error('لم يتم العثور على أي صفوف صالحة تحتوي على أسماء في هذا الملف.');
        }
        const plan = classifyChildImportRows(parsed, children);
        setChildPlan(plan);
        setServantPlan([]);
      } else {
        const parsed = await parseSmartServantsFile(file, existingStageNames, {
          targetStageOverride: stageOverride,
          applyStageMode: overrideMode
        });
        if (parsed.length === 0) {
          throw new Error('لم يتم العثور على أي صفوف صالحة تحتوي على أسماء في هذا الملف.');
        }
        const plan = classifyServantImportRows(parsed, servants, users);
        setServantPlan(plan);
        setChildPlan([]);
      }
      setSelectedFile(file);
    } catch (err: any) {
      setErrorMsg(err?.message || 'حدث خطأ أثناء قراءة الملف. تأكد من أنه ملف Excel (.xlsx / .xls) أو CSV صالح.');
      setChildPlan([]);
      setServantPlan([]);
    } finally {
      setIsParsing(false);
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void processFile(file, targetStage, applyStageMode);
    }
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void processFile(file, targetStage, applyStageMode);
    }
  };

  const handleTargetStageChange = (nextStage: string) => {
    setTargetStage(nextStage);
    if (selectedFile) {
      void processFile(selectedFile, nextStage, applyStageMode);
    }
  };

  const handleApplyModeChange = (nextMode: TargetStageApplyMode) => {
    setApplyStageMode(nextMode);
    if (selectedFile && targetStage !== 'auto') {
      void processFile(selectedFile, targetStage, nextMode);
    }
  };

  const handleChooseAnotherFile = () => {
    setErrorMsg(null);
    fileInputRef.current?.click();
  };

  const handleDownloadTemplate = () => {
    if (mode === 'child') {
      downloadSmartChildrenTemplate();
    } else {
      downloadSmartServantsTemplate();
    }
  };

  // Summary counts & missing stages detection
  const planRows = mode === 'child' ? childPlan : servantPlan;
  const hasPreview = planRows.length > 0;

  const summary = useMemo(() => {
    let newCount = 0;
    let updateCount = 0;
    let skipCount = 0;
    for (const r of planRows) {
      if (r.status === 'new') newCount++;
      else if (r.status === 'update') updateCount++;
      else skipCount++;
    }
    return { newCount, updateCount, skipCount, totalActionable: newCount + updateCount };
  }, [planRows]);

  const missingStages = useMemo(() => {
    const stageNames: string[] = [];
    if (mode === 'child') {
      for (const r of childPlan) {
        if (r.status === 'new' || (r.status === 'update' && r.patch?.stage)) {
          stageNames.push(r.status === 'update' ? (r.patch?.stage || r.incoming.stage) : r.incoming.stage);
        }
      }
    } else {
      for (const r of servantPlan) {
        if (r.status === 'new' || (r.status === 'update' && r.patch?.assignedStage)) {
          stageNames.push(
            r.status === 'update' ? (r.patch?.assignedStage || r.incoming.assignedStage) : r.incoming.assignedStage
          );
        }
      }
    }
    return findMissingStages(stageNames, stagesList);
  }, [mode, childPlan, servantPlan, stagesList]);

  const filteredChildRows = useMemo(
    () => (statusFilter === 'all' ? childPlan : childPlan.filter(r => r.status === statusFilter)),
    [childPlan, statusFilter]
  );

  const filteredServantRows = useMemo(
    () => (statusFilter === 'all' ? servantPlan : servantPlan.filter(r => r.status === statusFilter)),
    [servantPlan, statusFilter]
  );

  const handleConfirmSave = async () => {
    if (summary.totalActionable === 0) return;
    setIsSaving(true);
    setErrorMsg(null);

    try {
      const missingKeys = new Set(missingStages.map(s => normalizeStageKey(s)));
      const effectiveStrategy = canCreateStages ? missingStageStrategy : 'unassigned';

      // Create unregistered stages first if requested
      if (missingStages.length > 0 && effectiveStrategy === 'create_stages') {
        for (const stName of missingStages) {
          await addStage(stName);
        }
      }

      if (mode === 'child') {
        const creates: Omit<Child, 'id' | 'createdAt'>[] = [];
        const updates: { id: string; data: Partial<Child> }[] = [];

        for (const row of childPlan) {
          if (row.status === 'new') {
            let finalStage = row.incoming.stage;
            if (missingKeys.has(normalizeStageKey(finalStage)) && effectiveStrategy === 'unassigned') {
              finalStage = UNASSIGNED_STAGE_VALUE;
            }
            creates.push({
              name: row.incoming.name,
              gender: row.incoming.gender,
              stage: finalStage,
              age: row.incoming.age,
              birthDate: row.incoming.birthDate,
              birthMonth: row.incoming.birthMonth,
              area: row.incoming.area,
              address: row.incoming.address,
              phone: row.incoming.phone,
              parentName: row.incoming.parentName,
              parentRelation: row.incoming.parentRelation,
              parentPhone: row.incoming.parentPhone,
              parentJob: row.incoming.parentJob,
              parent2Name: row.incoming.parent2Name,
              parent2Relation: row.incoming.parent2Relation,
              parent2Phone: row.incoming.parent2Phone,
              parent2Job: row.incoming.parent2Job,
              confessionFather: row.incoming.confessionFather,
              notes: row.incoming.notes
            });
          } else if (row.status === 'update' && row.existingId && row.patch) {
            const patchCopy = { ...row.patch };
            if (
              patchCopy.stage &&
              missingKeys.has(normalizeStageKey(patchCopy.stage)) &&
              effectiveStrategy === 'unassigned'
            ) {
              delete patchCopy.stage;
            }
            if (Object.keys(patchCopy).length > 0) {
              updates.push({ id: row.existingId, data: patchCopy });
            }
          }
        }

        await batchMergeChildren(creates, updates);

        const msg = `تم الحفظ بنجاح: ${creates.length} جديد، ${updates.length} تحديث بيانات ناقصة، وتخطي ${summary.skipCount} مكرر.`;
        onSuccess?.(msg);
        onClose();
      } else {
        const creates: (Omit<Servant, 'id' | 'createdAt'> & { username?: string; tempPassword?: string })[] = [];
        const updates: { id: string; data: Partial<Servant> }[] = [];

        for (const row of servantPlan) {
          if (row.status === 'new') {
            let finalStage = row.incoming.assignedStage;
            let finalRoleType = row.incoming.roleType;
            let finalRoleTitle = row.incoming.roleTitle;
            if (missingKeys.has(normalizeStageKey(finalStage)) && effectiveStrategy === 'unassigned') {
              finalStage = UNASSIGNED_STAGE_VALUE;
              finalRoleType = 'general_dock';
              finalRoleTitle = 'في انتظار التعيين';
            }
            creates.push({
              name: row.incoming.name,
              assignedStage: finalStage,
              assignedStages: row.incoming.assignedStages || [],
              roleType: finalRoleType,
              roleTitle: finalRoleTitle,
              phone: row.incoming.phone,
              birthDate: row.incoming.birthDate,
              birthMonth: row.incoming.birthMonth,
              area: row.incoming.area,
              job: row.incoming.job,
              confessionFather: row.incoming.confessionFather,
              notes: row.incoming.notes,
              username: row.incoming.generatedUsername,
              tempPassword: row.incoming.generatedTempPassword
            });
          } else if (row.status === 'update' && row.existingId && row.patch) {
            const patchCopy = { ...row.patch };
            if (
              patchCopy.assignedStage &&
              missingKeys.has(normalizeStageKey(patchCopy.assignedStage)) &&
              effectiveStrategy === 'unassigned'
            ) {
              delete patchCopy.assignedStage;
            }
            if (Object.keys(patchCopy).length > 0) {
              updates.push({ id: row.existingId, data: patchCopy });
            }
          }
        }

        const { createdCredentials: creds, failedAccounts: failed } = await batchMergeServants(creates, updates);
        const failedPart = failed.length > 0 ? `، وتعذر إنشاء ${failed.length} حساب` : '';
        const msg = `تمت العملية: ${creds.length} خادم جديد، ${updates.length} تحديث، وتخطي ${summary.skipCount} مكرر${failedPart}.`;
        if (creds.length > 0 || updates.length > 0) {
          onSuccess?.(msg);
        }

        if (creds.length > 0 || failed.length > 0) {
          setCreatedCreds(creds);
          setFailedAccounts(failed);
          setDoneSummary(msg);
        } else {
          onClose();
        }
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'فشل حفظ البيانات في قاعدة البيانات. يرجى المحاولة مجدداً.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleCopyCredentials = () => {
    const lines = [
      'بيانات الدخول المؤقتة للخدام الجدد (مشفرة بـ SHA-256 في النظام):',
      ...createdCreds.map(c => `${c.name} | username: ${c.username} | password: ${c.tempPassword}`)
    ];
    navigator.clipboard?.writeText(lines.join('\n')).catch(() => undefined);
    setCopiedCreds(true);
    setTimeout(() => setCopiedCreds(false), 3000);
  };

  if (!isOpen) return null;

  const isChildren = mode === 'child';
  const titleText = isChildren
    ? 'معالج استيراد ودمج بيانات المخدومين'
    : 'معالج استيراد ودمج بيانات الخدام';

  const statusBadge = (status: ImportRowStatus) => {
    if (status === 'new') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 border border-emerald-300/70 dark:border-emerald-800 text-[10px] font-black whitespace-nowrap shrink-0">
          <UserPlus className="w-3 h-3 shrink-0" />
          <span>جديد - سيتم الإضافة</span>
        </span>
      );
    }
    if (status === 'update') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-100 dark:bg-amber-950/70 text-amber-900 dark:text-amber-300 border border-amber-300/80 dark:border-amber-800 text-[10px] font-black whitespace-nowrap shrink-0">
          <RefreshCw className="w-3 h-3 shrink-0" />
          <span>تحديث بيانات ناقصة</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-stone-200/80 dark:bg-stone-800/80 text-stone-700 dark:text-stone-300 border border-stone-300/70 dark:border-stone-700 text-[10px] font-bold whitespace-nowrap shrink-0">
        <SkipForward className="w-3 h-3 shrink-0" />
        <span>موجود مسبقاً - سيتم التخطي</span>
      </span>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/50 backdrop-blur-sm animate-in fade-in duration-200"
      dir="rtl"
      onClick={() => !isSaving && onClose()}
    >
      <div
        className="w-full max-w-[calc(100vw-24px)] sm:max-w-2xl mx-auto rounded-2xl overflow-hidden bg-white dark:bg-[#1a0a12] border border-[#D4AF37]/40 dark:border-[#4d1d2c] shadow-2xl flex flex-col max-h-[92vh]"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-[#FAF7F2] dark:bg-[#240d18] px-4 py-3.5 border-b border-amber-200/80 dark:border-[#3e1423] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#7A1523] text-[#FAF7F2] flex items-center justify-center border border-[#D4AF37]/50 shadow-sm shrink-0">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-stone-100 leading-tight">
                {doneSummary ? 'تم الاستيراد وإنشاء الحسابات' : titleText}
              </h3>
              <p className="text-[11px] text-slate-600 dark:text-stone-400 truncate mt-0.5">
                {doneSummary
                  ? doneSummary
                  : selectedFile
                  ? `الملف: ${selectedFile.name}`
                  : 'استيراد ذكي مع منع التكرار وتحديث البيانات الناقصة فقط'}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isSaving}
            onClick={onClose}
            aria-label="إغلاق"
            className="p-2 rounded-xl text-slate-500 hover:text-slate-800 hover:bg-black/5 dark:text-stone-400 dark:hover:text-stone-100 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Hidden native file input */}
        <input
          type="file"
          ref={fileInputRef}
          accept=".xlsx,.xls,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
          onChange={handleFileInputChange}
          className="hidden"
        />

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* Post-save Credentials Screen (Servants only when new accounts were generated) */}
          {doneSummary ? (
            <div className="space-y-3">
              {createdCreds.length > 0 && (
                <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 flex items-start gap-2.5">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                  <div className="text-xs text-emerald-900 dark:text-emerald-200 space-y-1">
                    <p className="font-black">{doneSummary}</p>
                    <p className="text-[11px] font-medium">
                      تم تشفير كافة كلمات المرور باستخدام SHA-256 قبل الحفظ. احتفظ بهذه القائمة الآن لتسليمها للخدام الجدد.
                    </p>
                  </div>
                </div>
              )}

              {failedAccounts.length > 0 && (
                <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 space-y-2">
                  <div className="flex items-start gap-2 text-xs text-rose-900 dark:text-rose-200">
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-black">تعذر إنشاء {failedAccounts.length} حساب خادم (لم يتم حفظهم كحسابات معطلة):</p>
                      <p className="text-[11px] opacity-90 mt-0.5">يمكنك إعادة المحاولة بإضافتهم يدوياً أو إعادة رفعهم بعد التأكد من الاتصال.</p>
                    </div>
                  </div>
                  <div className="max-h-32 overflow-y-auto space-y-1.5">
                    {failedAccounts.map((f, idx) => (
                      <div
                        key={`${f.username}_${idx}`}
                        className="px-2.5 py-1.5 rounded-lg bg-white/80 dark:bg-[#220a14] border border-rose-200/70 dark:border-rose-900 text-[11px] flex flex-col sm:flex-row sm:items-center justify-between gap-1"
                      >
                        <span className="font-bold text-rose-900 dark:text-rose-200">{f.name}</span>
                        <span className="text-rose-700 dark:text-rose-300">{f.reason}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {createdCreds.length > 0 && (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-black text-slate-800 dark:text-stone-200 flex items-center gap-1.5">
                      <KeyRound className="w-4 h-4 text-[#7A1523] dark:text-[#D4AF37]" />
                      <span>بيانات الدخول المؤقتة ({createdCreds.length} حساب جديد)</span>
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyCredentials}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#7A1523] text-white text-xs font-bold cursor-pointer hover:bg-[#5f101b]"
                    >
                      {copiedCreds ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedCreds ? 'تم النسخ' : 'نسخ الكل'}</span>
                    </button>
                  </div>

                  <div className="max-h-[45vh] overflow-y-auto space-y-2 rounded-xl border border-amber-200/70 dark:border-[#4d1d2c] p-2 bg-[#FAF7F2] dark:bg-[#14060d]">
                    {createdCreds.map((c, idx) => (
                      <div
                        key={`${c.username}_${idx}`}
                        className="p-2.5 rounded-xl bg-white dark:bg-[#1e0b14] border border-amber-200/60 dark:border-[#3c1524] flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-xs"
                      >
                        <span className="font-black text-slate-900 dark:text-stone-100">{c.name}</span>
                        <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]" dir="ltr">
                          <span className="px-2 py-0.5 rounded bg-amber-50 dark:bg-[#2c121e] text-[#7A1523] dark:text-[#f2d485] border border-amber-200/80 dark:border-[#4d1d2c]">
                            {c.username}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                            {c.tempPassword}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          ) : (
            <>
              {/* 1. Pre-Upload Target Category / Grade Selector */}
              <div className="space-y-2 rounded-xl bg-[#FAF7F2] dark:bg-[#230c17] border border-amber-200/80 dark:border-[#4d1d2c] p-3">
                <label
                  htmlFor="smart-import-target-stage"
                  className="flex items-center gap-1.5 text-xs font-black text-[#7A1523] dark:text-[#D4AF37]"
                >
                  <Layers className="w-3.5 h-3.5 shrink-0" />
                  <span>المرحلة / الفصل المستهدف لهذا الملف:</span>
                </label>

                <select
                  id="smart-import-target-stage"
                  value={targetStage}
                  disabled={isSaving || isParsing}
                  onChange={e => handleTargetStageChange(e.target.value)}
                  className="w-full rounded-xl bg-white dark:bg-[#1a0a12] border border-amber-300/80 dark:border-[#592336] px-3 py-2.5 text-xs sm:text-sm font-bold text-slate-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-[#7A1523]/30 cursor-pointer"
                >
                  <option value="auto">تحديد تلقائي من عمود الملف</option>
                  {availableStages.map(st => {
                    const isActivity = getStageTypeByName(st.name, stagesList) === 'activity';
                    return (
                      <option key={st.id || st.name} value={st.name}>
                        {isActivity ? `[نشاط] ${st.name}` : `[فصل] ${st.name}`}
                      </option>
                    );
                  })}
                </select>

                {targetStage !== 'auto' && (
                  <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px] font-bold text-slate-700 dark:text-stone-300">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="radio"
                        name="applyStageMode"
                        checked={applyStageMode === 'empty_only'}
                        onChange={() => handleApplyModeChange('empty_only')}
                        className="accent-[#7A1523]"
                      />
                      <span>للصفوف ذات المرحلة الفارغة فقط</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="radio"
                        name="applyStageMode"
                        checked={applyStageMode === 'all_rows'}
                        onChange={() => handleApplyModeChange('all_rows')}
                        className="accent-[#7A1523]"
                      />
                      <span>تطبيق على جميع صفوف الملف</span>
                    </label>
                  </div>
                )}
              </div>

              {/* Error Alert */}
              {errorMsg && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-300 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-xs font-bold flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {/* Step 1: Dropzone (shown when no preview is loaded yet) */}
              {!hasPreview && (
                <div
                  onDragOver={e => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={handleDrop}
                  className={`rounded-2xl border-2 border-dashed p-5 sm:p-7 text-center space-y-3 transition-colors ${
                    isDragging
                      ? 'border-[#7A1523] bg-[#7A1523]/5 dark:bg-[#7A1523]/15'
                      : 'border-amber-300/90 dark:border-[#522133] bg-stone-50/70 dark:bg-[#14060d]'
                  }`}
                >
                  <div className="w-12 h-12 rounded-2xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 mx-auto flex items-center justify-center">
                    <Upload className="w-6 h-6" />
                  </div>

                  <div className="space-y-1">
                    <p className="text-xs sm:text-sm font-black text-slate-900 dark:text-stone-100">
                      {isParsing ? 'جاري تحليل الملف ومقارنة السجلات...' : 'اختر أو اسحب ملف Excel (.xlsx / .xls) أو CSV'}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-stone-400 leading-relaxed max-w-md mx-auto">
                      يقرأ النظام الأعمدة العربية والإنجليزية بمرونة، ويملأ البيانات الناقصة تلقائياً (الهاتف: {DEFAULT_IMPORT_PHONE}، العنوان: {DEFAULT_IMPORT_ADDRESS}، تاريخ الميلاد: يُترك فارغاً). عند إعادة رفع نفس الملف لا يحدث أي تكرار.
                    </p>
                  </div>

                  <div className="flex flex-col sm:flex-row items-center justify-center gap-2 pt-1">
                    <button
                      type="button"
                      disabled={isParsing}
                      onClick={() => fileInputRef.current?.click()}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#7A1523] hover:bg-[#5f101b] disabled:opacity-60 text-white text-xs font-black shadow-sm border border-[#D4AF37]/40 cursor-pointer transition-colors"
                    >
                      <Upload className="w-4 h-4 text-[#f2d485] shrink-0" />
                      <span>اختيار ملف Excel / CSV</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleDownloadTemplate}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-white dark:bg-[#230c17] hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 text-xs font-bold border border-emerald-300/80 dark:border-emerald-800 cursor-pointer transition-colors"
                    >
                      <Download className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>تحميل قالب Excel جاهز</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Step 2: Interactive Preview & Confirmation */}
              {hasPreview && (
                <div className="space-y-3">
                  {/* Summary Filter Pills */}
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => setStatusFilter(prev => (prev === 'new' ? 'all' : 'new'))}
                      className={`p-2.5 rounded-xl border text-center transition-all cursor-pointer ${
                        statusFilter === 'new'
                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                          : 'bg-emerald-50/90 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                      }`}
                    >
                      <div className="text-[11px] font-bold">جديد</div>
                      <div className="text-lg font-black tabular-nums leading-tight">{summary.newCount}</div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setStatusFilter(prev => (prev === 'update' ? 'all' : 'update'))}
                      className={`p-2.5 rounded-xl border text-center transition-all cursor-pointer ${
                        statusFilter === 'update'
                          ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
                          : 'bg-amber-50/90 dark:bg-amber-950/40 text-amber-900 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                      }`}
                    >
                      <div className="text-[11px] font-bold">تحديث</div>
                      <div className="text-lg font-black tabular-nums leading-tight">{summary.updateCount}</div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setStatusFilter(prev => (prev === 'skip' ? 'all' : 'skip'))}
                      className={`p-2.5 rounded-xl border text-center transition-all cursor-pointer ${
                        statusFilter === 'skip'
                          ? 'bg-stone-600 text-white border-stone-600 shadow-xs'
                          : 'bg-stone-100 dark:bg-stone-900/70 text-stone-700 dark:text-stone-300 border-stone-300/70 dark:border-stone-700'
                      }`}
                    >
                      <div className="text-[11px] font-bold">تخطي</div>
                      <div className="text-lg font-black tabular-nums leading-tight">{summary.skipCount}</div>
                    </button>
                  </div>

                  {statusFilter !== 'all' && (
                    <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 dark:text-stone-400 px-1">
                      <span>عرض مُصفّى حسب الحالة المحددة</span>
                      <button
                        type="button"
                        onClick={() => setStatusFilter('all')}
                        className="text-[#7A1523] dark:text-[#D4AF37] underline cursor-pointer"
                      >
                        عرض جميع الصفوف ({planRows.length})
                      </button>
                    </div>
                  )}

                  {/* Missing Stages Resolution Banner */}
                  {missingStages.length > 0 && (
                    <div className="p-3 rounded-xl bg-amber-50 dark:bg-[#2a141d] border border-amber-300 dark:border-amber-700/80 space-y-2">
                      <div className="flex items-start gap-2 text-xs">
                        <Sparkles className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                        <div className="space-y-1">
                          <div className="font-black text-amber-950 dark:text-[#f2d485]">
                            تم اكتشاف {missingStages.length} فصول غير مسجلة:
                          </div>
                          <div className="flex flex-wrap gap-1">
                            {missingStages.map(st => (
                              <span
                                key={st}
                                className="px-2 py-0.5 rounded-md bg-white dark:bg-[#1a0a12] border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-[#f2d485] text-[10px] font-bold"
                              >
                                {st}
                              </span>
                            ))}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-2 text-[11px] font-bold">
                        {canCreateStages && (
                          <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#1a0a12] border border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 cursor-pointer">
                            <input
                              type="radio"
                              name="missingStageStrategy"
                              checked={missingStageStrategy === 'create_stages'}
                              onChange={() => setMissingStageStrategy('create_stages')}
                              className="accent-emerald-600"
                            />
                            <span>إنشاء الفصول الجديدة تلقائياً</span>
                          </label>
                        )}
                        <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#1a0a12] border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-300 cursor-pointer">
                          <input
                            type="radio"
                            name="missingStageStrategy"
                            checked={missingStageStrategy === 'unassigned'}
                            onChange={() => setMissingStageStrategy('unassigned')}
                            className="accent-amber-600"
                          />
                          <span>الاستيراد كـ &quot;تحت التوزيع&quot;</span>
                        </label>
                      </div>
                    </div>
                  )}

                  {/* Template download quick link inside preview */}
                  <div className="flex items-center justify-between text-[11px] px-1">
                    <span className="font-bold text-slate-600 dark:text-stone-400">
                      إجمالي صفوف الملف: {planRows.length}
                    </span>
                    <button
                      type="button"
                      onClick={handleDownloadTemplate}
                      className="inline-flex items-center gap-1 font-bold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>تحميل قالب Excel</span>
                    </button>
                  </div>

                  {/* Scrollable Mobile-Friendly Preview List */}
                  <div className="max-h-[45vh] overflow-y-auto space-y-2 rounded-xl border border-amber-200/70 dark:border-[#4d1d2c] p-2 bg-[#FAF7F2]/60 dark:bg-[#14060d]">
                    {isChildren && filteredChildRows.map(row => (
                      <div
                        key={`c_${row.rowNumber}`}
                        className="p-3 rounded-xl bg-white dark:bg-[#1c0812] border border-amber-200/60 dark:border-[#381422] space-y-1.5 shadow-2xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="w-6 h-6 rounded-lg bg-amber-100 dark:bg-[#341121] text-[#7A1523] dark:text-[#f2d485] font-mono font-black text-[11px] flex items-center justify-center shrink-0">
                              {row.rowNumber - 1}
                            </span>
                            <span className="font-black text-sm text-slate-900 dark:text-stone-100 break-words">
                              {row.incoming.name}
                            </span>
                          </div>
                          {statusBadge(row.status)}
                        </div>

                        <div className="text-[11px] text-slate-600 dark:text-stone-400 flex flex-wrap items-center gap-x-3 gap-y-1">
                          <span>
                            المرحلة:{' '}
                            <strong className="text-[#7A1523] dark:text-[#f2d485]">
                              {row.incoming.stage === UNASSIGNED_STAGE_VALUE ? 'تحت التوزيع' : row.incoming.stage}
                            </strong>
                          </span>
                          <span dir="ltr" className="font-mono font-bold">
                            {row.incoming.parentPhone || row.incoming.phone}
                          </span>
                          {row.incoming.birthDate && (
                            <span>السن: {calculateExactAge(row.incoming.birthDate, row.incoming.age)}</span>
                          )}
                          {row.matchReason && row.status !== 'new' && (
                            <span className="text-slate-500 dark:text-stone-500">({row.matchReason})</span>
                          )}
                        </div>

                        {row.status === 'update' && row.updatedFields.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1 pt-0.5">
                            <span className="text-[10px] font-bold text-amber-800 dark:text-amber-300">سيتم تحديث:</span>
                            {row.updatedFields.map(f => (
                              <span
                                key={f}
                                className="px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-800 dark:text-blue-300 border border-blue-200 dark:border-blue-800 text-[10px] font-bold"
                              >
                                {f}
                              </span>
                            ))}
                          </div>
                        )}

                        {row.status === 'new' && row.defaultedFields.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1 pt-0.5">
                            <span className="text-[10px] font-bold text-slate-500 dark:text-stone-400">قيم افتراضية:</span>
                            {row.defaultedFields.map(f => (
                              <span
                                key={f}
                                className="px-1.5 py-0.5 rounded bg-stone-100 dark:bg-stone-800/80 text-stone-600 dark:text-stone-300 text-[10px] font-medium"
                              >
                                {f}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}

                    {!isChildren && filteredServantRows.map(row => (
                      <div
                        key={`s_${row.rowNumber}`}
                        className="p-3 rounded-xl bg-white dark:bg-[#1c0812] border border-amber-200/60 dark:border-[#381422] space-y-1.5 shadow-2xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="w-6 h-6 rounded-lg bg-amber-100 dark:bg-[#341121] text-[#7A1523] dark:text-[#f2d485] font-mono font-black text-[11px] flex items-center justify-center shrink-0">
                              {row.rowNumber - 1}
                            </span>
                            <span className="font-black text-sm text-slate-900 dark:text-stone-100 break-words">
                              {row.incoming.name}
                            </span>
                          </div>
                          {statusBadge(row.status)}
                        </div>

                        <div className="text-[11px] text-slate-600 dark:text-stone-400 flex flex-wrap items-center gap-x-3 gap-y-1">
                          <span>
                            المرحلة:{' '}
                            <strong className="text-[#7A1523] dark:text-[#f2d485]">
                              {row.incoming.assignedStage === UNASSIGNED_STAGE_VALUE
                                ? 'تحت التوزيع'
                                : row.incoming.assignedStage}
                            </strong>
                          </span>
                          <span dir="ltr" className="font-mono font-bold">
                            {row.incoming.phone}
                          </span>
                          {row.status === 'new' && row.incoming.generatedUsername && (
                            <span dir="ltr" className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-amber-50 dark:bg-[#2c121e] text-[#7A1523] dark:text-[#f2d485] border border-amber-200/70">
                              @{row.incoming.generatedUsername}
                            </span>
                          )}
                          {row.matchReason && row.status !== 'new' && (
                            <span className="text-slate-500 dark:text-stone-500">({row.matchReason})</span>
                          )}
                        </div>

                        {row.status === 'update' && row.updatedFields.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1 pt-0.5">
                            <span className="text-[10px] font-bold text-amber-800 dark:text-amber-300">سيتم تحديث:</span>
                            {row.updatedFields.map(f => (
                              <span
                                key={f}
                                className="px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-800 dark:text-blue-300 border border-blue-200 dark:border-blue-800 text-[10px] font-bold"
                              >
                                {f}
                              </span>
                            ))}
                          </div>
                        )}

                        {row.status === 'new' && row.defaultedFields.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1 pt-0.5">
                            <span className="text-[10px] font-bold text-slate-500 dark:text-stone-400">قيم افتراضية:</span>
                            {row.defaultedFields.map(f => (
                              <span
                                key={f}
                                className="px-1.5 py-0.5 rounded bg-stone-100 dark:bg-stone-800/80 text-stone-600 dark:text-stone-300 text-[10px] font-medium"
                              >
                                {f}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Sticky Footer Actions */}
        <div className="bg-[#FAF7F2] dark:bg-[#220b16] px-4 py-3 border-t border-amber-200/80 dark:border-[#3e1423] flex flex-wrap items-center gap-2 shrink-0">
          {doneSummary ? (
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 px-4 rounded-xl bg-[#7A1523] hover:bg-[#5f101b] text-white text-xs sm:text-sm font-black shadow-sm cursor-pointer"
            >
              تم، إغلاق النافذة
            </button>
          ) : (
            <>
              {hasPreview && (
                <button
                  type="button"
                  disabled={isSaving || summary.totalActionable === 0}
                  onClick={handleConfirmSave}
                  className="flex-1 min-w-[140px] py-2.5 px-4 rounded-xl bg-[#7A1523] hover:bg-[#5f101b] disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs sm:text-sm font-black shadow-sm inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Check className="w-4 h-4 text-[#f2d485] shrink-0" />
                  <span>
                    {isSaving
                      ? 'جاري الحفظ...'
                      : summary.totalActionable === 0
                      ? 'لا توجد تغييرات للحفظ'
                      : `تأكيد وحفظ (${summary.newCount} جديد، ${summary.updateCount} تحديث)`}
                  </span>
                </button>
              )}

              {hasPreview && (
                <button
                  type="button"
                  disabled={isSaving || isParsing}
                  onClick={handleChooseAnotherFile}
                  className="py-2.5 px-3.5 rounded-xl bg-white dark:bg-[#2d101f] text-slate-800 dark:text-stone-200 border border-amber-200/90 dark:border-[#4d1d2c] text-xs font-bold hover:bg-amber-50 dark:hover:bg-[#3a1529] cursor-pointer whitespace-nowrap"
                >
                  اختيار ملف آخر
                </button>
              )}

              <button
                type="button"
                disabled={isSaving}
                onClick={onClose}
                className={`${hasPreview ? '' : 'mr-auto '}py-2.5 px-4 rounded-xl bg-white dark:bg-[#2d101f] text-slate-700 dark:text-stone-300 border border-amber-200/90 dark:border-[#4d1d2c] text-xs font-bold hover:bg-stone-100 cursor-pointer whitespace-nowrap`}
              >
                إلغاء
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
