import React, { useState, useEffect, useMemo } from 'react';
import { Child, Servant, Supervisor, ClassAssignment, ClassAssignmentRole } from '../types';
import { useApp } from '../context/AppContext';
import { calculateExactAge, parseBirthDateParts } from '../utils/ageUtils';
import {
  getStageType,
  getStageTypeLabel,
  getStageTypeBadgeClass,
  isRegularStageName
} from '../utils/stageUtils';
import {
  X, User, Calendar, Users, Crown, Sparkles, Plus, Trash2, Briefcase, HeartHandshake
} from 'lucide-react';

type PersonType = 'child' | 'servant' | 'supervisor';

interface PersonModalProps {
  isOpen: boolean;
  onClose: () => void;
  type: PersonType;
  initialData?: Child | Servant | Supervisor | null;
  onSave: (data: any) => Promise<void> | void;
}

export const PersonModal: React.FC<PersonModalProps> = ({
  isOpen,
  onClose,
  type,
  initialData,
  onSave
}) => {
  const { stagesList, servants, currentUser, role, activeStageName } = useApp();

  const canModifyChildrenStage = !(currentUser?.isAdminAssistant && currentUser?.canAssignMakhdomeen === false);
  const regularStages = useMemo(
    () => stagesList.filter(s => getStageType(s) === 'class' && s.name !== 'عامة' && s.name !== 'في انتظار التعيين'),
    [stagesList]
  );
  const activityStages = useMemo(
    () => stagesList.filter(s => getStageType(s) === 'activity'),
    [stagesList]
  );
  const assignableStages = useMemo(
    () => stagesList.filter(s => s.name !== 'عامة' && s.name !== 'في انتظار التعيين'),
    [stagesList]
  );

  const defaultRegularStage = useMemo(() => {
    if (role !== 'amin_khedma_am' && activeStageName && isRegularStageName(activeStageName, stagesList)) {
      return activeStageName;
    }
    return regularStages[0]?.name || '';
  }, [role, activeStageName, stagesList, regularStages]);

  const isChild = type === 'child';
  const isServant = type === 'servant';
  const isSupervisor = type === 'supervisor';

  // For supervisor appointment: choose an existing servant or create a new one
  const [supervisorSelectionMode, setSupervisorSelectionMode] = useState<'pick_existing' | 'create_new'>('pick_existing');
  const [selectedServantId, setSelectedServantId] = useState<string>('');

  const getModalTitle = () => {
    if (initialData) {
      if (isChild) return 'تعديل بيانات المخدوم';
      if (isServant) return 'تعديل بيانات الخادم';
      return 'تعديل بيانات القيادي / أمين الفصل';
    }
    if (isChild) return 'إضافة مخدوم جديد';
    if (isServant) return 'إضافة خادم جديد';
    return 'تكليف قيادة جديدة';
  };

  const [formData, setFormData] = useState<any>({
    name: '',
    stage: '',
    assignedStage: 'في انتظار التعيين',
    supervisedStage: '',
    age: 9,
    birthDate: '2017-07-15',
    birthMonth: 7,
    phone: '',
    confessionFather: '',
    job: '',
    parentName: '',
    parentRelation: 'الأب',
    parentPhone: '',
    parent2Name: '',
    parent2Relation: 'الأم',
    parent2Phone: '',
    roleTitle: 'خادم',
    gender: 'boy',
    notes: '',
    secondaryStages: [] as string[],
    assignments: [] as ClassAssignment[],
    isAssistant: false,
    roleType: 'supervisor' as 'supervisor' | 'assistant_supervisor'
  });
  const [selectedActivityToAdd, setSelectedActivityToAdd] = useState<string>('');
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const buildInitialAssignments = (srv: Servant): ClassAssignment[] => {
    if (Array.isArray(srv.assignments) && srv.assignments.length > 0) {
      return srv.assignments
        .filter(a => a.stageName && a.stageName !== 'عامة' && a.stageName !== 'في انتظار التعيين')
        .map(a => ({ ...a }));
    }
    const list: ClassAssignment[] = [];
    const primary = (srv.assignedStage || '').trim();
    if (primary && primary !== 'عامة' && primary !== 'في انتظار التعيين') {
      const stgObj = stagesList.find(s => s.name === primary);
      const roleVal: ClassAssignmentRole =
        srv.roleType === 'captain' ? 'amin_fasl' : srv.roleType === 'first_mate' ? 'mosaed_amin' : 'khadem';
      list.push({ stageId: stgObj?.id || primary, stageName: primary, role: roleVal });
    }
    if (Array.isArray(srv.assignedStages)) {
      srv.assignedStages.forEach(st => {
        const clean = (st || '').trim();
        if (!clean || clean === 'عامة' || clean === 'في انتظار التعيين' || clean === primary) return;
        const stgObj = stagesList.find(s => s.name === clean);
        list.push({ stageId: stgObj?.id || clean, stageName: clean, role: 'khadem' });
      });
    }
    return list;
  };

  useEffect(() => {
    if (!isOpen) return;
    setFormError(null);
    setSelectedActivityToAdd('');
    if (initialData) {
      const isSupAssistant = !!(
        (initialData as any).isAssistant || (initialData as any).roleType === 'assistant_supervisor'
      );
      const parsedInitialBirth = parseBirthDateParts(initialData.birthDate, initialData.birthMonth);
      const exactInitialAge = calculateExactAge(initialData.birthDate, (initialData as Child).age || 0);
      const initialStage = (initialData as Child).stage || defaultRegularStage;
      const initialAssignments = isServant ? buildInitialAssignments(initialData as Servant) : [];
      setFormData({
        ...initialData,
        age: exactInitialAge,
        birthMonth: initialData.birthDate ? parsedInitialBirth.month : initialData.birthMonth,
        stage: initialStage,
        assignedStage: (initialData as Servant).assignedStage || (initialData as Supervisor).assignedStage || 'في انتظار التعيين',
        supervisedStage:
          (initialData as Supervisor).supervisedStage ||
          (initialData as Servant).assignedStage ||
          defaultRegularStage,
        confessionFather: (initialData as any).confessionFather || '',
        job: (initialData as any).job || '',
        parentRelation: (initialData as Child).parentRelation || 'الأب',
        parent2Name: (initialData as Child).parent2Name || '',
        parent2Relation: (initialData as Child).parent2Relation || 'الأم',
        parent2Phone: (initialData as Child).parent2Phone || '',
        secondaryStages: Array.isArray((initialData as Child).secondaryStages)
          ? [...((initialData as Child).secondaryStages || [])]
          : [],
        assignments: initialAssignments,
        isAssistant: isSupAssistant,
        roleType: isSupAssistant ? 'assistant_supervisor' : 'supervisor'
      });
      setSelectedServantId(initialData.id || '');
    } else {
      setSupervisorSelectionMode('pick_existing');
      setSelectedServantId('');
      const defaultSrvAssignments: ClassAssignment[] = [];
      if (isServant && role !== 'amin_khedma_am' && activeStageName && activeStageName !== 'all' && activeStageName !== 'عامة' && activeStageName !== 'في انتظار التعيين') {
        const stgObj = stagesList.find(s => s.name === activeStageName);
        defaultSrvAssignments.push({
          stageId: stgObj?.id || activeStageName,
          stageName: activeStageName,
          role: 'khadem'
        });
      }
      setFormData({
        name: '',
        stage: defaultRegularStage,
        assignedStage: defaultSrvAssignments[0]?.stageName || 'في انتظار التعيين',
        supervisedStage: defaultRegularStage || assignableStages[0]?.name || '',
        secondaryStages: [],
        assignments: defaultSrvAssignments,
        age: isChild ? 9 : 25,
        birthDate: isChild ? '2017-07-15' : '2000-01-01',
        birthMonth: isChild ? 7 : 1,
        phone: '',
        confessionFather: '',
        job: '',
        parentName: '',
        parentRelation: 'الأب',
        parentPhone: '',
        parent2Name: '',
        parent2Relation: 'الأم',
        parent2Phone: '',
        roleTitle: 'خادم',
        gender: 'boy',
        notes: '',
        isAssistant: false,
        roleType: 'supervisor'
      });
    }
  }, [initialData, isOpen, type, defaultRegularStage]);

  const handleSelectExistingServant = (servantId: string) => {
    setSelectedServantId(servantId);
    if (!servantId) return;

    const found = servants.find(s => s.id === servantId);
    if (found) {
      const isAssistantNow = formData.isAssistant || formData.roleType === 'assistant_supervisor';
      setFormData((prev: any) => ({
        ...prev,
        name: found.name,
        phone: found.phone,
        job: found.job || '',
        confessionFather: found.confessionFather || '',
        birthDate: found.birthDate || '1995-01-01',
        birthMonth: found.birthMonth || 1,
        age: calculateExactAge(found.birthDate || '1995-01-01', 0),
        supervisedStage:
          found.assignedStage && found.assignedStage !== 'في انتظار التعيين'
            ? found.assignedStage
            : prev.supervisedStage,
        assignedStage: found.assignedStage || prev.assignedStage,
        isAssistant: isAssistantNow,
        roleType: isAssistantNow ? 'assistant_supervisor' : 'supervisor',
        notes: found.notes || ''
      }));
    }
  };

  const handleBirthDateChange = (dateStr: string) => {
    const parsed = parseBirthDateParts(dateStr, formData.birthMonth);
    const calculatedAge = dateStr ? calculateExactAge(dateStr, 0) : 0;
    const calculatedMonth = dateStr && parsed.month ? parsed.month : formData.birthMonth;
    setFormData((prev: any) => ({
      ...prev,
      birthDate: dateStr,
      birthMonth: calculatedMonth,
      age: calculatedAge
    }));
  };

  // Structured servant multi-assignment handlers
  const handleAddAssignmentRow = () => {
    const current: ClassAssignment[] = formData.assignments || [];
    const used = new Set(current.map(a => a.stageName));
    const nextStage = assignableStages.find(s => !used.has(s.name));
    if (!nextStage) {
      setFormError('تمت إضافة جميع الفصول والأنشطة المتاحة بالفعل.');
      return;
    }
    setFormError(null);
    setFormData((prev: any) => ({
      ...prev,
      assignments: [
        ...(prev.assignments || []),
        { stageId: nextStage.id, stageName: nextStage.name, role: 'khadem' as ClassAssignmentRole }
      ]
    }));
  };

  const handleUpdateAssignmentRow = (
    idx: number,
    patch: Partial<ClassAssignment>
  ) => {
    setFormData((prev: any) => {
      const next = [...(prev.assignments || [])];
      const existing = next[idx];
      if (!existing) return prev;
      let stageId = patch.stageId ?? existing.stageId;
      let stageName = patch.stageName ?? existing.stageName;
      if (patch.stageName) {
        const matched = stagesList.find(s => s.name === patch.stageName);
        if (matched) stageId = matched.id;
      }
      next[idx] = { ...existing, ...patch, stageId, stageName };
      return { ...prev, assignments: next };
    });
  };

  const handleRemoveAssignmentRow = (idx: number) => {
    setFormData((prev: any) => ({
      ...prev,
      assignments: (prev.assignments || []).filter((_: ClassAssignment, i: number) => i !== idx)
    }));
  };

  // Child optional activities handlers
  const handleAddChildActivity = () => {
    const candidate = selectedActivityToAdd.trim();
    if (!candidate) return;
    if (candidate === formData.stage) return;
    const current: string[] = formData.secondaryStages || [];
    if (current.includes(candidate)) {
      setSelectedActivityToAdd('');
      return;
    }
    setFormData((prev: any) => ({
      ...prev,
      secondaryStages: [...(prev.secondaryStages || []), candidate]
    }));
    setSelectedActivityToAdd('');
  };

  const handleRemoveChildActivity = (stageName: string) => {
    setFormData((prev: any) => ({
      ...prev,
      secondaryStages: (prev.secondaryStages || []).filter((s: string) => s !== stageName)
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isChild && !canModifyChildrenStage) {
      setFormError('صلاحية إضافة أو تعديل أو نقل المخدومين غير مفعلة لهذا الحساب.');
      return;
    }
    if (!formData.name.trim()) {
      setFormError('يرجى تحديد أو إدخال الاسم بالكامل أولاً.');
      return;
    }

    // Mandatory regular class check for children
    if (isChild) {
      if (!formData.stage || !isRegularStageName(formData.stage, stagesList)) {
        setFormError('يجب تسجيل المخدوم في فصل عادي واحد على الأقل قبل الحفظ.');
        return;
      }
    }

    // Validate duplicate assignments for servants
    const cleanAssignments: ClassAssignment[] = isServant
      ? (formData.assignments || []).filter((a: ClassAssignment) => a.stageName)
      : [];
    if (isServant) {
      const seen = new Set<string>();
      for (const a of cleanAssignments) {
        if (seen.has(a.stageName)) {
          setFormError(`لا يمكن تكرار (${a.stageName}) أكثر من مرة لنفس الخادم.`);
          return;
        }
        seen.add(a.stageName);
      }
    }

    setFormError(null);
    const computedAge = formData.birthDate ? calculateExactAge(formData.birthDate, 0) : Number(formData.age || 0);
    const month = formData.birthDate
      ? parseBirthDateParts(formData.birthDate, formData.birthMonth).month
      : formData.birthMonth;

    setIsSubmitting(true);
    try {
      if (isChild) {
        const cleanSecondary = (formData.secondaryStages || []).filter(
          (st: string) => st && st !== formData.stage
        );
        await onSave({
          name: formData.name.trim(),
          stage: formData.stage,
          age: computedAge,
          birthDate: formData.birthDate,
          birthMonth: month,
          phone: (formData.phone || '').trim(),
          confessionFather: (formData.confessionFather || '').trim(),
          parentName: (formData.parentName || '').trim(),
          parentPhone: (formData.parentPhone || '').trim(),
          parent2Name: (formData.parent2Name || '').trim(),
          parent2Phone: (formData.parent2Phone || '').trim(),
          gender: formData.gender,
          secondaryStages: cleanSecondary,
          notes: (formData.notes || '').trim()
        });
      } else if (isServant) {
        const primaryStage = cleanAssignments[0]?.stageName || 'في انتظار التعيين';
        const hasCaptain = cleanAssignments.some(a => a.role === 'amin_fasl');
        const hasFirstMate = cleanAssignments.some(a => a.role === 'mosaed_amin');
        const computedRoleType: Servant['roleType'] = hasCaptain
          ? 'captain'
          : hasFirstMate
          ? 'first_mate'
          : cleanAssignments.length === 0
          ? 'general_dock'
          : 'crew';
        const computedRoleTitle =
          cleanAssignments.length === 0
            ? 'في انتظار التعيين'
            : hasCaptain
            ? `أمين فصل (${cleanAssignments.find(a => a.role === 'amin_fasl')?.stageName || primaryStage})`
            : hasFirstMate
            ? `مساعد أمين فصل (${cleanAssignments.find(a => a.role === 'mosaed_amin')?.stageName || primaryStage})`
            : `خادم (${primaryStage})`;

        await onSave({
          name: formData.name.trim(),
          assignedStage: primaryStage,
          assignedStages: cleanAssignments.slice(1).map(a => a.stageName),
          assignments: cleanAssignments,
          roleType: computedRoleType,
          roleTitle: computedRoleTitle,
          phone: (formData.phone || '').trim(),
          confessionFather: (formData.confessionFather || '').trim(),
          job: (formData.job || '').trim(),
          birthDate: formData.birthDate,
          birthMonth: month,
          notes: (formData.notes || '').trim()
        });
      } else {
        const isAssistant = formData.isAssistant || formData.roleType === 'assistant_supervisor';
        const stage = formData.supervisedStage || formData.assignedStage || 'عامة';
        const leadershipTitle = isAssistant ? `مساعد أمين فصل (${stage})` : `أمين فصل (${stage})`;

        await onSave({
          servantId: supervisorSelectionMode === 'pick_existing' ? selectedServantId : undefined,
          name: formData.name.trim(),
          supervisedStage: stage,
          assignedStage: stage,
          title: leadershipTitle,
          isAssistant,
          roleType: isAssistant ? 'assistant_supervisor' : 'supervisor',
          phone: (formData.phone || '').trim(),
          confessionFather: (formData.confessionFather || '').trim(),
          job: (formData.job || '').trim(),
          birthDate: formData.birthDate,
          birthMonth: month,
          notes: (formData.notes || '').trim()
        });
      }

      onClose();
    } catch (err: any) {
      setFormError(err?.message || 'حدث خطأ أثناء حفظ البيانات. يرجى المحاولة مرة أخرى.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isOpen) return null;

  const selectedServantDetails = servants.find(s => s.id === selectedServantId);
  const availableChildExtras = [
    ...activityStages.filter(s => s.name !== formData.stage && !(formData.secondaryStages || []).includes(s.name)),
    ...regularStages.filter(s => s.name !== formData.stage && !(formData.secondaryStages || []).includes(s.name))
  ];
  const computedLiveAge = formData.birthDate ? calculateExactAge(formData.birthDate, 0) : 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white dark:bg-[#1a0a12] rounded-3xl max-w-2xl w-full shadow-2xl border border-amber-200/80 dark:border-[#3e1423] overflow-hidden animate-in fade-in zoom-in-95 duration-200 my-4 max-h-[90vh] flex flex-col transition-colors duration-200">
        {/* Header */}
        <div className="bg-gradient-to-r from-burgundy-950 via-burgundy-900 to-burgundy-950 p-4 sm:p-5 text-white flex items-center justify-between shrink-0 border-b border-churchgold-400/20">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-churchgold-600 to-amber-500 flex items-center justify-center font-bold text-burgundy-950 shadow-xs">
              {isSupervisor ? <Crown className="w-5 h-5 text-burgundy-950" /> : <User className="w-5 h-5" />}
            </div>
            <div>
              <h3 className="text-base font-black text-amber-50">{getModalTitle()}</h3>
              {isSupervisor && (
                <p className="text-[11px] text-churchgold-300 font-medium">
                  الأمين أو المساعد هو خادم معيّن بدور قيادي داخل فصل أو نشاط
                </p>
              )}
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-white/10 text-amber-200/80 hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form
          onSubmit={handleSubmit}
          className="p-4 sm:p-6 space-y-4 text-xs font-medium text-slate-700 dark:text-stone-300 overflow-y-auto"
        >
          {formError && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-900/50 text-xs font-bold flex items-center justify-between gap-2">
              <span>{formError}</span>
              <button
                type="button"
                onClick={() => setFormError(null)}
                className="text-rose-500 hover:text-rose-700 font-bold shrink-0 cursor-pointer"
              >
                ✕
              </button>
            </div>
          )}

          {/* Supervisor Mode: Select existing servant vs Add new */}
          {isSupervisor && !initialData && (
            <div className="space-y-3 pb-3 border-b border-amber-100 dark:border-[#341121]">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <span className="font-bold text-slate-800 dark:text-stone-200 text-xs">طريقة تعيين القيادة:</span>
                <div className="flex items-center bg-stone-100 dark:bg-[#250d18] p-1 rounded-xl border border-amber-200/80 dark:border-[#4d1d2c]">
                  <button
                    type="button"
                    onClick={() => setSupervisorSelectionMode('pick_existing')}
                    className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      supervisorSelectionMode === 'pick_existing'
                        ? 'bg-amber-500 text-burgundy-950 shadow-xs font-black'
                        : 'text-slate-600 dark:text-stone-400 hover:text-slate-900'
                    }`}
                  >
                    اختيار خادم مسجل
                  </button>
                  <button
                    type="button"
                    onClick={() => setSupervisorSelectionMode('create_new')}
                    className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      supervisorSelectionMode === 'create_new'
                        ? 'bg-amber-500 text-burgundy-950 shadow-xs font-black'
                        : 'text-slate-600 dark:text-stone-400 hover:text-slate-900'
                    }`}
                  >
                    خادم جديد
                  </button>
                </div>
              </div>

              {supervisorSelectionMode === 'pick_existing' && (
                <div className="space-y-2 bg-amber-50/50 dark:bg-[#250c18] p-3 rounded-2xl border border-amber-200/80 dark:border-[#4d1d2c]">
                  <label className="block font-bold text-slate-800 dark:text-stone-200">
                    اختر الخادم المراد تكليفه *
                  </label>
                  <select
                    required
                    value={selectedServantId}
                    onChange={(e) => handleSelectExistingServant(e.target.value)}
                    className="w-full bg-white dark:bg-[#1a0a12] border border-amber-300 dark:border-[#541c30] rounded-xl px-3 py-2 text-xs font-bold text-slate-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-500 cursor-pointer"
                  >
                    <option value="">-- اختر الخادم من كشف الخدام ({servants.length}) --</option>
                    {servants.map(s => (
                      <option key={s.id} value={s.id}>
                        {s.name} • ({s.assignedStage || 'تحت التوزيع'})
                      </option>
                    ))}
                  </select>

                  {selectedServantDetails && (
                    <div className="mt-2 p-2.5 bg-white dark:bg-[#1d0b15] rounded-xl border border-emerald-300/80 dark:border-emerald-800 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-lg bg-emerald-600 text-white font-bold flex items-center justify-center text-xs shrink-0">
                          {selectedServantDetails.name.charAt(0)}
                        </div>
                        <div>
                          <div className="font-extrabold text-xs text-slate-900 dark:text-stone-100">
                            {selectedServantDetails.name}
                          </div>
                          <div className="text-[10px] text-slate-500 dark:text-stone-400">
                            الحالي: {selectedServantDetails.assignedStage || 'تحت التوزيع'}
                          </div>
                        </div>
                      </div>
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 font-bold border border-emerald-200">
                        مسجل ✓
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Leadership Role Type */}
          {isSupervisor && (
            <div className="bg-stone-50 dark:bg-[#240b17] p-3 rounded-2xl border border-amber-200/80 dark:border-[#4d1d2c] space-y-2">
              <label className="block font-bold text-slate-800 dark:text-stone-200 text-xs">
                الصفة القيادية داخل الفصل / النشاط *
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setFormData({ ...formData, isAssistant: false, roleType: 'supervisor' })}
                  className={`flex items-center justify-center gap-2 p-2.5 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                    !formData.isAssistant && formData.roleType !== 'assistant_supervisor'
                      ? 'bg-amber-500 text-burgundy-950 border-amber-600 font-black shadow-xs'
                      : 'bg-white dark:bg-[#1a0a12] text-slate-700 dark:text-stone-300 border-amber-200/80 dark:border-[#4d1d2c]'
                  }`}
                >
                  <span>أمين فصل</span>
                </button>
                <button
                  type="button"
                  onClick={() => setFormData({ ...formData, isAssistant: true, roleType: 'assistant_supervisor' })}
                  className={`flex items-center justify-center gap-2 p-2.5 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                    formData.isAssistant || formData.roleType === 'assistant_supervisor'
                      ? 'bg-blue-600 text-white border-blue-700 font-black shadow-xs'
                      : 'bg-white dark:bg-[#1a0a12] text-slate-700 dark:text-stone-300 border-amber-200/80 dark:border-[#4d1d2c]'
                  }`}
                >
                  <span>مساعد أمين فصل</span>
                </button>
              </div>
            </div>
          )}

          {/* Full Name & Gender */}
          {(!isSupervisor || supervisorSelectionMode === 'create_new' || initialData) && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
              <div className={isChild ? 'sm:col-span-2' : 'sm:col-span-3'}>
                <label className="block font-bold mb-1 text-slate-800 dark:text-stone-200">الاسم بالكامل *</label>
                <input
                  type="text"
                  required
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  placeholder={isChild ? 'مثال: مينا كيرلس شفيق' : 'مثال: أستاذ بيشوي مجدي'}
                  className="w-full bg-stone-50 dark:bg-[#240b17] border border-amber-200/80 dark:border-[#4d1d2c] rounded-xl px-3 py-2.5 text-sm font-semibold text-slate-800 dark:text-stone-100 focus:bg-white dark:focus:bg-[#2c0e1c] focus:outline-none focus:ring-2 focus:ring-burgundy-600/30"
                />
              </div>

              {isChild && (
                <div className="bg-stone-50 dark:bg-[#240b17] border border-amber-200/80 dark:border-[#4d1d2c] rounded-xl px-3 py-2">
                  <label className="block font-bold mb-1 text-slate-800 dark:text-stone-200 text-[11px]">النوع</label>
                  <div className="flex items-center gap-3">
                    <label className="flex items-center gap-1 cursor-pointer font-bold text-slate-800 dark:text-stone-200">
                      <input
                        type="radio"
                        name="gender"
                        value="boy"
                        checked={formData.gender === 'boy'}
                        onChange={() => setFormData({ ...formData, gender: 'boy' })}
                      />
                      <span>ولد</span>
                    </label>
                    <label className="flex items-center gap-1 cursor-pointer font-bold text-slate-800 dark:text-stone-200">
                      <input
                        type="radio"
                        name="gender"
                        value="girl"
                        checked={formData.gender === 'girl'}
                        onChange={() => setFormData({ ...formData, gender: 'girl' })}
                      />
                      <span>بنت</span>
                    </label>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ASSIGNMENT SECTIONS */}
          {isChild && (
            <div className="space-y-3 p-3.5 bg-amber-50/60 dark:bg-[#250d18] rounded-2xl border border-amber-200/80 dark:border-[#4d1d2c]">
              <div>
                <label className="block font-black mb-1 text-slate-900 dark:text-stone-100">
                  الفصل العادي الأساسي * (إلزامي)
                </label>
                {regularStages.length === 0 ? (
                  <p className="text-[11px] font-bold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 p-2 rounded-xl border border-rose-200 dark:border-rose-900">
                    لا توجد فصول عادية مضافة حالياً. يرجى إضافة فصل عادي أولاً من إدارة الخدمات.
                  </p>
                ) : (
                  <select
                    required
                    value={formData.stage}
                    disabled={!canModifyChildrenStage}
                    onChange={(e) => {
                      const next = e.target.value;
                      setFormData((prev: any) => ({
                        ...prev,
                        stage: next,
                        secondaryStages: (prev.secondaryStages || []).filter((st: string) => st !== next)
                      }));
                    }}
                    className="w-full bg-white dark:bg-[#1a0a12] border border-amber-300/90 dark:border-[#4d1d2c] rounded-xl px-3 py-2 text-xs font-bold text-slate-900 dark:text-stone-100 focus:outline-none cursor-pointer disabled:opacity-60"
                  >
                    <option value="">-- اختر الفصل العادي للمخدوم --</option>
                    {regularStages.map(s => (
                      <option key={s.id || s.name} value={s.name}>
                        {s.name} (فصل عادي)
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {/* Optional Activities & Additional Groups */}
              <div className="pt-2 border-t border-amber-200/70 dark:border-[#3e1423] space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-800 dark:text-stone-200 text-xs flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
                    <span>الأنشطة الإضافية (اختياري)</span>
                  </span>
                  <span className="text-[10px] font-bold text-indigo-700 dark:text-indigo-300">
                    {(formData.secondaryStages || []).length} مضافة
                  </span>
                </div>

                {(formData.secondaryStages || []).length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {(formData.secondaryStages || []).map((st: string) => {
                      const matched = stagesList.find(s => s.name === st);
                      const stType = getStageType(matched);
                      return (
                        <span
                          key={st}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[11px] font-bold border ${getStageTypeBadgeClass(stType)}`}
                        >
                          <span>{st}</span>
                          <span className="text-[9px] opacity-75">({getStageTypeLabel(stType)})</span>
                          {canModifyChildrenStage && (
                            <button
                              type="button"
                              onClick={() => handleRemoveChildActivity(st)}
                              className="hover:text-rose-600 cursor-pointer font-black"
                              aria-label={`إزالة ${st}`}
                            >
                              ×
                            </button>
                          )}
                        </span>
                      );
                    })}
                  </div>
                )}

                {canModifyChildrenStage && availableChildExtras.length > 0 && (
                  <div className="flex flex-col sm:flex-row gap-2">
                    <select
                      value={selectedActivityToAdd}
                      onChange={(e) => setSelectedActivityToAdd(e.target.value)}
                      className="flex-1 bg-white dark:bg-[#1a0a12] border border-indigo-200 dark:border-indigo-900/60 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 dark:text-stone-100 focus:outline-none cursor-pointer"
                    >
                      <option value="">-- اختر نشاطاً لإضافته --</option>
                      {activityStages
                        .filter(s => s.name !== formData.stage && !(formData.secondaryStages || []).includes(s.name))
                        .map(s => (
                          <option key={s.id || s.name} value={s.name}>
                            {s.name} (نشاط)
                          </option>
                        ))}
                      {regularStages
                        .filter(s => s.name !== formData.stage && !(formData.secondaryStages || []).includes(s.name))
                        .map(s => (
                          <option key={s.id || s.name} value={s.name}>
                            {s.name} (فصل إضافي)
                          </option>
                        ))}
                    </select>
                    <button
                      type="button"
                      onClick={handleAddChildActivity}
                      disabled={!selectedActivityToAdd}
                      className="px-3.5 py-2 rounded-xl bg-indigo-700 hover:bg-indigo-800 disabled:opacity-40 text-white text-xs font-black flex items-center justify-center gap-1 cursor-pointer shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>+ إضافة نشاط</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Servant Structured Multi-Assignment Editor */}
          {isServant && (
            <div className="p-3.5 bg-emerald-50/50 dark:bg-[#112219] rounded-2xl border border-emerald-200/80 dark:border-[#1f4432] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <label className="block font-black text-slate-900 dark:text-stone-100 text-xs">
                    تسكين الخادم (الفصول والأنشطة)
                  </label>
                  <p className="text-[11px] text-slate-600 dark:text-stone-400">
                    يمكن ترك القائمة فارغة لحفظ الخادم (تحت التوزيع)، أو تسكينه في فصل و/أو نشاط أو أكثر
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleAddAssignmentRow}
                  className="px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-black flex items-center gap-1 cursor-pointer shadow-xs shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>+ إضافة فصل / نشاط آخر</span>
                </button>
              </div>

              {(formData.assignments || []).length === 0 ? (
                <div className="p-3 rounded-xl bg-white/80 dark:bg-[#1a0a12] border border-dashed border-amber-300 dark:border-[#5a3a18] text-center space-y-1">
                  <span className="inline-block px-2.5 py-0.5 rounded-full text-[11px] font-black bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-300">
                    تحت التوزيع
                  </span>
                  <p className="text-[11px] text-slate-500 dark:text-stone-400">
                    الخادم غير مسكّن في أي فصل أو نشاط حالياً. اضغط «+ إضافة فصل / نشاط آخر» للتسكين.
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {(formData.assignments || []).map((asgn: ClassAssignment, idx: number) => {
                    const matchedStage = stagesList.find(s => s.name === asgn.stageName);
                    const stgType = getStageType(matchedStage);
                    return (
                      <div
                        key={idx}
                        className="p-2.5 rounded-xl bg-white dark:bg-[#1a0a12] border border-emerald-200/80 dark:border-[#274b38] flex flex-col sm:flex-row sm:items-center gap-2"
                      >
                        <div className="flex-1 flex items-center gap-2">
                          <select
                            value={asgn.stageName}
                            onChange={(e) => handleUpdateAssignmentRow(idx, { stageName: e.target.value })}
                            className="flex-1 bg-stone-50 dark:bg-[#240b17] border border-stone-300 dark:border-[#4d1d2c] rounded-lg px-2.5 py-2 text-xs font-bold text-slate-900 dark:text-stone-100 focus:outline-none cursor-pointer"
                          >
                            {assignableStages.map(st => (
                              <option key={st.id || st.name} value={st.name}>
                                {st.name} ({getStageTypeLabel(getStageType(st))})
                              </option>
                            ))}
                          </select>
                          <span className={`px-2 py-0.5 rounded-md text-[10px] font-black border shrink-0 ${getStageTypeBadgeClass(stgType)}`}>
                            {getStageTypeLabel(stgType)}
                          </span>
                        </div>

                        <div className="flex items-center gap-2">
                          <select
                            value={asgn.role}
                            onChange={(e) =>
                              handleUpdateAssignmentRow(idx, { role: e.target.value as ClassAssignmentRole })
                            }
                            className="flex-1 sm:w-36 bg-stone-50 dark:bg-[#240b17] border border-stone-300 dark:border-[#4d1d2c] rounded-lg px-2.5 py-2 text-xs font-bold text-slate-900 dark:text-stone-100 focus:outline-none cursor-pointer"
                          >
                            <option value="khadem">خادم</option>
                            <option value="mosaed_amin">مساعد أمين فصل</option>
                            <option value="amin_fasl">أمين فصل</option>
                          </select>

                          <button
                            type="button"
                            onClick={() => handleRemoveAssignmentRow(idx)}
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
            </div>
          )}

          {/* Supervisor Stage Selector */}
          {isSupervisor && (
            <div>
              <label className="block font-bold mb-1 text-slate-800 dark:text-stone-200">
                الفصل أو النشاط المسؤول عنه *
              </label>
              <select
                required
                value={formData.supervisedStage}
                onChange={(e) =>
                  setFormData({ ...formData, supervisedStage: e.target.value, assignedStage: e.target.value })
                }
                className="w-full bg-stone-50 dark:bg-[#240b17] border border-amber-200/80 dark:border-[#4d1d2c] rounded-xl px-3 py-2 text-xs font-bold text-slate-800 dark:text-stone-200 focus:outline-none cursor-pointer"
              >
                <option value="">-- اختر الفصل أو النشاط --</option>
                {assignableStages.map(s => (
                  <option key={s.id || s.name} value={s.name}>
                    {s.name} ({getStageTypeLabel(getStageType(s))})
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* SHARED FIELDS: Phone, Confession Father, Job (servants/supervisors only) */}
          {(!isSupervisor || supervisorSelectionMode === 'create_new' || initialData) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-bold mb-1 text-slate-800 dark:text-stone-200">
                  رقم الهاتف / الواتساب {isChild ? '(اختياري)' : '*'}
                </label>
                <input
                  type="tel"
                  required={!isChild}
                  value={formData.phone}
                  onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                  placeholder="012xxxxxxxx"
                  dir="ltr"
                  className="w-full bg-stone-50 dark:bg-[#240b17] border border-amber-200/80 dark:border-[#4d1d2c] rounded-xl px-3 py-2 font-mono font-bold text-slate-800 dark:text-stone-100 focus:bg-white dark:focus:bg-[#2c0e1c] focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-bold mb-1 text-slate-800 dark:text-stone-200 flex items-center gap-1">
                  <HeartHandshake className="w-3.5 h-3.5 text-churchgold-600" />
                  <span>أب الاعتراف (اختياري)</span>
                </label>
                <input
                  type="text"
                  value={formData.confessionFather || ''}
                  onChange={(e) => setFormData({ ...formData, confessionFather: e.target.value })}
                  placeholder="مثال: أبونا يوحنا..."
                  className="w-full bg-stone-50 dark:bg-[#240b17] border border-amber-200/80 dark:border-[#4d1d2c] rounded-xl px-3 py-2 text-xs font-bold text-slate-800 dark:text-stone-100 focus:bg-white dark:focus:bg-[#2c0e1c] focus:outline-none"
                />
              </div>

              {/* Job / Work — Strictly for Servants & Supervisors ONLY */}
              {!isChild && (
                <div className="sm:col-span-2">
                  <label className="block font-bold mb-1 text-slate-800 dark:text-stone-200 flex items-center gap-1">
                    <Briefcase className="w-3.5 h-3.5 text-churchgold-600" />
                    <span>الوظيفة / العمل (اختياري)</span>
                  </label>
                  <input
                    type="text"
                    value={formData.job || ''}
                    onChange={(e) => setFormData({ ...formData, job: e.target.value })}
                    placeholder="مثال: مهندس، طبيب، طالب جامعي، محاسب..."
                    className="w-full bg-stone-50 dark:bg-[#240b17] border border-amber-200/80 dark:border-[#4d1d2c] rounded-xl px-3 py-2 text-xs font-bold text-slate-800 dark:text-stone-100 focus:bg-white dark:focus:bg-[#2c0e1c] focus:outline-none"
                  />
                </div>
              )}
            </div>
          )}

          {/* Birth Date Section (with Auto-Calculated Read-Only Age) */}
          {(!isSupervisor || supervisorSelectionMode === 'create_new' || initialData) && (
            <div className="bg-stone-50 dark:bg-[#240b17] p-3 rounded-2xl border border-amber-200/80 dark:border-[#4d1d2c] space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="font-bold text-slate-800 dark:text-stone-200 flex items-center gap-1.5 text-xs">
                  <Calendar className="w-4 h-4 text-churchgold-600 dark:text-churchgold-400" />
                  <span>تاريخ الميلاد *</span>
                </label>
                {formData.birthDate && (
                  <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-100 dark:bg-[#341121] text-amber-900 dark:text-churchgold-300 border border-amber-200 dark:border-[#4d1d2c] tabular-nums">
                    السن المحسوب تلقائياً: {computedLiveAge} سنة
                  </span>
                )}
              </div>

              <input
                type="date"
                required
                value={formData.birthDate}
                onChange={(e) => handleBirthDateChange(e.target.value)}
                className="w-full bg-white dark:bg-[#1d0913] border border-amber-200/80 dark:border-[#4d1d2c] rounded-xl px-3 py-2 text-xs font-bold text-slate-800 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-burgundy-600/30"
              />
            </div>
          )}

          {/* Child-Only Guardian Fields */}
          {isChild && (
            <div className="space-y-3 pt-2 border-t border-amber-100 dark:border-[#341121]">
              <div className="p-3.5 bg-amber-50/70 dark:bg-[#240b17] rounded-2xl border border-amber-200/90 dark:border-[#4d1d2c] space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-black text-xs text-burgundy-950 dark:text-churchgold-200 flex items-center gap-1.5">
                    <User className="w-4 h-4 text-churchgold-600" />
                    <span>بيانات ولي الأمر الأساسي *</span>
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 dark:text-stone-300 mb-1">
                      اسم ولي الأمر الأساسي *
                    </label>
                    <input
                      type="text"
                      required
                      value={formData.parentName}
                      onChange={(e) => setFormData({ ...formData, parentName: e.target.value })}
                      placeholder="مثال: كيرلس شفيق ميخائيل"
                      className="w-full bg-white dark:bg-[#1d0913] border border-amber-200/80 dark:border-[#4d1d2c] rounded-xl px-3 py-2 text-xs font-bold text-slate-900 dark:text-stone-100 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 dark:text-stone-300 mb-1">
                      تليفون ولي الأمر الأساسي *
                    </label>
                    <input
                      type="tel"
                      required
                      dir="ltr"
                      value={formData.parentPhone}
                      onChange={(e) => setFormData({ ...formData, parentPhone: e.target.value })}
                      placeholder="01xxxxxxxxx"
                      className="w-full bg-white dark:bg-[#1d0913] border border-amber-200/80 dark:border-[#4d1d2c] rounded-xl px-3 py-2 text-xs font-mono font-black text-slate-900 dark:text-stone-100 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <div className="p-3.5 bg-stone-50 dark:bg-[#200a15] rounded-2xl border border-stone-200 dark:border-[#381120] space-y-2.5">
                <span className="font-black text-xs text-slate-900 dark:text-stone-100 flex items-center gap-1.5">
                  <Users className="w-4 h-4 text-stone-500 dark:text-stone-400" />
                  <span>ولي أمر إضافي (اختياري)</span>
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    value={formData.parent2Name || ''}
                    onChange={(e) => setFormData({ ...formData, parent2Name: e.target.value })}
                    placeholder="اسم ولي الأمر الآخر"
                    className="w-full bg-white dark:bg-[#1d0913] border border-stone-200 dark:border-[#381120] rounded-xl px-3 py-2 text-xs font-bold text-slate-900 dark:text-stone-100 focus:outline-none"
                  />
                  <input
                    type="tel"
                    dir="ltr"
                    value={formData.parent2Phone || ''}
                    onChange={(e) => setFormData({ ...formData, parent2Phone: e.target.value })}
                    placeholder="01xxxxxxxxx"
                    className="w-full bg-white dark:bg-[#1d0913] border border-stone-200 dark:border-[#381120] rounded-xl px-3 py-2 text-xs font-mono font-black text-slate-900 dark:text-stone-100 focus:outline-none"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Notes (Shared Optional) */}
          <div>
            <label className="block font-bold mb-1 text-slate-800 dark:text-stone-200">ملاحظات (اختياري)</label>
            <textarea
              rows={2}
              value={formData.notes || ''}
              onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
              placeholder="أي ملاحظات إضافية..."
              className="w-full bg-stone-50 dark:bg-[#240b17] border border-amber-200/80 dark:border-[#4d1d2c] rounded-xl px-3 py-2 text-slate-800 dark:text-stone-100 focus:bg-white dark:focus:bg-[#2c0e1c] focus:outline-none focus:ring-2 focus:ring-burgundy-600/30"
            />
          </div>

          {/* Footer Actions */}
          <div className="pt-3 flex items-center justify-end gap-2 border-t border-amber-100 dark:border-[#341121]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-stone-100 dark:bg-[#250d18] hover:bg-stone-200 dark:hover:bg-[#341121] text-slate-700 dark:text-stone-300 font-bold transition-colors cursor-pointer border border-amber-200/60 dark:border-[#4d1d2c]"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={isSubmitting || (isChild && !canModifyChildrenStage)}
              className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-churchgold-600 to-amber-600 hover:from-churchgold-700 hover:to-amber-700 text-burgundy-950 font-black shadow-md transition-all cursor-pointer border border-churchgold-400/40 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isSubmitting ? 'جاري الحفظ...' : isSupervisor ? 'تأكيد التكليف القيادي' : 'حفظ البيانات'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
