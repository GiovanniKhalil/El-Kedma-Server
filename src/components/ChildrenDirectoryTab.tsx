import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { Child } from '../types';
import { MONTHS, AREAS } from '../data/mockData';
import { 
  Search, Filter, Plus, Phone, MessageCircle, User, 
  MapPin, Calendar, Cake, Edit3, Trash2, Download, 
  Printer, X, ChevronDown, CheckCircle2, ShieldCheck, BarChart2, 
  SlidersHorizontal, ArrowUpRight, Upload, FileSpreadsheet, FileText, Check, AlertCircle, Sparkles,
  Table, LayoutGrid
} from 'lucide-react';
import { PersonAttendanceModal } from './PersonAttendanceModal';
import { PersonDetailsModal } from './PersonDetailsModal';
import { DirectoryExportModal } from './DirectoryExportModal';
import { SmartImportWizardModal } from './SmartImportWizardModal';
import { getStageBadgeClass } from '../utils/themeColors';
import { calculateExactAge } from '../utils/ageUtils';
import { UNASSIGNED_STAGE_VALUE } from '../utils/excelService';
import { getWhatsAppHref } from '../utils/phoneHelper';
import {
  computePersonAttendanceStats,
  getAttendanceBadgeClass,
  getStageType,
  getStageTypeByName,
  getStageTypeBadgeClass,
  getStageTypeLabel
} from '../utils/stageUtils';

type FilterCriterion = 'all' | 'stage' | 'area' | 'birthMonth' | 'age';

export const ChildrenDirectoryTab: React.FC<{
  onAddChild: () => void;
  onEditChild: (child: Child) => void;
  onViewChild: (child: Child) => void;
}> = ({ onAddChild, onEditChild, onViewChild }) => {
  const { 
    children, attendance, deleteChild, filters, setFilters, 
    resetFilters, role, currentUser, selectedStageScope, activeStageName, stagesList, promoteAllStages 
  } = useApp();
  const [viewingAttendanceChild, setViewingAttendanceChild] = useState<Child | null>(null);
  const [selectedDetailsChild, setSelectedDetailsChild] = useState<Child | null>(null);
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
  const [activeCriterion, setActiveCriterion] = useState<FilterCriterion>('all');
  const [promoteSuccessNotice, setPromoteSuccessNotice] = useState<string | null>(null);
  const [showPrintModal, setShowPrintModal] = useState(false);
  const [childToDelete, setChildToDelete] = useState<Child | null>(null);
  const [showPromoteConfirm, setShowPromoteConfirm] = useState(false);

  // Smart Import & Merge Wizard State
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [importSuccessMsg, setImportSuccessMsg] = useState<string | null>(null);

  const canModifyChildren = !(currentUser?.isAdminAssistant && currentUser?.canAssignMakhdomeen === false);

  const userStages = Array.from(new Set([
    currentUser?.assignedStage,
    ...(currentUser?.assignedStages || []),
    ...(currentUser?.assignments || []).map(a => a.stageName)
  ].filter(Boolean))) as string[];

  const effectiveStage = role === 'amin_khedma_am' 
    ? filters.stageFilter 
    : (filters.stageFilter !== 'all'
        ? filters.stageFilter
        : (activeStageName && activeStageName !== 'all'
            ? activeStageName
            : (currentUser?.assignedStage || selectedStageScope)));

  // Search and Filter Logic
  const filteredChildren = children.filter(child => {
    const query = filters.searchQuery.toLowerCase().trim();
    const matchesSearch = !query || 
      child.name.toLowerCase().includes(query) ||
      (child.phone && child.phone.includes(query)) ||
      (child.parentPhone && child.parentPhone.includes(query)) ||
      (child.parentName && child.parentName.toLowerCase().includes(query)) ||
      (child.parent2Phone && child.parent2Phone.includes(query)) ||
      (child.parent2Name && child.parent2Name.toLowerCase().includes(query)) ||
      (child.birthDate && child.birthDate.includes(query));

    const matchesStage = effectiveStage === 'all' 
      ? (role === 'amin_khedma_am' || userStages.length === 0
          ? true 
          : (userStages.includes(child.stage) || (child.secondaryStages && child.secondaryStages.some(s => userStages.includes(s)))))
      : (child.stage === effectiveStage || (child.secondaryStages && child.secondaryStages.includes(effectiveStage)));
    const matchesBirthMonth = filters.birthMonthFilter === 'all' || child.birthMonth === Number(filters.birthMonthFilter);
    const childExactAge = calculateExactAge(child.birthDate, child.age);
    const matchesAge = filters.ageFilter === 'all' || childExactAge === Number(filters.ageFilter);

    return matchesSearch && matchesStage && matchesBirthMonth && matchesAge;
  });

  // Count active filters (excluding default 'all' and blank search)
  const activeFiltersCount = [
    filters.stageFilter !== 'all',
    filters.birthMonthFilter !== 'all',
    filters.ageFilter !== 'all',
    Boolean(filters.searchQuery.trim())
  ].filter(Boolean).length;

  // Open unified Export / Print Directory Modal
  const handleOpenExportModal = () => {
    setShowPrintModal(true);
  };

  const openImportModal = () => {
    setIsImportModalOpen(true);
  };

  const currentMonthNum = new Date().getMonth() + 1;

  return (
    <div className="space-y-3 sm:space-y-4">
      
      {/* Directory Title & Quick Controls Header - Compact */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 bg-white dark:bg-[#1a0a12] p-3 sm:p-4 rounded-2xl border border-amber-200/80 dark:border-[#3e1423] shadow-2xs">
        <div className="flex items-center justify-between lg:justify-start gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-stone-100">كشف الأولاد</h2>
            <span className="px-2 py-0.5 rounded-full bg-burgundy-100 dark:bg-burgundy-950/70 text-burgundy-900 dark:text-churchgold-300 text-xs font-bold border border-burgundy-200 dark:border-burgundy-800 whitespace-nowrap">
              {filteredChildren.length} مخدوم
            </span>
          </div>
        </div>

        {/* Unified Action Buttons Order: Add | Import Excel | Export Excel | Print PDF | Promote Stages */}
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          {canModifyChildren && (
            <button
              onClick={onAddChild}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-burgundy-700 to-burgundy-800 hover:from-burgundy-800 hover:to-burgundy-900 text-white text-xs font-bold transition-all shadow-xs border border-churchgold-400/30 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 text-churchgold-300 shrink-0" />
              <span>إضافة مخدوم جديد</span>
            </button>
          )}

          {canModifyChildren && (
            <button
              onClick={openImportModal}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-[#28131d] hover:bg-amber-100 dark:hover:bg-[#381a28] text-amber-900 dark:text-churchgold-300 text-xs font-bold transition-colors border border-amber-300/80 dark:border-[#541e33] cursor-pointer whitespace-nowrap"
              title="استيراد ودمج كشف أولاد من ملف Excel أو تحميل النموذج"
            >
              <Upload className="w-3.5 h-3.5 text-amber-700 dark:text-churchgold-400 shrink-0" />
              <span>استيراد Excel</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleOpenExportModal}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#7A1523] hover:bg-[#5f101b] text-white text-xs font-bold transition-colors border border-[#D4AF37]/50 shadow-2xs cursor-pointer whitespace-nowrap shrink-0"
            title="تصدير أو طباعة كشف الأولاد (Excel / PDF)"
          >
            <Download className="w-3.5 h-3.5 text-[#f2d485] shrink-0" />
            <span>تصدير / طباعة</span>
          </button>

          {role === 'amin_khedma_am' && canModifyChildren && (
            <button
              onClick={() => setShowPromoteConfirm(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 text-emerald-800 dark:text-emerald-300 text-xs font-bold border border-emerald-300 dark:border-emerald-800 transition-colors cursor-pointer whitespace-nowrap"
              title="تصعيد وترحيل كافة المراحل للعام الدراسي الجديد"
            >
              <ArrowUpRight className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>تصعيد المراحل</span>
            </button>
          )}
        </div>
      </div>

      {promoteSuccessNotice && (
        <div className="p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200 text-xs font-bold flex items-center gap-2 animate-in fade-in">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{promoteSuccessNotice}</span>
        </div>
      )}

      {/* Unified Compact Search & Smart Filter Bar */}
      <div className="bg-white dark:bg-[#1a0a12] p-2.5 sm:p-3.5 rounded-2xl border border-amber-200/80 dark:border-[#3e1423] shadow-2xs space-y-2.5 transition-colors">
        
        {/* Main Row: Search Input + Filter Selector + Advanced Toggle */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          
          {/* Search Box */}
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-churchgold-600 dark:text-churchgold-400 absolute right-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={filters.searchQuery}
              onChange={(e) => setFilters(prev => ({ ...prev, searchQuery: e.target.value }))}
              placeholder="ابحث بالاسم، التليفون، المنطقة، أو ولي الأمر..."
              className="w-full pl-7 pr-9 py-2 bg-stone-50 dark:bg-[#240b17] border border-amber-200/80 dark:border-[#4d1d2c] rounded-xl text-xs font-semibold text-slate-800 dark:text-stone-100 placeholder:text-slate-400 dark:placeholder:text-stone-500 focus:bg-white dark:focus:bg-[#2c0e1c] focus:outline-none focus:ring-2 focus:ring-burgundy-600/30"
            />
            {filters.searchQuery && (
              <button
                onClick={() => setFilters(prev => ({ ...prev, searchQuery: '' }))}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 p-0.5 rounded-full text-slate-400 hover:text-slate-600 dark:hover:text-stone-200"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Quick Single Filter Selector & Value */}
          <div className="flex items-center gap-1.5">
            {/* Filter Criterion Selector */}
            <div className="flex items-center gap-1 bg-stone-50 dark:bg-[#240b17] border border-amber-200/80 dark:border-[#4d1d2c] rounded-xl px-2 py-1.5 shrink-0">
              <Filter className="w-3.5 h-3.5 text-churchgold-600 dark:text-churchgold-400 shrink-0" />
              <select
                value={activeCriterion}
                onChange={(e) => setActiveCriterion(e.target.value as FilterCriterion)}
                className="bg-transparent text-xs font-bold text-slate-800 dark:text-stone-200 focus:outline-none cursor-pointer"
                title="اختر طريقة الفلترة"
              >
                <option value="all">فلتر: عام</option>
                {(role === 'amin_khedma_am' || userStages.length > 1) && <option value="stage">المرحلة</option>}
                <option value="birthMonth">شهر الميلاد</option>
                <option value="age">السن</option>
              </select>
            </div>

            {/* Inline Criterion Value Selector when chosen */}
            {activeCriterion === 'stage' && (role === 'amin_khedma_am' || userStages.length > 1) && (
              <select
                value={filters.stageFilter}
                onChange={(e) => setFilters(prev => ({ ...prev, stageFilter: e.target.value }))}
                className="bg-amber-50 dark:bg-[#2e0f1d] border border-burgundy-300 dark:border-[#521c32] rounded-xl px-2 py-1.5 text-xs font-bold text-slate-800 dark:text-stone-200 focus:outline-none animate-in fade-in"
              >
                <option value="all">{role === 'amin_khedma_am' ? 'جميع المراحل' : 'جميع مراحلي'}</option>
                {(role === 'amin_khedma_am' ? stagesList.map(s => s.name) : userStages).map(stgName => (
                  <option key={stgName} value={stgName}>
                    {stgName} ({getStageTypeLabel(getStageTypeByName(stgName, stagesList))})
                  </option>
                ))}
              </select>
            )}

            {activeCriterion === 'birthMonth' && (
              <select
                value={filters.birthMonthFilter}
                onChange={(e) => setFilters(prev => ({ ...prev, birthMonthFilter: e.target.value }))}
                className="bg-amber-50 dark:bg-[#2e0f1d] border border-burgundy-300 dark:border-[#521c32] rounded-xl px-2 py-1.5 text-xs font-bold text-slate-800 dark:text-stone-200 focus:outline-none animate-in fade-in"
              >
                <option value="all">جميع الشهور</option>
                {MONTHS.map(m => (
                  <option key={m.value} value={m.value}>
                    {m.label} {m.value === currentMonthNum ? '🎂' : ''}
                  </option>
                ))}
              </select>
            )}

            {activeCriterion === 'age' && (
              <select
                value={filters.ageFilter}
                onChange={(e) => setFilters(prev => ({ ...prev, ageFilter: e.target.value }))}
                className="bg-amber-50 dark:bg-[#2e0f1d] border border-burgundy-300 dark:border-[#521c32] rounded-xl px-2 py-1.5 text-xs font-bold text-slate-800 dark:text-stone-200 focus:outline-none animate-in fade-in"
              >
                <option value="all">جميع الأعمار</option>
                {Array.from({ length: 15 }, (_, i) => i + 4).map(age => (
                  <option key={age} value={age}>{age} سنوات</option>
                ))}
              </select>
            )}

            {/* Toggle Full Multi-Filters */}
            <button
              onClick={() => setShowAdvancedFilters(!showAdvancedFilters)}
              className={`p-1.5 rounded-xl border text-xs font-bold flex items-center gap-1 transition-all cursor-pointer ${
                showAdvancedFilters || activeFiltersCount > 0
                  ? 'bg-burgundy-100 dark:bg-[#331120] text-burgundy-900 dark:text-churchgold-300 border-burgundy-300 dark:border-[#4d1f2e]'
                  : 'bg-stone-50 dark:bg-[#240b17] text-slate-600 dark:text-stone-400 border-amber-200/80 dark:border-[#4d1d2c]'
              }`}
              title="تخصيص الفلاتر المتقدمة"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              {activeFiltersCount > 0 && (
                <span className="w-4 h-4 rounded-full bg-burgundy-800 text-white text-[9px] font-black flex items-center justify-center">
                  {activeFiltersCount}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Collapsible Multi-Filter Panel (When user specifically wants all filters active) */}
        {showAdvancedFilters && (
          <div className="pt-2 border-t border-amber-100 dark:border-[#2f101b] grid grid-cols-2 sm:grid-cols-4 gap-2 animate-in fade-in">
            {role === 'amin_khedma_am' && (
              <div>
                <label className="block text-[10px] font-bold text-slate-500 dark:text-stone-400 mb-0.5">المرحلة</label>
                <select
                  value={filters.stageFilter}
                  onChange={(e) => setFilters(prev => ({ ...prev, stageFilter: e.target.value }))}
                  className="w-full bg-stone-50 dark:bg-[#240b17] border border-amber-200/80 dark:border-[#4d1d2c] rounded-lg px-2 py-1 text-[11px] font-bold text-slate-800 dark:text-stone-200"
                >
                  <option value="all">الكل</option>
                  {stagesList.map(s => (
                    <option key={s.id || s.name} value={s.name}>
                      {s.name} ({getStageTypeLabel(getStageType(s))})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-[10px] font-bold text-slate-500 dark:text-stone-400 mb-0.5">شهر الميلاد</label>
              <select
                value={filters.birthMonthFilter}
                onChange={(e) => setFilters(prev => ({ ...prev, birthMonthFilter: e.target.value }))}
                className="w-full bg-stone-50 dark:bg-[#240b17] border border-amber-200/80 dark:border-[#4d1d2c] rounded-lg px-2 py-1 text-[11px] font-bold text-slate-800 dark:text-stone-200"
              >
                <option value="all">الكل</option>
                {MONTHS.map(m => (
                  <option key={m.value} value={m.value}>{m.label}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-bold text-slate-500 dark:text-stone-400 mb-0.5">السن</label>
              <select
                value={filters.ageFilter}
                onChange={(e) => setFilters(prev => ({ ...prev, ageFilter: e.target.value }))}
                className="w-full bg-stone-50 dark:bg-[#240b17] border border-amber-200/80 dark:border-[#4d1d2c] rounded-lg px-2 py-1 text-[11px] font-bold text-slate-800 dark:text-stone-200"
              >
                <option value="all">الكل</option>
                {Array.from({ length: 15 }, (_, i) => i + 4).map(age => (
                  <option key={age} value={age}>{age} سنين</option>
                ))}
              </select>
            </div>
          </div>
        )}

        {/* Clear Filters Indicator */}
        {activeFiltersCount > 0 && (
          <div className="flex items-center justify-between text-[11px] pt-1 border-t border-amber-100/60 dark:border-[#33111d]">
            <span className="text-slate-500 dark:text-stone-400 font-bold">
              مطابق: {filteredChildren.length} من {children.length}
            </span>
            <button
              onClick={() => {
                resetFilters();
                setActiveCriterion('all');
              }}
              className="text-burgundy-700 dark:text-churchgold-300 hover:underline font-black cursor-pointer"
            >
              إلغاء التصفية ✕
            </button>
          </div>
        )}

      </div>

      {/* UNIFIED RESPONSIVE CARDS VIEW - Focused on Stages & Direct Contact Info */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {filteredChildren.length === 0 ? (
          <div className="col-span-full p-8 text-center bg-white dark:bg-[#1a0a12] rounded-2xl border border-amber-200/80 dark:border-[#3e1423]">
            <User className="w-8 h-8 mx-auto mb-2 text-stone-300 dark:text-stone-600" />
            <p className="text-xs font-bold text-slate-700 dark:text-stone-300">لا يوجد أولاد مطابقين للبحث</p>
          </div>
        ) : (
          filteredChildren.map(child => {
            const hasMultipleStages = child.secondaryStages && child.secondaryStages.length > 0;
            const { rate: attendanceRate } = computePersonAttendanceStats(attendance, 'child', child.id);
            const primaryType = getStageTypeByName(child.stage, stagesList);

            return (
              <div
                key={child.id}
                className="bg-white dark:bg-[#1a0a12] p-3.5 sm:p-4 rounded-2xl border border-amber-200/80 dark:border-[#381422] hover:border-amber-400 dark:hover:border-[#521c32] shadow-2xs hover:shadow-xs transition-all space-y-3"
              >
                {/* 1. Structured 3-Row Vertical Card Content (Zero name truncation) */}
                <div className="flex flex-col gap-2 w-full min-w-0">
                  {/* Row 1: Full Name (full width, never truncated) */}
                  <div className="flex items-center gap-2.5 w-full min-w-0">
                    <div className={`w-9 h-9 rounded-xl flex items-center justify-center font-black text-white text-sm shrink-0 shadow-xs ${
                      child.gender === 'boy' 
                        ? 'bg-gradient-to-tr from-sky-700 to-sky-500' 
                        : 'bg-gradient-to-tr from-pink-600 to-rose-400'
                    }`}>
                      {child.name.charAt(0)}
                    </div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-stone-100 leading-snug break-words flex-1 min-w-0">
                      {child.name}
                    </h3>
                  </div>

                  {/* Row 2: Primary Stage (+ optional secondary activities) */}
                  <div className="flex flex-wrap items-center gap-1.5 w-full">
                    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-lg border text-xs font-bold leading-snug ${getStageBadgeClass(child.stage)}`}>
                      {child.stage} ({getStageTypeLabel(primaryType)})
                    </span>
                    {hasMultipleStages && child.secondaryStages!.map(st => {
                      const stType = getStageTypeByName(st, stagesList);
                      return (
                        <span
                          key={st}
                          className={`inline-flex items-center px-2 py-0.5 rounded-lg text-[11px] font-bold border ${getStageTypeBadgeClass(stType)}`}
                        >
                          +{st} ({getStageTypeLabel(stType)})
                        </span>
                      );
                    })}
                  </div>

                  {/* Row 3: Concise Details (age, gender, phone & attendance rate) */}
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-bold text-slate-600 dark:text-stone-300 tabular-nums w-full">
                    <span className="whitespace-nowrap">
                      {calculateExactAge(child.birthDate, child.age)} سنة • {child.gender === 'boy' ? 'ولد' : 'بنت'}
                    </span>
                    {(child.parentPhone || child.phone) && (
                      <span className="font-mono font-bold text-slate-700 dark:text-stone-200 whitespace-nowrap" dir="ltr">
                        {child.parentPhone || child.phone}
                      </span>
                    )}
                    <span className={`px-2 py-0.5 rounded-md text-[11px] font-black border whitespace-nowrap ${getAttendanceBadgeClass(attendanceRate)}`}>
                      حضور: {attendanceRate !== null ? `${attendanceRate}%` : '—'}
                    </span>
                  </div>
                </div>

                {/* 2. Essential Contact Box: Direct Phone Numbers & Quick Actions */}
                <div className="bg-amber-50/70 dark:bg-[#220c17] p-3 rounded-xl border border-amber-200 dark:border-[#381422] space-y-2.5">
                  {/* Primary Parent Phone */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs text-slate-700 dark:text-stone-300 font-bold">
                        ولي الأمر الأساسي: <span className="text-slate-950 dark:text-stone-100 font-black">{child.parentName || 'ولي الأمر'}</span>
                      </div>
                      {child.parentPhone ? (
                        <div className="font-mono font-black text-xs sm:text-sm text-slate-950 dark:text-white mt-0.5" dir="ltr">
                          {child.parentPhone}
                        </div>
                      ) : (
                        <div className="text-xs text-stone-500 italic mt-0.5">لا يوجد رقم مسجل</div>
                      )}
                    </div>

                    {child.parentPhone && (
                      <div className="flex items-center gap-2 shrink-0">
                        <a
                          href={`tel:${child.parentPhone}`}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-2xs transition-colors"
                          title="اتصال بولي الأمر الأساسي"
                        >
                          <Phone className="w-3.5 h-3.5" />
                          <span>اتصال</span>
                        </a>
                        <a
                          href={getWhatsAppHref(child.parentPhone) || '#'}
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

                  {/* Secondary Parent Phone (ولي أمر آخر إن وجد) */}
                  {(child.parent2Name || child.parent2Phone) && (
                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-amber-200/60 dark:border-[#33111e]">
                      <div className="min-w-0">
                        <div className="text-xs text-slate-700 dark:text-stone-300 font-bold">
                          ولي أمر آخر: <span className="text-slate-950 dark:text-stone-100 font-black">{child.parent2Name || 'ولي أمر إضافي'}</span>
                        </div>
                        {child.parent2Phone ? (
                          <div className="font-mono font-black text-xs sm:text-sm text-slate-950 dark:text-white mt-0.5" dir="ltr">
                            {child.parent2Phone}
                          </div>
                        ) : (
                          <div className="text-xs text-stone-500 italic mt-0.5">لا يوجد رقم مسجل</div>
                        )}
                      </div>

                      {child.parent2Phone && (
                        <div className="flex items-center gap-2 shrink-0">
                          <a
                            href={`tel:${child.parent2Phone}`}
                            className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1 shadow-2xs transition-colors"
                            title="اتصال بولي الأمر الآخر"
                          >
                            <Phone className="w-3.5 h-3.5" />
                            <span>اتصال</span>
                          </a>
                          <a
                            href={getWhatsAppHref(child.parent2Phone) || '#'}
                            target="_blank"
                            rel="noreferrer"
                            className="px-2.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-bold flex items-center gap-1 shadow-2xs transition-colors"
                            title="واتساب"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            <span>واتساب</span>
                          </a>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Child Personal Phone (if exists) */}
                  {child.phone && (
                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-amber-200/60 dark:border-[#33111e]">
                      <div className="min-w-0">
                        <div className="text-xs text-slate-700 dark:text-stone-300 font-bold">
                          تليفون المخدوم:
                        </div>
                        <div className="font-mono font-black text-xs sm:text-sm text-slate-950 dark:text-white mt-0.5" dir="ltr">
                          {child.phone}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <a
                          href={`tel:${child.phone}`}
                          className="px-2.5 py-1 rounded-lg bg-burgundy-100 dark:bg-[#341121] text-burgundy-950 dark:text-churchgold-200 text-xs font-bold flex items-center gap-1 border border-burgundy-200 dark:border-[#4d1d2c]"
                          title="اتصال بالولد"
                        >
                          <Phone className="w-3 h-3" />
                          <span>اتصال</span>
                        </a>
                        <a
                          href={getWhatsAppHref(child.phone) || '#'}
                          target="_blank"
                          rel="noreferrer"
                          className="px-2.5 py-1 rounded-lg bg-emerald-100 dark:bg-[#12281c] text-emerald-900 dark:text-emerald-200 text-xs font-bold flex items-center gap-1 border border-emerald-300 dark:border-[#1d4633]"
                          title="واتساب الولد"
                        >
                          <MessageCircle className="w-3 h-3" />
                          <span>واتساب</span>
                        </a>
                      </div>
                    </div>
                  )}
                </div>

                {/* 3. Card Footer: "البيانات الإضافية" Button & Quick Actions */}
                <div className="flex items-center justify-between pt-1.5">
                  <button
                    onClick={() => setSelectedDetailsChild(child)}
                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-burgundy-900 hover:bg-burgundy-950 text-churchgold-200 text-xs sm:text-sm font-black shadow-xs border border-churchgold-500/40 transition-colors cursor-pointer"
                  >
                    <User className="w-4 h-4 text-churchgold-300" />
                    <span>البيانات الإضافية والتفاصيل ➔</span>
                  </button>

                  {canModifyChildren && (
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => onEditChild(child)}
                        className="p-2 rounded-xl bg-stone-100 dark:bg-[#250d18] text-amber-800 dark:text-churchgold-300 hover:bg-amber-100 dark:hover:bg-[#381421] border border-amber-200/80 dark:border-[#4d1d2c] transition-colors cursor-pointer"
                        title="تعديل بيانات المخدوم"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => setChildToDelete(child)}
                        className="p-2 rounded-xl bg-rose-50 dark:bg-[#290d16] text-rose-700 hover:bg-rose-100 dark:hover:bg-[#3d1320] border border-rose-200 dark:border-[#521c2e] transition-colors cursor-pointer"
                        title="حذف المخدوم"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>

              </div>
            );
          })
        )}
      </div>

      {/* Person Attendance History Modal */}
      <PersonAttendanceModal
        isOpen={!!viewingAttendanceChild}
        onClose={() => setViewingAttendanceChild(null)}
        person={viewingAttendanceChild}
        targetType="child"
      />

      {/* Full Person Details Modal */}
      <PersonDetailsModal
        isOpen={!!selectedDetailsChild}
        onClose={() => setSelectedDetailsChild(null)}
        person={selectedDetailsChild}
        type="child"
        onEdit={(c) => {
          if (canModifyChildren) onEditChild(c as Child);
        }}
        onDelete={(id) => {
          if (canModifyChildren) deleteChild(id);
        }}
        onViewAttendanceHistory={(c) => setViewingAttendanceChild(c as Child)}
      />

      {/* Smart Import & Merge Wizard Modal */}
      <SmartImportWizardModal
        isOpen={isImportModalOpen}
        onClose={() => setIsImportModalOpen(false)}
        mode="child"
        onSuccess={(msg) => {
          setImportSuccessMsg(msg);
          setTimeout(() => setImportSuccessMsg(null), 6500);
        }}
      />

      {/* Global Import Success Message */}
      {importSuccessMsg && (
        <div className="fixed bottom-5 left-5 z-50 p-3.5 bg-emerald-800 text-white rounded-2xl shadow-xl flex items-center gap-2 text-xs font-bold animate-in slide-in-from-bottom duration-200">
          <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
          <span>{importSuccessMsg}</span>
        </div>
      )}

      {/* In-App Delete Child Confirmation Modal */}
      {childToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="bg-white dark:bg-[#1a0813] border border-stone-200 dark:border-[#421527] rounded-3xl p-6 max-w-md w-full shadow-2xl space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-rose-100 dark:bg-rose-950/60 flex items-center justify-center text-rose-600 shrink-0">
                <Trash2 className="w-6 h-6" />
              </div>
              <div>
                <h4 className="text-base font-bold text-stone-900 dark:text-stone-100">تأكيد حذف بيانات المخدوم</h4>
                <p className="text-xs text-stone-500 dark:text-stone-400">حذف نهائي من سجلات الكنيسة والسحابة</p>
              </div>
            </div>

            <p className="text-sm text-stone-700 dark:text-stone-300 bg-rose-50/50 dark:bg-rose-950/30 p-3.5 rounded-2xl border border-rose-100 dark:border-rose-900/40">
              هل أنت متأكد من حذف بيانات المخدوم <strong className="text-rose-700 dark:text-rose-400 font-bold">"{childToDelete.name}"</strong>؟ سيتم مسح سجله وسجلات حضوره بالكامل.
            </p>

            <div className="flex items-center gap-3 pt-2">
              <button
                onClick={() => {
                  deleteChild(childToDelete.id);
                  setChildToDelete(null);
                }}
                className="flex-1 py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-colors cursor-pointer shadow-sm"
              >
                نعم، احذف المخدوم
              </button>
              <button
                onClick={() => setChildToDelete(null)}
                className="py-2.5 px-4 rounded-xl bg-stone-100 dark:bg-[#250c1b] text-stone-700 dark:text-stone-300 hover:bg-stone-200 text-xs font-bold transition-colors cursor-pointer"
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}

      {/* In-App Stage Promotion Confirmation Modal */}
      {showPromoteConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="bg-white dark:bg-[#1a0813] border border-stone-200 dark:border-[#421527] rounded-3xl p-6 max-w-md w-full shadow-2xl space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-emerald-100 dark:bg-emerald-950/60 flex items-center justify-center text-emerald-600 shrink-0">
                <ArrowUpRight className="w-6 h-6" />
              </div>
              <div>
                <h4 className="text-base font-bold text-stone-900 dark:text-stone-100">تصعيد وترحيل المراحل للعام الجديد</h4>
                <p className="text-xs text-stone-500 dark:text-stone-400">إجراء سنوي للخدمة</p>
              </div>
            </div>

            <p className="text-sm text-stone-700 dark:text-stone-300 bg-emerald-50/50 dark:bg-emerald-950/30 p-3.5 rounded-2xl border border-emerald-100 dark:border-emerald-900/40">
              هل ترغب في تصعيد وترحيل كافة المراحل للمرحلة التالية للعام الدراسي الجديد؟ سيتم ترحيل كل مرحلة تلقائياً وتخريج الصفوف النهائية.
            </p>

            <div className="flex items-center gap-3 pt-2">
              <button
                onClick={() => {
                  const res = promoteAllStages();
                  setShowPromoteConfirm(false);
                  setPromoteSuccessNotice(`تم بنجاح تصعيد وترحيل ${res.promotedCount} مخدوم وتخريج ${res.graduationCount} للمرحلة التالية!`);
                  setTimeout(() => setPromoteSuccessNotice(null), 7000);
                }}
                className="flex-1 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors cursor-pointer shadow-sm"
              >
                نعم، ابدأ التصعيد
              </button>
              <button
                onClick={() => setShowPromoteConfirm(false)}
                className="py-2.5 px-4 rounded-xl bg-stone-100 dark:bg-[#250c1b] text-stone-700 dark:text-stone-300 hover:bg-stone-200 text-xs font-bold transition-colors cursor-pointer"
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Unified Directory Export / Print Modal */}
      <DirectoryExportModal
        isOpen={showPrintModal}
        onClose={() => setShowPrintModal(false)}
        targetType="child"
        initialStage={effectiveStage}
      />

    </div>
  );
};
