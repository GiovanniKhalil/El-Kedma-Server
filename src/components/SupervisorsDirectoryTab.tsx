import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { Supervisor } from '../types';
import { MONTHS, AREAS } from '../data/mockData';
import { 
  Search, Crown, Plus, Briefcase, Phone, MessageCircle, 
  MapPin, Cake, Edit3, Trash2, Download, Printer, User, Filter, SlidersHorizontal,
  Table, LayoutGrid
} from 'lucide-react';
import { PersonDetailsModal } from './PersonDetailsModal';
import { PrintReportModal } from './PrintReportModal';
import { getStageBadgeClass } from '../utils/themeColors';
import { getWhatsAppHref } from '../utils/phoneHelper';
import { exportSupervisorsToXLSX } from '../utils/excelService';
import { calculateExactAge } from '../utils/ageUtils';
import { computePersonAttendanceStats, getAttendanceBadgeClass } from '../utils/stageUtils';

export const SupervisorsDirectoryTab: React.FC<{
  onAddSupervisor: () => void;
  onEditSupervisor: (sup: Supervisor) => void;
}> = ({ onAddSupervisor, onEditSupervisor }) => {
  const { supervisors, attendance, deleteSupervisor, selectedStageScope, stagesList } = useApp();
  const [showPrintModal, setShowPrintModal] = useState(false);
  const [selectedDetailsSup, setSelectedDetailsSup] = useState<Supervisor | null>(null);
  const [supToDemote, setSupToDemote] = useState<{ sup: Supervisor; roleName: string } | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [stageFilter, setStageFilter] = useState(selectedStageScope);
  const [roleFilter, setRoleFilter] = useState<'all' | 'supervisor' | 'assistant'>('supervisor');

  React.useEffect(() => {
    setStageFilter(selectedStageScope);
  }, [selectedStageScope]);

  const visibleSupervisors = supervisors.filter(
    sup => sup.is_directory_visible !== false && !sup.title?.includes('أمين الخدمة العام')
  );

  const filteredSupervisors = visibleSupervisors.filter(sup => {
    const isAssistant = !!(sup.isAssistant || sup.roleType === 'assistant_supervisor');

    // Role filter
    if (roleFilter === 'supervisor' && isAssistant) return false;
    if (roleFilter === 'assistant' && !isAssistant) return false;

    // Stage filter
    const matchesStage = stageFilter === 'all' || sup.supervisedStage === stageFilter || sup.assignedStage === stageFilter;

    // Search filter
    const query = searchQuery.toLowerCase().trim();
    const matchesSearch = !query ||
      sup.name.toLowerCase().includes(query) ||
      (sup.phone && sup.phone.includes(query));

    return matchesSearch && matchesStage;
  });

  const totalSupervisorsCount = visibleSupervisors.filter(s => !s.isAssistant && s.roleType !== 'assistant_supervisor').length;
  const totalAssistantsCount = visibleSupervisors.filter(s => s.isAssistant || s.roleType === 'assistant_supervisor').length;
  const currentMonthNum = new Date().getMonth() + 1;

  const exportToExcel = () => {
    exportSupervisorsToXLSX(filteredSupervisors, stageFilter === 'all' ? 'جميع المراحل' : stageFilter);
  };

  return (
    <div className="space-y-4">
      
      {/* UNIFIED COMPACT HEADER & FILTERS BAR */}
      <div className="bg-white dark:bg-[#1a0a12] p-3.5 sm:p-4 rounded-2xl border border-amber-200/80 dark:border-[#3e1423] shadow-2xs space-y-3 transition-colors duration-200">
        
        {/* Row 1: Title, counts & Quick Action buttons */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-2.5 border-b border-amber-100/70 dark:border-[#341121]">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-churchgold-600 to-amber-500 text-burgundy-950 flex items-center justify-center font-black shadow-xs shrink-0">
              <Crown className="w-4 h-4 text-burgundy-950" />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <h2 className="text-sm sm:text-base font-black text-slate-900 dark:text-stone-100 leading-tight">
                  دليل بيانات أمناء الفصول ومساعديهم
                </h2>
                <span className="px-2 py-0.2 rounded-full bg-amber-100 dark:bg-[#341121] text-amber-900 dark:text-churchgold-300 text-[10px] font-black border border-amber-300 dark:border-[#4d1d2c]">
                  {filteredSupervisors.length} خادم قيادي
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-stone-400">
                متابعة بيانات وتواصل أمناء المراحل ومساعدي الأمناء
              </p>
            </div>
          </div>

          {/* Unified Action Buttons Order: Add | Export Excel | Print PDF */}
          <div className="grid grid-cols-2 gap-2 w-full sm:w-auto sm:flex sm:flex-wrap sm:items-center shrink-0">
            <button
              onClick={onAddSupervisor}
              className="col-span-2 sm:col-auto inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-xl bg-gradient-to-r from-churchgold-600 to-amber-600 hover:from-churchgold-700 hover:to-amber-700 text-burgundy-950 font-black text-xs transition-all shadow-xs cursor-pointer border border-churchgold-400/40 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span>إضافة قيادي جديد</span>
            </button>

            <button
              onClick={exportToExcel}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-xl bg-stone-100 dark:bg-[#250d18] hover:bg-amber-100/60 dark:hover:bg-[#341121] text-slate-700 dark:text-stone-300 text-xs font-bold border border-amber-200/70 dark:border-[#4d1d2c] transition-colors cursor-pointer whitespace-nowrap"
              title="تصدير كشف القيادات إلى ملف Excel"
            >
              <Download className="w-3.5 h-3.5 text-churchgold-600 shrink-0" />
              <span>تصدير Excel</span>
            </button>

            <button
              onClick={() => setShowPrintModal(true)}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-xl bg-stone-100 dark:bg-[#250d18] hover:bg-amber-100/60 dark:hover:bg-[#341121] text-slate-700 dark:text-stone-300 text-xs font-bold border border-amber-200/70 dark:border-[#4d1d2c] transition-colors cursor-pointer whitespace-nowrap"
              title="طباعة أو تصدير كشف القيادات كـ PDF"
            >
              <Printer className="w-3.5 h-3.5 text-churchgold-600 shrink-0" />
              <span>طباعة PDF</span>
            </button>
          </div>
        </div>

        {/* Row 2: Distinct Role Separation Pills & Stage & Search */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
          
          {/* Distinct Role Separation Pills */}
          <div className="grid grid-cols-3 gap-1.5 w-full md:w-auto md:flex md:items-center">
            <button
              onClick={() => setRoleFilter('supervisor')}
              className={`flex items-center justify-center gap-1 px-1.5 sm:px-3 py-1.5 rounded-xl text-[11px] sm:text-xs font-black text-center whitespace-nowrap transition-all cursor-pointer ${
                roleFilter === 'supervisor'
                  ? 'bg-amber-500 text-burgundy-950 ring-2 ring-amber-400/40 shadow-xs'
                  : 'bg-stone-50 dark:bg-[#240b17] text-slate-700 dark:text-stone-300 border border-amber-200/80 dark:border-[#4d1d2c] hover:bg-amber-50/50'
              }`}
            >
              <span className="sm:hidden">أمناء الفصول</span>
              <span className="hidden sm:inline">👑 أمناء الفصول</span>
              <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-black shrink-0 ${
                roleFilter === 'supervisor' ? 'bg-burgundy-950 text-amber-300' : 'bg-amber-100 dark:bg-[#341121] text-amber-900 dark:text-churchgold-300'
              }`}>
                {totalSupervisorsCount}
              </span>
            </button>

            <button
              onClick={() => setRoleFilter('assistant')}
              className={`flex items-center justify-center gap-1 px-1.5 sm:px-3 py-1.5 rounded-xl text-[11px] sm:text-xs font-black text-center whitespace-nowrap transition-all cursor-pointer ${
                roleFilter === 'assistant'
                  ? 'bg-blue-600 text-white ring-2 ring-blue-400/40 shadow-xs'
                  : 'bg-stone-50 dark:bg-[#240b17] text-slate-700 dark:text-stone-300 border border-amber-200/80 dark:border-[#4d1d2c] hover:bg-blue-50/50'
              }`}
            >
              <span className="sm:hidden">المساعدين</span>
              <span className="hidden sm:inline">🤝 مساعدين الأمناء</span>
              <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-black shrink-0 ${
                roleFilter === 'assistant' ? 'bg-white text-blue-800' : 'bg-blue-100 dark:bg-[#1a2538] text-blue-900 dark:text-blue-300'
              }`}>
                {totalAssistantsCount}
              </span>
            </button>

            <button
              onClick={() => setRoleFilter('all')}
              className={`flex items-center justify-center gap-1 px-1.5 sm:px-2.5 py-1.5 rounded-xl text-[11px] sm:text-xs font-bold text-center whitespace-nowrap transition-all cursor-pointer ${
                roleFilter === 'all'
                  ? 'bg-churchgold-600 text-burgundy-950 font-black shadow-xs'
                  : 'bg-stone-50 dark:bg-[#240b17] text-slate-700 dark:text-stone-300 border border-amber-200/80 dark:border-[#4d1d2c] hover:bg-stone-100'
              }`}
            >
              <span className="sm:hidden">الكل</span>
              <span className="hidden sm:inline">عرض الكل</span>
              <span className="text-[10px] opacity-75 shrink-0">({visibleSupervisors.length})</span>
            </button>
          </div>

          {/* Search Input (full-width above stage dropdown on mobile) & Stage Dropdown */}
          <div className="flex flex-col sm:flex-row-reverse sm:items-center gap-2 w-full md:w-auto min-w-0">
            <div className="relative w-full sm:w-56 min-w-0">
              <Search className="w-3.5 h-3.5 text-churchgold-600 dark:text-churchgold-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ابحث بالاسم أو الهاتف..."
                className="w-full pl-7 pr-8 py-2 sm:py-1.5 bg-stone-50 dark:bg-[#240b17] border border-amber-200/80 dark:border-[#4d1d2c] rounded-xl text-xs font-semibold text-slate-800 dark:text-stone-100 focus:bg-white dark:focus:bg-[#2c0e1c] focus:outline-none"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute left-2 top-1/2 -translate-y-1/2 text-[10px] text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  ✕
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5 bg-stone-50 dark:bg-[#240b17] border border-amber-200/80 dark:border-[#4d1d2c] rounded-xl px-2.5 py-2 sm:py-1.5 text-xs w-full sm:w-auto min-w-0 max-w-full overflow-hidden">
              <Filter className="w-3.5 h-3.5 text-churchgold-600 dark:text-churchgold-400 shrink-0" />
              <select
                value={stageFilter}
                onChange={(e) => setStageFilter(e.target.value)}
                className="bg-transparent font-bold text-slate-800 dark:text-stone-200 focus:outline-none cursor-pointer text-xs w-full min-w-0 max-w-full"
              >
                <option value="all">جميع المراحل المسئولين عنها</option>
                {stagesList.map(s => (
                  <option key={s.id || s.name} value={s.name}>{s.name}</option>
                ))}
              </select>
            </div>
          </div>

        </div>

      </div>

      {/* UNIFIED RESPONSIVE CARDS VIEW */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 sm:gap-3">
        {filteredSupervisors.length === 0 ? (
          <div className="col-span-full p-8 text-center bg-white dark:bg-[#1a0a12] rounded-2xl border border-amber-200/80 dark:border-[#3e1423]">
            <Crown className="w-8 h-8 mx-auto mb-2 text-churchgold-400" />
            <p className="text-xs font-bold text-slate-700 dark:text-stone-300">لا يوجد قادة أو أمناء مطابقون للبحث</p>
          </div>
        ) : (
          filteredSupervisors.map(sup => {
            const isAssistant = !!(sup.isAssistant || sup.roleType === 'assistant_supervisor');
            const supStage = sup.supervisedStage || sup.assignedStage || 'عامة';
            const supAge = sup.birthDate ? calculateExactAge(sup.birthDate) : 0;
            const { rate: attendanceRate } = computePersonAttendanceStats(attendance, 'supervisor', sup.id);

            return (
              <div
                key={sup.id}
                className="bg-white dark:bg-[#1a0a12] p-4 sm:p-4.5 rounded-2xl border border-amber-200/90 dark:border-[#381422] hover:border-amber-400 dark:hover:border-[#521c32] shadow-2xs hover:shadow-xs transition-all space-y-3"
              >
                {/* Structured 3-Row Vertical Card Content */}
                <div className="flex flex-col gap-2 w-full min-w-0">
                  {/* Row 1: Full Name (full width, never truncated) */}
                  <div className="flex items-center gap-2.5 w-full min-w-0">
                    <div className={`w-9 h-9 rounded-xl flex items-center justify-center font-bold text-sm shrink-0 shadow-xs ${
                      isAssistant
                        ? 'bg-gradient-to-tr from-blue-600 to-indigo-500 text-white'
                        : 'bg-gradient-to-tr from-churchgold-600 to-amber-500 text-burgundy-950 font-black'
                    }`}>
                      {isAssistant ? '🤝' : <Crown className="w-4.5 h-4.5 text-burgundy-950" />}
                    </div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-stone-100 leading-snug break-words flex-1 min-w-0">
                      {sup.name}
                    </h3>
                  </div>

                  {/* Row 2: Single combined Role + Stage badge (zero duplication) */}
                  <div className="flex flex-wrap items-center gap-1.5 w-full">
                    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-lg border text-xs font-bold leading-snug ${getStageBadgeClass(supStage)}`}>
                      {isAssistant ? 'مساعد أمين فصل' : 'أمين فصل'} - {supStage}
                    </span>
                  </div>

                  {/* Row 3: Concise Details (phone, age & attendance rate) */}
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-bold text-slate-600 dark:text-stone-300 w-full">
                    {supAge > 0 && (
                      <span className="tabular-nums whitespace-nowrap">
                        {supAge} سنة
                      </span>
                    )}
                    {sup.phone && (
                      <span className="font-mono font-bold text-slate-700 dark:text-stone-200 whitespace-nowrap" dir="ltr">
                        {sup.phone}
                      </span>
                    )}
                    <span className={`px-2 py-0.5 rounded-md text-[11px] font-black border tabular-nums whitespace-nowrap ${getAttendanceBadgeClass(attendanceRate)}`}>
                      حضور: {attendanceRate !== null ? `${attendanceRate}%` : '—'}
                    </span>
                  </div>
                </div>

                {/* 2. Direct Contact Box: Visible Phone & 1-Tap Buttons */}
                <div className="bg-amber-50/70 dark:bg-[#220c17] p-3 rounded-xl border border-amber-200 dark:border-[#381422] flex items-center justify-between gap-2.5">
                  <div className="min-w-0">
                    <div className="text-xs text-slate-700 dark:text-stone-300 font-bold">
                      رقم تليفون التواصل:
                    </div>
                    {sup.phone ? (
                      <div className="font-mono font-black text-sm text-slate-950 dark:text-stone-50 mt-0.5" dir="ltr">
                        {sup.phone}
                      </div>
                    ) : (
                      <div className="text-xs text-stone-500 italic mt-0.5">لا يوجد رقم هاتف مسجل</div>
                    )}
                  </div>

                  {sup.phone && (
                    <div className="flex items-center gap-2 shrink-0" onClick={(e) => e.stopPropagation()}>
                      <a
                        href={`tel:${sup.phone}`}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-2xs transition-colors"
                        title="اتصال بالأمين"
                      >
                        <Phone className="w-3.5 h-3.5" />
                        <span>اتصال</span>
                      </a>
                      <a
                        href={getWhatsAppHref(sup.phone) || '#'}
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

                {/* 3. Card Footer: Details & Actions */}
                <div className="flex items-center justify-between pt-2 border-t border-amber-200/60 dark:border-[#2f101b]">
                  <button
                    onClick={() => setSelectedDetailsSup(sup)}
                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-burgundy-900 hover:bg-burgundy-950 text-churchgold-200 text-xs sm:text-sm font-black shadow-xs border border-churchgold-500/40 transition-colors cursor-pointer"
                  >
                    <User className="w-4 h-4 text-churchgold-300" />
                    <span>البيانات الإضافية والتفاصيل ➔</span>
                  </button>

                  <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                    <button
                      onClick={() => onEditSupervisor(sup)}
                      className="p-2 rounded-xl bg-stone-100 dark:bg-[#250d18] text-slate-800 dark:text-stone-200 hover:bg-amber-100 border border-amber-200 dark:border-[#4d1d2c] transition-colors cursor-pointer"
                      title="تعديل بيانات أمين الفصل"
                    >
                      <Edit3 className="w-4 h-4 text-churchgold-700 dark:text-churchgold-400" />
                    </button>
                    <button
                      onClick={() => {
                        const roleName = isAssistant ? 'مساعد أمين مرحلة' : 'أمين مرحلة';
                        setSupToDemote({ sup, roleName });
                      }}
                      className="p-2 rounded-xl bg-rose-50 dark:bg-[#250d18] text-rose-600 hover:bg-rose-100 dark:hover:bg-[#381121] border border-rose-200 dark:border-rose-900/50 transition-colors cursor-pointer"
                      title="إلغاء التكليف القيادي"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

              </div>
            );
          })
        )}
      </div>

      {/* Person Details Modal */}
      {selectedDetailsSup && (
        <PersonDetailsModal
          isOpen={!!selectedDetailsSup}
          onClose={() => setSelectedDetailsSup(null)}
          person={selectedDetailsSup}
          type="supervisor"
          onEdit={(sup) => {
            setSelectedDetailsSup(null);
            onEditSupervisor(sup as Supervisor);
          }}
          onDelete={(id) => {
            deleteSupervisor(id);
            setSelectedDetailsSup(null);
          }}
        />
      )}

      {/* In-App Demote Supervisor Confirmation Modal */}
      {supToDemote && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="bg-white dark:bg-[#1a0813] border border-stone-200 dark:border-[#421527] rounded-3xl p-6 max-w-md w-full shadow-2xl space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-rose-100 dark:bg-rose-950/60 flex items-center justify-center text-rose-600 shrink-0">
                <Trash2 className="w-6 h-6" />
              </div>
              <div>
                <h4 className="text-base font-bold text-stone-900 dark:text-stone-100">إلغاء التكليف القيادي</h4>
                <p className="text-xs text-stone-500 dark:text-stone-400">إدارة مسؤوليات الخدمة</p>
              </div>
            </div>

            <p className="text-sm text-stone-700 dark:text-stone-300 bg-rose-50/50 dark:bg-rose-950/30 p-3.5 rounded-2xl border border-rose-100 dark:border-rose-900/40">
              هل أنت متأكد من إلغاء التكليف القيادي ({supToDemote.roleName}) لـ <strong className="text-rose-700 dark:text-rose-400 font-bold">"{supToDemote.sup.name}"</strong>؟
              <br /><br />
              <span className="text-xs text-stone-500 dark:text-stone-400">💡 تنبيه: لن يتم مسح بيانات الخادم نهائياً، بل سيظل مسجلاً في كشف الخدام كـ "خادم عادي" بجميع بياناته وسجلاته.</span>
            </p>

            <div className="flex items-center gap-3 pt-2">
              <button
                onClick={() => {
                  deleteSupervisor(supToDemote.sup.id);
                  setSupToDemote(null);
                }}
                className="flex-1 py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-colors cursor-pointer shadow-sm"
              >
                تأكيد إلغاء التكليف
              </button>
              <button
                onClick={() => setSupToDemote(null)}
                className="py-2.5 px-4 rounded-xl bg-stone-100 dark:bg-[#250c1b] text-stone-700 dark:text-stone-300 hover:bg-stone-200 text-xs font-bold transition-colors cursor-pointer"
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}

      <PrintReportModal
        isOpen={showPrintModal}
        onClose={() => setShowPrintModal(false)}
      />

    </div>
  );
};
