/**
 * Excel (.xlsx) Import and Export Services powered by SheetJS (xlsx)
 */
import * as XLSX from 'xlsx';
import { Child, Servant, Supervisor, Stage, AttendanceRecord, EventType } from '../types';
import { calculateExactAge, parseBirthDateParts } from './ageUtils';
import { EVENT_LABELS, MONTHS } from '../data/mockData';

export const UNASSIGNED_STAGE_VALUE = 'في انتظار التعيين';

export interface ParsedChildExcelRow {
  name: string;
  gender: 'boy' | 'girl';
  stage: Stage;
  age: number;
  birthDate: string;
  birthMonth: number;
  area: string;
  phone: string;
  parentName: string;
  parentRelation: string;
  parentPhone: string;
  parentJob: string;
  parent2Name?: string;
  parent2Relation?: string;
  parent2Phone?: string;
  parent2Job?: string;
  notes?: string;
}

export interface ParsedServantExcelRow {
  name: string;
  assignedStage: string;
  assignedStages?: string[];
  roleType: 'captain' | 'first_mate' | 'crew' | 'general_dock';
  roleTitle?: string;
  phone: string;
  birthDate: string;
  birthMonth: number;
  area?: string;
  notes?: string;
}

/**
 * Strips hamzas, taa marbuta, extra spaces, and case for flexible Arabic stage comparison
 */
export function normalizeStageKey(raw: string): string {
  return (raw || '')
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/[إأآا]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .toLowerCase();
}

export function isUnassignedStageLabel(raw: string): boolean {
  const key = normalizeStageKey(raw);
  return (
    !key ||
    key === 'عامه' ||
    key === 'عام' ||
    key === 'في انتظار التعيين' ||
    key === 'تحت التوزيع' ||
    key === 'بدون فصل' ||
    key === 'غير مسكن'
  );
}

/**
 * Spelling normalization for stage names:
 * - First attempts to match against existingStages (exact normalized match)
 * - Then checks common canonical stage aliases ONLY if that canonical name exists in existingStages
 * - Otherwise preserves the trimmed raw value so missing stages can be detected accurately
 */
export function normalizeStageName(raw: string, existingStageNames?: string[]): Stage {
  const trimmed = (raw || '').trim();
  if (!trimmed) return UNASSIGNED_STAGE_VALUE;
  if (isUnassignedStageLabel(trimmed)) return trimmed === 'عامة' ? 'عامة' : UNASSIGNED_STAGE_VALUE;

  const key = normalizeStageKey(trimmed);

  // 1. Direct normalized match against existing registered stages
  if (existingStageNames && existingStageNames.length > 0) {
    const exactMatch = existingStageNames.find(s => normalizeStageKey(s) === key);
    if (exactMatch) return exactMatch;
  }

  // 2. Canonical spelling fallback (only applied if no existing list was supplied, or if canonical name exists in it)
  let canonical: string | null = null;
  if (key.includes('حضانه')) canonical = 'حضانة';
  else if (key.includes('اولى') || key.includes('تانيه') || key.includes('ثانيه')) canonical = 'ابتدائي (أولى وتانية)';
  else if (key.includes('ثالثه') || key.includes('رابعه')) canonical = 'ابتدائي (ثالثة ورابعة)';
  else if (key.includes('خامسه') || key.includes('سادسه')) canonical = 'ابتدائي (خامسة وسادسة)';
  else if (key.includes('اعدادي')) canonical = 'إعدادي';
  else if (key.includes('ثانوي')) canonical = 'ثانوي';
  else if (key.includes('جامعي') || key.includes('خريج') || key.includes('شباب')) canonical = 'خريجون وشباب جامعي';

  if (canonical) {
    if (!existingStageNames || existingStageNames.length === 0) return canonical;
    const matchCanonical = existingStageNames.find(s => normalizeStageKey(s) === normalizeStageKey(canonical!));
    if (matchCanonical) return matchCanonical;
  }

  return trimmed;
}

/**
 * Returns unique stage names present in the Excel file that are NOT registered in existingStages
 */
export function findMissingStages(
  rawStageNames: string[],
  existingStages: { id?: string; name: string }[]
): string[] {
  const existingKeys = new Set(existingStages.map(s => normalizeStageKey(s.name)));
  const seenMissingKeys = new Set<string>();
  const missing: string[] = [];

  for (const raw of rawStageNames) {
    const trimmed = (raw || '').trim();
    if (!trimmed || isUnassignedStageLabel(trimmed)) continue;
    const key = normalizeStageKey(trimmed);
    if (!existingKeys.has(key) && !seenMissingKeys.has(key)) {
      seenMissingKeys.add(key);
      missing.push(trimmed);
    }
  }

  return missing;
}

/**
 * Exports children records to an authentic .xlsx spreadsheet
 */
export function exportChildrenToXLSX(children: Child[], stageName = 'عام'): void {
  const dataRows = children.map((c, index) => {
    const calculatedAge = calculateExactAge(c.birthDate, c.age);
    return {
      'م': index + 1,
      'الاسم الكامل للمخدوم': c.name,
      'النوع': c.gender === 'boy' ? 'ولد' : 'بنت',
      'المرحلة الدراسية': c.stage,
      'السن': calculatedAge,
      'تاريخ الميلاد': c.birthDate || '',
      'شهر الميلاد': c.birthMonth || '',
      'المنطقة / السكن': c.area || '',
      'تليفون المخدوم': c.phone || '',
      'اسم ولي الأمر (1)': c.parentName || '',
      'صلة القرابة (1)': c.parentRelation || 'الأب',
      'تليفون ولي الأمر (1)': c.parentPhone || '',
      'مهنة ولي الأمر (1)': c.parentJob || '',
      'اسم ولي الأمر (2)': c.parent2Name || '',
      'صلة القرابة (2)': c.parent2Relation || (c.parent2Name ? 'الأم' : ''),
      'تليفون ولي الأمر (2)': c.parent2Phone || '',
      'مهنة ولي الأمر (2)': c.parent2Job || '',
      'ملاحظات الخدمة والافتقاد': c.notes || ''
    };
  });

  const worksheet = XLSX.utils.json_to_sheet(dataRows);
  
  // RTL direction for worksheet
  worksheet['!dir'] = 'rtl';
  (worksheet as any)['!views'] = [{ rightToLeft: true }];
  
  // Auto-fit column widths
  const colWidths = [
    { wch: 5 },  // م
    { wch: 25 }, // الاسم
    { wch: 8 },  // النوع
    { wch: 22 }, // المرحلة
    { wch: 8 },  // السن
    { wch: 14 }, // تاريخ الميلاد
    { wch: 10 }, // شهر الميلاد
    { wch: 18 }, // المنطقة
    { wch: 14 }, // تليفون المخدوم
    { wch: 22 }, // ولي الأمر 1
    { wch: 12 }, // صلة القرابة
    { wch: 15 }, // تليفون 1
    { wch: 18 }, // وظيفة 1
    { wch: 22 }, // ولي الأمر 2
    { wch: 12 }, // صلة القرابة 2
    { wch: 15 }, // تليفون 2
    { wch: 18 }, // وظيفة 2
    { wch: 30 }, // ملاحظات
  ];
  worksheet['!cols'] = colWidths;

  const workbook = XLSX.utils.book_new();
  workbook.Workbook = { Views: [{ RTL: true }] };
  XLSX.utils.book_append_sheet(workbook, worksheet, 'كشف الأولاد');

  const todayStr = new Date().toISOString().split('T')[0];
  const safeStage = stageName.replace(/[\/\\?%*:|"<>]/g, '_');
  XLSX.writeFile(workbook, `كشف_الأولاد_${safeStage}_${todayStr}.xlsx`);
}

/**
 * Exports Attendance Records filtered by Month to .xlsx (Present vs Absent & secondary stages)
 */
export function exportAttendanceMonthToXLSX(
  attendanceRecords: AttendanceRecord[],
  childrenList: Child[],
  selectedMonth: number,
  eventType: EventType,
  stageFilter: string,
  customEventLabel?: string
): void {
  const monthName = MONTHS.find(m => m.value === selectedMonth)?.label || `شهر ${selectedMonth}`;
  const eventLabel = customEventLabel || EVENT_LABELS[eventType] || eventType;

  // Filter attendance records by month and event
  const monthRecords = attendanceRecords.filter(a => {
    if (a.targetType !== 'child') return false;
    if (a.eventType !== eventType) return false;
    const parts = a.date.split('-');
    const recordMonth = parseInt(parts[1], 10);
    return recordMonth === selectedMonth;
  });

  // Extract unique sorted dates for this month
  const dates = Array.from(new Set(monthRecords.map(r => r.date))).sort();

  // Filter children by primary stage or secondaryStages
  const scopedChildren = stageFilter === 'all' 
    ? childrenList 
    : childrenList.filter(c => c.stage === stageFilter || (c.secondaryStages && c.secondaryStages.includes(stageFilter)));

  // Build matrix data
  const rows = scopedChildren.map((kid, idx) => {
    const rowObj: Record<string, any> = {
      'م': idx + 1,
      'اسم المخدوم': kid.name,
      'المرحلة': kid.stage,
      'المراحل الفرعية': kid.secondaryStages?.join(', ') || '—',
      'السن': calculateExactAge(kid.birthDate, kid.age),
      'تليفون ولي الأمر': kid.parentPhone
    };

    let presentDays = 0;
    let recordedDays = 0;

    dates.forEach(d => {
      const dayRecord = monthRecords.find(r => r.date === d);
      const kidStatus = dayRecord?.records[kid.id]?.status;
      
      let mark = '—';
      if (kidStatus === 'present') {
        mark = 'حاضر ✓';
        presentDays++;
        recordedDays++;
      } else if (kidStatus === 'absent') {
        mark = 'غائب ✗';
        recordedDays++;
      }
      
      rowObj[d] = mark;
    });

    const percent = recordedDays > 0 ? `${Math.round((presentDays / recordedDays) * 100)}%` : '—';
    rowObj['إجمالي الحضور'] = `${presentDays} من ${recordedDays}`;
    rowObj['نسبة الحضور'] = percent;

    return rowObj;
  });

  const worksheet = XLSX.utils.json_to_sheet(rows);
  worksheet['!dir'] = 'rtl';

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, `حضور ${monthName}`);

  const safeStage = stageFilter.replace(/[\/\\?%*:|"<>]/g, '_');
  XLSX.writeFile(workbook, `تقرير_حضور_${eventLabel}_${monthName}_${safeStage}.xlsx`);
}

/**
 * Parses an Excel (.xlsx / .xls) or CSV file into ParsedChildExcelRow array
 */
export async function parseExcelOrCsvFile(
  file: File,
  existingStageNames?: string[]
): Promise<ParsedChildExcelRow[]> {
  const arrayBuffer = await file.arrayBuffer();
  const workbook = XLSX.read(arrayBuffer, { type: 'array' });

  // Read first worksheet
  const firstSheetName = workbook.SheetNames[0];
  const worksheet = workbook.Sheets[firstSheetName];

  // Convert to 2D array of rows
  const rawData: any[][] = XLSX.utils.sheet_to_json(worksheet, { header: 1 });

  if (rawData.length < 2) {
    throw new Error('الملف فارغ أو لا يحتوي على بيانات كافية');
  }

  // Find header row and identify column indices
  let headerIndex = 0;
  for (let i = 0; i < Math.min(5, rawData.length); i++) {
    const row = rawData[i];
    if (row && row.some((cell: any) => typeof cell === 'string' && (cell.includes('اسم') || cell.includes('مخدوم') || cell.includes('name')))) {
      headerIndex = i;
      break;
    }
  }

  const headerRow = rawData[headerIndex].map((c: any) => String(c || '').trim().toLowerCase());

  // Helper to find column index matching variants
  const getCol = (...aliases: string[]): number => {
    return headerRow.findIndex(h => aliases.some(alias => h.includes(alias.toLowerCase())));
  };

  const nameCol = getCol('الاسم', 'اسم المخدوم', 'اسم الطالب', 'name', 'المخدوم');
  const genderCol = getCol('النوع', 'الجنس', 'gender');
  const stageCol = getCol('المرحلة', 'الفصل', 'stage', 'الصف');
  const ageCol = getCol('السن', 'العمر', 'age');
  const birthDateCol = getCol('تاريخ الميلاد', 'الميلاد', 'birthdate', 'dob');
  const areaCol = getCol('المنطقة', 'السكن', 'العنوان', 'area', 'address');
  const phoneCol = getCol('تليفون الولد', 'رقم الولد', 'موبايل الولد', 'phone');
  
  const parentNameCol = getCol('اسم ولي الأمر (1)', 'ولي الأمر 1', 'الوالد', 'الأب', 'parent 1', 'ولي الأمر');
  const parentRelationCol = getCol('صلة القرابة (1)', 'صلة 1', 'relation 1');
  const parentPhoneCol = getCol('تليفون ولي الأمر (1)', 'موبايل ولي الأمر 1', 'رقم ولي الأمر 1', 'parent phone 1', 'هاتف ولي الأمر');
  const parentJobCol = getCol('مهنة ولي الأمر (1)', 'وظيفة 1', 'مهنة 1');

  const parent2NameCol = getCol('اسم ولي الأمر (2)', 'ولي الأمر 2', 'الأم', 'parent 2', 'الام');
  const parent2RelationCol = getCol('صلة القرابة (2)', 'صلة 2', 'relation 2');
  const parent2PhoneCol = getCol('تليفون ولي الأمر (2)', 'موبايل ولي الأمر 2', 'رقم ولي الأمر 2', 'parent phone 2');
  const parent2JobCol = getCol('مهنة ولي الأمر (2)', 'وظيفة 2', 'مهنة 2');
  const notesCol = getCol('ملاحظات', 'افتقاد', 'notes');

  if (nameCol === -1) {
    throw new Error('لم يتم التعرف على عمود "اسم المخدوم" في ملف الإكسيل. يرجى التأكد من ترويسة الأعمدة.');
  }

  const parsedList: ParsedChildExcelRow[] = [];

  for (let r = headerIndex + 1; r < rawData.length; r++) {
    const row = rawData[r];
    if (!row || row.length === 0) continue;

    const name = String(row[nameCol] || '').trim();
    if (!name || name.length < 2) continue;

    // Detect gender
    const rawGender = genderCol !== -1 ? String(row[genderCol] || '').trim() : '';
    const gender: 'boy' | 'girl' = rawGender.includes('بنت') || rawGender.toLowerCase().includes('girl') || rawGender.toLowerCase().includes('f') 
      ? 'girl' 
      : 'boy';

    // Stage (Normalized spelling against registered stages, preserving missing stage names)
    const rawStage = stageCol !== -1 ? String(row[stageCol] || '').trim() : '';
    const stage = normalizeStageName(rawStage, existingStageNames);

    // BirthDate
    let birthDate = birthDateCol !== -1 ? String(row[birthDateCol] || '').trim() : '';
    if (/^\d{5}$/.test(birthDate)) {
      try {
        const serial = parseInt(birthDate, 10);
        const jsDate = new Date(Math.round((serial - 25569) * 86400 * 1000));
        birthDate = jsDate.toISOString().split('T')[0];
      } catch (e) {
        // ignore
      }
    }

    const parsedDate = parseBirthDateParts(birthDate, 1);
    const birthMonth = birthDate ? parsedDate.month : 1;

    const rawAge = ageCol !== -1 ? parseInt(String(row[ageCol] || ''), 10) : undefined;
    const age = calculateExactAge(birthDate, rawAge || 9);

    const area = areaCol !== -1 ? String(row[areaCol] || '').trim() : 'المعراج';
    const phone = phoneCol !== -1 ? String(row[phoneCol] || '').trim() : '';
    const parentName = parentNameCol !== -1 ? String(row[parentNameCol] || '').trim() : `والد ${name.split(' ')[0]}`;
    const parentRelation = parentRelationCol !== -1 ? String(row[parentRelationCol] || '').trim() : 'الأب';
    const parentPhone = parentPhoneCol !== -1 ? String(row[parentPhoneCol] || '').trim() : '';
    const parentJob = parentJobCol !== -1 ? String(row[parentJobCol] || '').trim() : '';

    const parent2Name = parent2NameCol !== -1 ? String(row[parent2NameCol] || '').trim() : '';
    const parent2Relation = parent2RelationCol !== -1 ? String(row[parent2RelationCol] || '').trim() : (parent2Name ? 'الأم' : undefined);
    const parent2Phone = parent2PhoneCol !== -1 ? String(row[parent2PhoneCol] || '').trim() : '';
    const parent2Job = parent2JobCol !== -1 ? String(row[parent2JobCol] || '').trim() : '';
    const notes = notesCol !== -1 ? String(row[notesCol] || '').trim() : '';

    parsedList.push({
      name,
      gender,
      stage,
      age,
      birthDate,
      birthMonth,
      area,
      phone,
      parentName,
      parentRelation: parentRelation || 'الأب',
      parentPhone,
      parentJob,
      parent2Name: parent2Name || undefined,
      parent2Relation: parent2Relation || undefined,
      parent2Phone: parent2Phone || undefined,
      parent2Job: parent2Job || undefined,
      notes
    });
  }

  return parsedList;
}

/**
 * Downloads a pre-formatted Excel template for importing children
 */
export function downloadExcelTemplate(): void {
  const sampleData = [
    {
      'الاسم الكامل للمخدوم': 'مينا كيرلس شفيق',
      'النوع': 'ولد',
      'المرحلة الدراسية': 'ابتدائي (ثالثة ورابعة)',
      'السن': 9,
      'تاريخ الميلاد': '2017-05-14',
      'المنطقة / السكن': 'المعراج العلوي',
      'تليفون المخدوم': '01223456789',
      'اسم ولي الأمر (1)': 'كيرلس شفيق',
      'صلة القرابة (1)': 'الأب',
      'تليفون ولي الأمر (1)': '01221112222',
      'مهنة ولي الأمر (1)': 'مهندس مدني',
      'اسم ولي الأمر (2)': 'مريم جرجس',
      'صلة القرابة (2)': 'الأم',
      'تليفون ولي الأمر (2)': '01223334444',
      'مهنة ولي الأمر (2)': 'طبيبة',
      'ملاحظات الخدمة والافتقاد': 'شاطر ومواظب على مدارس الأحد'
    },
    {
      'الاسم الكامل للمخدوم': 'مريم بيشوي سامي',
      'النوع': 'بنت',
      'المرحلة الدراسية': 'ابتدائي (أولى وتانية)',
      'السن': 7,
      'تاريخ الميلاد': '2019-11-20',
      'المنطقة / السكن': 'المعراج السفلي',
      'تليفون المخدوم': '',
      'اسم ولي الأمر (1)': 'بيشوي سامي',
      'صلة القرابة (1)': 'الأب',
      'تليفون ولي الأمر (1)': '01003334444',
      'مهنة ولي الأمر (1)': 'محاسب',
      'اسم ولي الأمر (2)': '',
      'صلة القرابة (2)': '',
      'تليفون ولي الأمر (2)': '',
      'مهنة ولي الأمر (2)': '',
      'ملاحظات الخدمة والافتقاد': 'تحب التلوين وألحان الكنيسة'
    }
  ];

  const worksheet = XLSX.utils.json_to_sheet(sampleData);
  worksheet['!dir'] = 'rtl';
  worksheet['!cols'] = [
    { wch: 25 }, { wch: 8 }, { wch: 22 }, { wch: 8 },
    { wch: 14 }, { wch: 18 }, { wch: 14 }, { wch: 22 },
    { wch: 12 }, { wch: 15 }, { wch: 18 }, { wch: 22 },
    { wch: 12 }, { wch: 15 }, { wch: 18 }, { wch: 30 }
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'نموذج كشف الأولاد');
  XLSX.writeFile(workbook, 'نموذج_إضافة_مخدومين_جدد.xlsx');
}

/**
 * Exports servants directory to an authentic .xlsx spreadsheet
 */
export function exportServantsToXLSX(servants: Servant[], label = 'عام'): void {
  const dataRows = servants.map((s, index) => ({
    'م': index + 1,
    'اسم الخادم': s.name,
    'المرحلة الخدمية': s.assignedStage || UNASSIGNED_STAGE_VALUE,
    'مراحل إضافية': (s.assignedStages || []).join('، '),
    'الصفة والدور': s.roleTitle || 'خادم',
    'رقم التليفون': s.phone || '',
    'تاريخ الميلاد': s.birthDate || '',
    'شهر الميلاد': s.birthMonth || '',
    'المنطقة / السكن': s.area || '',
    'ملاحظات': s.notes || ''
  }));

  const worksheet = XLSX.utils.json_to_sheet(dataRows);
  worksheet['!dir'] = 'rtl';
  (worksheet as any)['!views'] = [{ rightToLeft: true }];
  worksheet['!cols'] = [
    { wch: 5 },
    { wch: 24 },
    { wch: 22 },
    { wch: 22 },
    { wch: 18 },
    { wch: 15 },
    { wch: 14 },
    { wch: 10 },
    { wch: 18 },
    { wch: 28 }
  ];

  const workbook = XLSX.utils.book_new();
  workbook.Workbook = { Views: [{ RTL: true }] };
  XLSX.utils.book_append_sheet(workbook, worksheet, 'كشف الخدام');

  const todayStr = new Date().toISOString().split('T')[0];
  const safeLabel = label.replace(/[\/\\?%*:|"<>]/g, '_');
  XLSX.writeFile(workbook, `كشف_خدام_الكنيسة_${safeLabel}_${todayStr}.xlsx`);
}

/**
 * Parses an Excel (.xlsx / .xls) or CSV file into ParsedServantExcelRow array
 */
export async function parseServantsExcelFile(
  file: File,
  existingStageNames?: string[]
): Promise<ParsedServantExcelRow[]> {
  const arrayBuffer = await file.arrayBuffer();
  const workbook = XLSX.read(arrayBuffer, { type: 'array' });

  const firstSheetName = workbook.SheetNames[0];
  const worksheet = workbook.Sheets[firstSheetName];
  const rawData: any[][] = XLSX.utils.sheet_to_json(worksheet, { header: 1 });

  if (rawData.length < 2) {
    throw new Error('الملف فارغ أو لا يحتوي على بيانات كافية');
  }

  let headerIndex = 0;
  for (let i = 0; i < Math.min(5, rawData.length); i++) {
    const row = rawData[i];
    if (
      row &&
      row.some(
        (cell: any) =>
          typeof cell === 'string' &&
          (cell.includes('اسم') || cell.includes('خادم') || cell.toLowerCase().includes('name'))
      )
    ) {
      headerIndex = i;
      break;
    }
  }

  const headerRow = rawData[headerIndex].map((c: any) => String(c || '').trim().toLowerCase());
  const getCol = (...aliases: string[]): number =>
    headerRow.findIndex(h => aliases.some(alias => h.includes(alias.toLowerCase())));

  const nameCol = getCol('اسم الخادم', 'الاسم', 'الخادم', 'name');
  const stageCol = getCol('المرحلة الخدمية', 'المرحلة', 'الفصل', 'stage', 'الخدمة');
  const roleCol = getCol('الصفة', 'الدور', 'المنصب', 'role');
  const phoneCol = getCol('رقم التليفون', 'التليفون', 'موبايل', 'هاتف', 'phone');
  const birthDateCol = getCol('تاريخ الميلاد', 'الميلاد', 'birthdate', 'dob');
  const birthMonthCol = getCol('شهر الميلاد', 'شهر');
  const areaCol = getCol('المنطقة', 'السكن', 'العنوان', 'area');
  const notesCol = getCol('ملاحظات', 'notes');

  if (nameCol === -1) {
    throw new Error('لم يتم التعرف على عمود "اسم الخادم" في ملف الإكسيل. يرجى التأكد من ترويسة الأعمدة.');
  }

  const parsedList: ParsedServantExcelRow[] = [];

  for (let r = headerIndex + 1; r < rawData.length; r++) {
    const row = rawData[r];
    if (!row || row.length === 0) continue;

    const name = String(row[nameCol] || '').trim();
    if (!name || name.length < 2) continue;

    const rawStage = stageCol !== -1 ? String(row[stageCol] || '').trim() : '';
    const assignedStage = normalizeStageName(rawStage, existingStageNames);

    const rawRole = roleCol !== -1 ? String(row[roleCol] || '').trim() : '';
    const roleKey = normalizeStageKey(rawRole);
    let roleType: ParsedServantExcelRow['roleType'] = 'crew';
    if (isUnassignedStageLabel(assignedStage)) {
      roleType = 'general_dock';
    } else if (roleKey.includes('مساعد')) {
      roleType = 'first_mate';
    } else if (roleKey.includes('امين مرحلة') || roleKey.includes('امين فصل') || roleKey.includes('امين')) {
      roleType = 'captain';
    } else if (roleKey.includes('عام')) {
      roleType = 'general_dock';
    }

    let birthDate = birthDateCol !== -1 ? String(row[birthDateCol] || '').trim() : '';
    if (/^\d{5}$/.test(birthDate)) {
      try {
        const serial = parseInt(birthDate, 10);
        const jsDate = new Date(Math.round((serial - 25569) * 86400 * 1000));
        birthDate = jsDate.toISOString().split('T')[0];
      } catch {
        // ignore serial conversion failure
      }
    }

    const parsedDate = parseBirthDateParts(birthDate, 1);
    const rawMonth = birthMonthCol !== -1 ? parseInt(String(row[birthMonthCol] || ''), 10) : NaN;
    const birthMonth = birthDate
      ? parsedDate.month
      : !Number.isNaN(rawMonth) && rawMonth >= 1 && rawMonth <= 12
      ? rawMonth
      : 1;

    const phone = phoneCol !== -1 ? String(row[phoneCol] || '').trim() : '';
    const area = areaCol !== -1 ? String(row[areaCol] || '').trim() : '';
    const notes = notesCol !== -1 ? String(row[notesCol] || '').trim() : '';

    parsedList.push({
      name,
      assignedStage,
      roleType,
      roleTitle: rawRole || undefined,
      phone,
      birthDate: birthDate || '1995-01-01',
      birthMonth,
      area: area || undefined,
      notes: notes || undefined
    });
  }

  return parsedList;
}

/**
 * Downloads a pre-formatted Excel template for importing servants
 */
export function downloadServantsExcelTemplate(): void {
  const sampleData = [
    {
      'اسم الخادم': 'بيتر جرجس فوزي',
      'المرحلة الخدمية': 'ابتدائي (ثالثة ورابعة)',
      'الصفة والدور': 'خادم',
      'رقم التليفون': '01223456789',
      'تاريخ الميلاد': '1998-04-12',
      'المنطقة / السكن': 'المعراج العلوي',
      'ملاحظات': 'مسؤول افتقاد فصل ثالثة'
    },
    {
      'اسم الخادم': 'مارينا هاني نصيف',
      'المرحلة الخدمية': 'إعدادي',
      'الصفة والدور': 'مساعد أمين مرحلة',
      'رقم التليفون': '01009876543',
      'تاريخ الميلاد': '1996-09-25',
      'المنطقة / السكن': 'المعراج السفلي',
      'ملاحظات': ''
    }
  ];

  const worksheet = XLSX.utils.json_to_sheet(sampleData);
  worksheet['!dir'] = 'rtl';
  worksheet['!cols'] = [
    { wch: 24 }, { wch: 22 }, { wch: 18 }, { wch: 15 },
    { wch: 14 }, { wch: 18 }, { wch: 28 }
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'نموذج كشف الخدام');
  XLSX.writeFile(workbook, 'نموذج_إضافة_خدام_جدد.xlsx');
}

/**
 * Exports supervisors & assistants directory to an authentic .xlsx spreadsheet
 */
export function exportSupervisorsToXLSX(supervisors: Supervisor[], label = 'عام'): void {
  const dataRows = supervisors.map((s, index) => {
    const isAssistant = Boolean(s.isAssistant || s.roleType === 'assistant_supervisor');
    return {
      'م': index + 1,
      'الاسم': s.name,
      'الدور / الصفة': isAssistant ? 'مساعد أمين مرحلة' : 'أمين مرحلة',
      'المرحلة المسئول عنها': s.supervisedStage || s.assignedStage || 'عامة',
      'رقم التليفون': s.phone || '',
      'تاريخ الميلاد': s.birthDate || '',
      'شهر الميلاد': s.birthMonth || '',
      'المنطقة / السكن': s.area || ''
    };
  });

  const worksheet = XLSX.utils.json_to_sheet(dataRows);
  worksheet['!dir'] = 'rtl';
  (worksheet as any)['!views'] = [{ rightToLeft: true }];
  worksheet['!cols'] = [
    { wch: 5 },
    { wch: 24 },
    { wch: 18 },
    { wch: 22 },
    { wch: 15 },
    { wch: 14 },
    { wch: 10 },
    { wch: 18 }
  ];

  const workbook = XLSX.utils.book_new();
  workbook.Workbook = { Views: [{ RTL: true }] };
  XLSX.utils.book_append_sheet(workbook, worksheet, 'كشف الأمناء');

  const todayStr = new Date().toISOString().split('T')[0];
  const safeLabel = label.replace(/[\/\\?%*:|"<>]/g, '_');
  XLSX.writeFile(workbook, `كشف_أمناء_الفصول_والمساعدين_${safeLabel}_${todayStr}.xlsx`);
}

// ============================================================================
// Unified Multi-Sheet Attendance Export (RTL Excel .xlsx)
// ============================================================================

const ARABIC_WEEKDAYS = [
  'الأحد',
  'الاثنين',
  'الثلاثاء',
  'الأربعاء',
  'الخميس',
  'الجمعة',
  'السبت'
];

export function formatArabicDayWithDate(dateStr: string): string {
  if (!dateStr) return '';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr.trim());
  if (!match) return dateStr;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const dt = new Date(year, month, day);
  if (Number.isNaN(dt.getTime())) return dateStr;
  return `${ARABIC_WEEKDAYS[dt.getDay()]} ${match[1]}-${match[2]}-${match[3]}`;
}

export interface AttendanceExportPerson {
  id: string;
  name: string;
  stageLabel: string;
}

export interface AttendanceExportServiceConfig {
  eventType: EventType;
  label: string;
  sheetName: string;
}

/**
 * Returns sorted unique YYYY-MM-DD dates recorded for a given targetType & eventType
 */
export function getRecordedAttendanceDates(
  attendance: AttendanceRecord[],
  targetType: 'child' | 'servant' | 'supervisor',
  eventType: EventType
): string[] {
  const dateSet = new Set<string>();
  for (const rec of attendance) {
    if (rec.targetType === targetType && rec.eventType === eventType && rec.date) {
      dateSet.add(rec.date);
    }
  }
  return Array.from(dateSet).sort((a, b) => a.localeCompare(b));
}

function autoFitSheetCols(rows: Record<string, string | number>[], headers: string[]): XLSX.ColInfo[] {
  return headers.map(header => {
    let maxLen = header.length;
    for (const row of rows) {
      const val = row[header];
      const len = val === undefined || val === null ? 0 : String(val).length;
      if (len > maxLen) maxLen = len;
    }
    return { wch: Math.min(Math.max(maxLen + 4, 10), 38) };
  });
}

function applyRtlToWorksheet(ws: XLSX.WorkSheet): void {
  ws['!dir'] = 'rtl';
  (ws as any)['!views'] = [{ rightToLeft: true }];
}

/**
 * Exports a unified RTL multi-sheet attendance workbook (.xlsx):
 * - One matrix sheet per selected service (columns: م، الاسم، المرحلة/الفصل، [اليوم YYYY-MM-DD...], إجمالي الحضور، إجمالي الغياب، نسبة الحضور %)
 * - One detailed sheet: "سجل الأيام التفصيلي" (اليوم / التاريخ، الاسم، المرحلة/الفصل، الخدمة، الحالة، ملاحظات)
 */
export function exportUnifiedAttendanceXLSX(params: {
  targetType: 'child' | 'servant' | 'supervisor';
  people: AttendanceExportPerson[];
  attendance: AttendanceRecord[];
  selectedServices: AttendanceExportServiceConfig[];
  stageLabel: string;
}): void {
  const { targetType, people, attendance, selectedServices, stageLabel } = params;
  const workbook = XLSX.utils.book_new();
  workbook.Workbook = { Views: [{ RTL: true }] };

  const personHeader =
    targetType === 'child'
      ? 'اسم المخدوم'
      : targetType === 'supervisor'
      ? 'اسم الأمين'
      : 'اسم الخادم';

  const detailedRows: Record<string, string | number>[] = [];

  for (const service of selectedServices) {
    const dates = getRecordedAttendanceDates(attendance, targetType, service.eventType);
    const recordByDate = new Map<string, AttendanceRecord['records']>();
    for (const rec of attendance) {
      if (rec.targetType === targetType && rec.eventType === service.eventType) {
        const prev = recordByDate.get(rec.date) || {};
        recordByDate.set(rec.date, { ...prev, ...(rec.records || {}) });
      }
    }

    const dateHeaders = dates.map(d => formatArabicDayWithDate(d));
    const headers = [
      'م',
      personHeader,
      'المرحلة / الفصل',
      ...dateHeaders,
      'إجمالي الحضور',
      'إجمالي الغياب',
      'نسبة الحضور %'
    ];

    const sheetRows: Record<string, string | number>[] = people.map((person, idx) => {
      let presentCount = 0;
      let absentCount = 0;

      const row: Record<string, string | number> = {
        'م': idx + 1,
        [personHeader]: person.name,
        'المرحلة / الفصل': person.stageLabel || '—'
      };

      dates.forEach((dateStr, dIdx) => {
        const colTitle = dateHeaders[dIdx];
        const entry = recordByDate.get(dateStr)?.[person.id];
        if (entry?.status === 'present') {
          presentCount++;
          row[colTitle] = 'حاضر';
        } else if (entry?.status === 'absent') {
          absentCount++;
          row[colTitle] = 'غائب';
        } else {
          row[colTitle] = '—';
        }

        if (entry?.status === 'present' || entry?.status === 'absent') {
          detailedRows.push({
            'اليوم / التاريخ': colTitle,
            'الاسم': person.name,
            'المرحلة / الفصل': person.stageLabel || '—',
            'الخدمة': service.label,
            'الحالة': entry.status === 'present' ? 'حاضر' : 'غائب',
            'ملاحظات': entry.note || ''
          });
        }
      });

      const recordedTotal = presentCount + absentCount;
      const ratePct = recordedTotal > 0 ? Math.round((presentCount / recordedTotal) * 100) : 0;

      row['إجمالي الحضور'] = presentCount;
      row['إجمالي الغياب'] = absentCount;
      row['نسبة الحضور %'] = recordedTotal > 0 ? `${ratePct}%` : '—';
      return row;
    });

    const worksheet =
      sheetRows.length > 0
        ? XLSX.utils.json_to_sheet(sheetRows, { header: headers })
        : XLSX.utils.aoa_to_sheet([headers]);

    applyRtlToWorksheet(worksheet);
    worksheet['!cols'] = autoFitSheetCols(sheetRows, headers);

    const safeSheetName = service.sheetName.slice(0, 31);
    XLSX.utils.book_append_sheet(workbook, worksheet, safeSheetName);
  }

  // Detailed log sheet ("سجل الأيام التفصيلي")
  const detailedHeaders = ['اليوم / التاريخ', 'الاسم', 'المرحلة / الفصل', 'الخدمة', 'الحالة', 'ملاحظات'];
  const detailedSheet =
    detailedRows.length > 0
      ? XLSX.utils.json_to_sheet(detailedRows, { header: detailedHeaders })
      : XLSX.utils.aoa_to_sheet([detailedHeaders]);

  applyRtlToWorksheet(detailedSheet);
  detailedSheet['!cols'] = autoFitSheetCols(detailedRows, detailedHeaders);
  XLSX.utils.book_append_sheet(workbook, detailedSheet, 'سجل الأيام التفصيلي');

  const todayStr = new Date().toISOString().split('T')[0];
  const groupPrefix =
    targetType === 'child'
      ? 'حضور_المخدومين'
      : targetType === 'supervisor'
      ? 'حضور_الأمناء'
      : 'حضور_الخدام';
  const safeStage = (stageLabel || 'الكل').replace(/[\/\\?%*:|"<>]/g, '_');
  XLSX.writeFile(workbook, `${groupPrefix}_${safeStage}_${todayStr}.xlsx`);
}
