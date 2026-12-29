/**
 * Smart Import & Duplicate Merge Engine for Children & Servants
 * - Flexible Arabic & English header alias matching
 * - Sensible defaults for missing fields (never invents fake birthdates)
 * - Smart duplicate detection & missing-field-only merge (never overwrites real data with defaults)
 * - Case-sensitive unique username generation compliant with cryptoUtils.validateUsername
 */
import * as XLSX from 'xlsx';
import { AppUser, Child, Servant, Stage } from '../types';
import { calculateExactAge, parseBirthDateParts } from './ageUtils';
import { formatLocalIsoDate } from './dateUtils';
import { generateRandomTempPassword } from './cryptoUtils';
import {
  isUnassignedStageLabel,
  normalizeStageKey,
  normalizeStageName,
  UNASSIGNED_STAGE_VALUE
} from './excelService';

export const DEFAULT_IMPORT_PHONE = '01000000000';
export const DEFAULT_IMPORT_ADDRESS = 'غير مسجل';

export type ImportRowStatus = 'new' | 'update' | 'skip';
export type TargetStageApplyMode = 'empty_only' | 'all_rows';

export interface SmartImportOptions {
  targetStageOverride?: string; // '' or 'auto' means auto-detect from file column
  applyStageMode?: TargetStageApplyMode;
}

export interface SmartChildRow {
  rowNumber: number;
  name: string;
  gender: 'boy' | 'girl';
  stage: Stage;
  stageFromColumn: boolean;
  age: number;
  birthDate: string; // '' when missing (never invent fake date)
  birthMonth: number;
  area: string;
  address: string;
  phone: string;
  parentName: string;
  parentRelation: string;
  parentPhone: string;
  parentJob: string;
  parent2Name?: string;
  parent2Relation?: string;
  parent2Phone?: string;
  parent2Job?: string;
  confessionFather?: string;
  notes?: string;
  defaultedFields: string[];
  rawProvided: {
    gender: boolean;
    phone: boolean;
    parentPhone: boolean;
    parentName: boolean;
    address: boolean;
    area: boolean;
    birthDate: boolean;
    confessionFather: boolean;
    notes: boolean;
  };
}

export interface SmartServantRow {
  rowNumber: number;
  name: string;
  assignedStage: string;
  assignedStages?: string[];
  stageFromColumn: boolean;
  roleType: 'captain' | 'first_mate' | 'crew' | 'general_dock';
  roleTitle?: string;
  phone: string;
  birthDate: string; // '' when missing
  birthMonth: number;
  area: string;
  job: string;
  confessionFather: string;
  notes: string;
  usernameInput?: string; // exact case-sensitive if present in file
  passwordInput?: string; // plaintext from file (will be SHA-256 hashed before save)
  generatedUsername?: string; // guaranteed unique valid Latin username
  generatedTempPassword?: string; // transient display only, hashed before Firestore write
  defaultedFields: string[];
  rawProvided: {
    phone: boolean;
    area: boolean;
    birthDate: boolean;
    job: boolean;
    confessionFather: boolean;
    notes: boolean;
    username: boolean;
    password: boolean;
  };
}

export interface ChildImportPlanRow {
  rowNumber: number;
  status: ImportRowStatus;
  incoming: SmartChildRow;
  existingId?: string;
  existingName?: string;
  matchReason?: string;
  patch?: Partial<Child>;
  updatedFields: string[];
  defaultedFields: string[];
}

export interface ServantImportPlanRow {
  rowNumber: number;
  status: ImportRowStatus;
  incoming: SmartServantRow;
  existingId?: string; // canonical user/servant ID
  existingName?: string;
  matchReason?: string;
  patch?: Partial<Servant>;
  updatedFields: string[];
  defaultedFields: string[];
}

// ============================================================================
// Normalization & Default Helpers
// ============================================================================

function normalizeArabicDigits(val: string): string {
  return (val || '').replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
}

function normalizeHeader(raw: string): string {
  return normalizeArabicDigits(String(raw ?? ''))
    .trim()
    .replace(/[\u064B-\u065F\u0670]/g, '') // strip Arabic diacritics
    .replace(/[إأآا]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[_/\\\-()]+/g, ' ')
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

export function normalizePersonName(raw: string): string {
  return normalizeArabicDigits(String(raw ?? ''))
    .trim()
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[إأآا]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

function cleanPhoneValue(raw: unknown): string {
  const str = normalizeArabicDigits(String(raw ?? '')).trim();
  if (!str) return '';
  // Preserve leading zero for Egyptian phones exported as numeric cells (e.g. 1223456789 -> 01223456789)
  const digits = str.replace(/[^\d+]/g, '');
  if (/^1[0125]\d{8}$/.test(digits)) {
    return `0${digits}`;
  }
  return str;
}

export function isPlaceholderOrEmpty(
  value: string | undefined | null,
  kind: 'phone' | 'address' | 'date' | 'text' = 'text'
): boolean {
  const v = (value ?? '').trim();
  if (!v) return true;
  if (v === '-' || v === '—' || v === 'N/A' || v === 'n/a' || v === 'null' || v === 'undefined') {
    return true;
  }
  if (kind === 'phone') {
    const digits = normalizeArabicDigits(v).replace(/\D/g, '');
    return !digits || digits === DEFAULT_IMPORT_PHONE || /^0+$/.test(digits);
  }
  if (kind === 'address') {
    const key = normalizeHeader(v);
    return key === 'غير مسجل' || key === 'لا يوجد' || key === 'غير محدد' || key === 'unknown';
  }
  if (kind === 'date') {
    return !v || v === '0000-00-00';
  }
  return false;
}

/**
 * Parses Excel serial dates, ISO dates, and DD/MM/YYYY into YYYY-MM-DD, returning '' if invalid/missing
 */
function parseFlexibleDate(raw: unknown): string {
  if (raw === null || raw === undefined || raw === '') return '';
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return formatLocalIsoDate(raw);
  }
  const str = normalizeArabicDigits(String(raw)).trim();
  if (!str) return '';

  // Excel serial number (e.g., 42869 or 35900.5)
  if (/^\d{4,6}(\.\d+)?$/.test(str)) {
    const serial = Math.floor(parseFloat(str));
    if (serial > 1000 && serial < 100000) {
      const jsDate = new Date(Math.round((serial - 25569) * 86400 * 1000));
      if (!Number.isNaN(jsDate.getTime())) {
        return formatLocalIsoDate(jsDate);
      }
    }
  }

  // YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = /^(\d{4})[\/\-.](\d{1,2})[\/\-.](\d{1,2})/.exec(str);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    if (y >= 1900 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = /^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})$/.exec(str);
  if (dmyMatch) {
    const d = Number(dmyMatch[1]);
    const m = Number(dmyMatch[2]);
    const y = Number(dmyMatch[3]);
    if (y >= 1900 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  return '';
}

function findColumnIndex(headers: string[], ...aliases: string[]): number {
  const normAliases = aliases.map(a => normalizeHeader(a));
  // 1. Exact match first
  for (const alias of normAliases) {
    const exactIdx = headers.findIndex(h => h === alias);
    if (exactIdx !== -1) return exactIdx;
  }
  // 2. Partial includes match
  for (const alias of normAliases) {
    const idx = headers.findIndex(h => h && (h.includes(alias) || (alias.length >= 4 && alias.includes(h) && h.length >= 3)));
    if (idx !== -1) return idx;
  }
  return -1;
}

function detectHeaderRow(rawData: unknown[][], hintKeywords: string[]): number {
  const normHints = hintKeywords.map(k => normalizeHeader(k));
  let bestIdx = 0;
  let bestScore = -1;
  const maxScan = Math.min(8, rawData.length);
  for (let i = 0; i < maxScan; i++) {
    const row = rawData[i];
    if (!Array.isArray(row)) continue;
    let score = 0;
    for (const cell of row) {
      const text = normalizeHeader(String(cell ?? ''));
      if (!text) continue;
      if (normHints.some(h => text.includes(h))) {
        score++;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  return bestScore > 0 ? bestIdx : 0;
}

// ============================================================================
// Arabic -> Valid Latin Username Generator (matches cryptoUtils.validateUsername)
// Allowed characters ONLY: a-z, A-Z, '.', '_' (NO digits, NO spaces, 3-30 chars)
// ============================================================================

const ARABIC_TO_LATIN_MAP: Record<string, string> = {
  أ: 'a', إ: 'e', آ: 'a', ا: 'a', ء: '', ؤ: 'o', ئ: 'e',
  ب: 'b', ت: 't', ث: 'th', ج: 'g', ح: 'h', خ: 'kh',
  د: 'd', ذ: 'z', ر: 'r', ز: 'z', س: 's', ش: 'sh',
  ص: 's', ض: 'd', ط: 't', ظ: 'z', ع: 'a', غ: 'gh',
  ف: 'f', ق: 'k', ك: 'k', ل: 'l', م: 'm', ن: 'n',
  ه: 'h', ة: 'a', و: 'w', ي: 'y', ى: 'a', لا: 'la'
};

function sanitizeUsernameChars(raw: string): string {
  const noSpaces = raw.replace(/\s+/g, '_');
  return noSpaces.replace(/[^a-zA-Z._]/g, '');
}

function transliterateToLatinBase(fullName: string): string {
  const parts = (fullName || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2);

  const converted = parts
    .map(word => {
      let out = '';
      for (const ch of word) {
        if (/[a-zA-Z]/.test(ch)) {
          out += ch.toLowerCase();
        } else if (ARABIC_TO_LATIN_MAP[ch] !== undefined) {
          out += ARABIC_TO_LATIN_MAP[ch];
        }
      }
      return out.replace(/[^a-z]/g, '');
    })
    .filter(Boolean);

  let base = converted.join('.');
  if (!base || base.length < 3) {
    base = 'servant_user';
  }
  return base.slice(0, 22);
}

const ALPHA_SUFFIXES = 'abcdefghijklmnopqrstuvwxyz';

function indexToAlphaSuffix(index: number): string {
  let n = index;
  let result = '';
  do {
    result = ALPHA_SUFFIXES[n % 26] + result;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return result;
}

export function generateUniqueServantUsername(
  fullName: string,
  takenExactSet: Set<string>,
  preferredRaw?: string
): string {
  // If file provided a username and it strictly passes character rules & uniqueness
  if (preferredRaw) {
    const exactTrimmed = preferredRaw.trim();
    const cleaned = sanitizeUsernameChars(exactTrimmed);
    if (cleaned.length >= 3 && cleaned.length <= 30 && exactTrimmed === cleaned && !takenExactSet.has(cleaned)) {
      takenExactSet.add(cleaned);
      return cleaned;
    }
    if (cleaned.length >= 3) {
      const candidateBase = cleaned.slice(0, 22);
      if (!takenExactSet.has(candidateBase)) {
        takenExactSet.add(candidateBase);
        return candidateBase;
      }
      for (let i = 0; i < 500; i++) {
        const candidate = `${candidateBase}_${indexToAlphaSuffix(i)}`.slice(0, 30);
        if (!takenExactSet.has(candidate)) {
          takenExactSet.add(candidate);
          return candidate;
        }
      }
    }
  }

  const base = transliterateToLatinBase(fullName);
  if (!takenExactSet.has(base)) {
    takenExactSet.add(base);
    return base;
  }
  for (let i = 0; i < 1000; i++) {
    const suffix = indexToAlphaSuffix(i);
    const candidate = `${base}_${suffix}`.slice(0, 30);
    if (!takenExactSet.has(candidate)) {
      takenExactSet.add(candidate);
      return candidate;
    }
  }
  const fallback = `srv_${indexToAlphaSuffix(takenExactSet.size + 100)}`;
  takenExactSet.add(fallback);
  return fallback;
}

// ============================================================================
// File Parsing: Children (Smart Flexible Parsing + Defaults)
// ============================================================================

export async function parseSmartChildrenFile(
  file: File,
  existingStageNames: string[],
  options: SmartImportOptions = {}
): Promise<SmartChildRow[]> {
  const arrayBuffer = await file.arrayBuffer();
  const workbook = XLSX.read(arrayBuffer, { type: 'array', cellDates: false });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    throw new Error('ملف Excel لا يحتوي على أي أوراق عمل.');
  }
  const worksheet = workbook.Sheets[firstSheetName];
  const rawData: unknown[][] = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: '' });

  if (!rawData || rawData.length < 2) {
    throw new Error('الملف فارغ أو لا يحتوي على صفوف بيانات كافية.');
  }

  const headerIndex = detectHeaderRow(rawData, [
    'اسم', 'المخدوم', 'الطالب', 'name', 'fullname', 'full name', 'phone', 'تليفون', 'هاتف', 'المرحله', 'الفصل', 'grade', 'class'
  ]);
  const headers = (rawData[headerIndex] || []).map(c => normalizeHeader(String(c ?? '')));

  const nameCol = findColumnIndex(headers, 'الاسم الكامل للمخدوم', 'اسم المخدوم', 'اسم الطالب', 'اسم الولد', 'الاسم الكامل', 'full name', 'fullname', 'student name', 'name', 'الاسم');
  if (nameCol === -1) {
    throw new Error('لم يتم العثور على عمود الاسم (مثل: الاسم / اسم المخدوم / Name).');
  }

  const genderCol = findColumnIndex(headers, 'النوع', 'الجنس', 'gender', 'sex');
  const stageCol = findColumnIndex(headers, 'المرحله الدراسيه', 'المرحله', 'الفصل', 'الصف', 'المجموعه', 'grade', 'stage', 'class', 'group', 'category');
  const ageCol = findColumnIndex(headers, 'السن', 'العمر', 'age');
  const birthDateCol = findColumnIndex(headers, 'تاريخ الميلاد', 'الميلاد', 'birthdate', 'birth date', 'dob', 'birthday');
  const addressCol = findColumnIndex(headers, 'العنوان', 'عنوان السكن', 'السكن', 'address');
  const areaCol = findColumnIndex(headers, 'المنطقه', 'الحي', 'area', 'district', 'neighborhood');
  const phoneCol = findColumnIndex(headers, 'تليفون المخدوم', 'تليفون الولد', 'رقم الولد', 'موبايل الولد', 'تليفون', 'موبايل', 'هاتف', 'رقم الهاتف', 'phone', 'mobile', 'tel');
  const confessionFatherCol = findColumnIndex(headers, 'اب الاعتراف', 'أب الاعتراف', 'الاب الروحي', 'confession father', 'father');

  const parentNameCol = findColumnIndex(headers, 'اسم ولي الامر 1', 'ولي الامر 1', 'اسم الاب', 'الوالد', 'الاب', 'parent name', 'parent 1', 'guardian', 'ولي الامر');
  const parentRelationCol = findColumnIndex(headers, 'صله القرابه 1', 'صله 1', 'relation 1', 'صله القرابه');
  const parentPhoneCol = findColumnIndex(headers, 'تليفون ولي الامر 1', 'موبايل ولي الامر 1', 'رقم ولي الامر 1', 'تليفون ولي الامر', 'هاتف ولي الامر', 'تليفون الاب', 'parent phone 1', 'parent phone', 'guardian phone');
  const parentJobCol = findColumnIndex(headers, 'مهنه ولي الامر 1', 'وظيفه ولي الامر 1', 'وظيفه الاب', 'مهنه 1', 'parent job');

  const parent2NameCol = findColumnIndex(headers, 'اسم ولي الامر 2', 'ولي الامر 2', 'اسم الام', 'الام', 'parent 2', 'mother');
  const parent2RelationCol = findColumnIndex(headers, 'صله القرابه 2', 'صله 2', 'relation 2');
  const parent2PhoneCol = findColumnIndex(headers, 'تليفون ولي الامر 2', 'موبايل ولي الامر 2', 'رقم ولي الامر 2', 'تليفون الام', 'parent phone 2', 'mother phone');
  const parent2JobCol = findColumnIndex(headers, 'مهنه ولي الامر 2', 'وظيفه ولي الامر 2', 'وظيفه الام', 'مهنه 2');
  const notesCol = findColumnIndex(headers, 'ملاحظات الخدمه والافتقاد', 'ملاحظات', 'افتقاد', 'notes', 'note', 'remarks');

  const targetOverride = (options.targetStageOverride && options.targetStageOverride !== 'auto')
    ? options.targetStageOverride.trim()
    : '';
  const applyMode: TargetStageApplyMode = options.applyStageMode || 'empty_only';

  const parsedRows: SmartChildRow[] = [];

  for (let r = headerIndex + 1; r < rawData.length; r++) {
    const row = rawData[r];
    if (!Array.isArray(row) || row.length === 0) continue;

    const name = String(row[nameCol] ?? '').trim();
    if (!name || name.length < 2) continue;

    const defaultedFields: string[] = [];

    // Gender
    const rawGender = genderCol !== -1 ? normalizeHeader(String(row[genderCol] ?? '')) : '';
    const hasGender = Boolean(rawGender);
    const isGirl =
      rawGender.includes('بنت') ||
      rawGender.includes('انثي') ||
      rawGender.includes('انثى') ||
      rawGender === 'girl' ||
      rawGender === 'female' ||
      rawGender === 'f';
    const gender: 'boy' | 'girl' = isGirl ? 'girl' : 'boy';
    if (!hasGender) {
      defaultedFields.push('النوع (افتراضي)');
    }

    // Stage / Grade resolution with target selector override
    const rawStage = stageCol !== -1 ? String(row[stageCol] ?? '').trim() : '';
    const hasStageInColumn = Boolean(rawStage && !isUnassignedStageLabel(rawStage));
    let finalStage: Stage;
    let stageFromColumn = false;

    if (targetOverride && applyMode === 'all_rows') {
      finalStage = targetOverride;
    } else if (hasStageInColumn) {
      finalStage = normalizeStageName(rawStage, existingStageNames);
      stageFromColumn = true;
    } else if (targetOverride) {
      finalStage = targetOverride;
    } else {
      finalStage = UNASSIGNED_STAGE_VALUE;
      defaultedFields.push('المرحلة (تحت التوزيع)');
    }

    // Birthdate — keep BLANK if not provided (never invent fake dates!)
    const rawBirthDate = birthDateCol !== -1 ? row[birthDateCol] : '';
    const birthDate = parseFlexibleDate(rawBirthDate);
    const hasBirthDate = Boolean(birthDate);
    let birthMonth = 0;
    if (birthDate) {
      birthMonth = parseBirthDateParts(birthDate, 0).month;
    }

    // Age
    const rawAgeVal = ageCol !== -1 ? parseInt(normalizeArabicDigits(String(row[ageCol] ?? '')), 10) : NaN;
    const age = birthDate
      ? calculateExactAge(birthDate, Number.isNaN(rawAgeVal) ? 0 : rawAgeVal)
      : (!Number.isNaN(rawAgeVal) && rawAgeVal > 0 ? rawAgeVal : 0);

    // Phones
    const rawChildPhone = phoneCol !== -1 ? cleanPhoneValue(row[phoneCol]) : '';
    const rawParentPhone = parentPhoneCol !== -1 ? cleanPhoneValue(row[parentPhoneCol]) : '';
    const hasRealChildPhone = !isPlaceholderOrEmpty(rawChildPhone, 'phone');
    const hasRealParentPhone = !isPlaceholderOrEmpty(rawParentPhone, 'phone');

    const phone = hasRealChildPhone
      ? rawChildPhone
      : (hasRealParentPhone ? rawParentPhone : DEFAULT_IMPORT_PHONE);
    const parentPhone = hasRealParentPhone
      ? rawParentPhone
      : (hasRealChildPhone ? rawChildPhone : DEFAULT_IMPORT_PHONE);

    if (!hasRealChildPhone && !hasRealParentPhone) {
      defaultedFields.push(`الهاتف (${DEFAULT_IMPORT_PHONE})`);
    }

    // Address / Area
    const rawAddress = addressCol !== -1 ? String(row[addressCol] ?? '').trim() : '';
    const rawArea = areaCol !== -1 ? String(row[areaCol] ?? '').trim() : '';
    const hasRealAddress = !isPlaceholderOrEmpty(rawAddress, 'address');
    const hasRealArea = !isPlaceholderOrEmpty(rawArea, 'address');

    const address = hasRealAddress ? rawAddress : (hasRealArea ? rawArea : DEFAULT_IMPORT_ADDRESS);
    const area = hasRealArea ? rawArea : (hasRealAddress ? rawAddress : DEFAULT_IMPORT_ADDRESS);

    if (!hasRealAddress && !hasRealArea) {
      defaultedFields.push(`العنوان (${DEFAULT_IMPORT_ADDRESS})`);
    }

    // Parents
    const rawParentName = parentNameCol !== -1 ? String(row[parentNameCol] ?? '').trim() : '';
    const hasParentName = Boolean(rawParentName);
    const parentName = hasParentName ? rawParentName : '';
    const parentRelation = parentRelationCol !== -1
      ? String(row[parentRelationCol] ?? '').trim() || 'الأب'
      : 'الأب';
    const parentJob = parentJobCol !== -1 ? String(row[parentJobCol] ?? '').trim() : '';

    const parent2Name = parent2NameCol !== -1 ? String(row[parent2NameCol] ?? '').trim() : '';
    const parent2Relation = parent2RelationCol !== -1
      ? String(row[parent2RelationCol] ?? '').trim() || (parent2Name ? 'الأم' : '')
      : (parent2Name ? 'الأم' : '');
    const parent2Phone = parent2PhoneCol !== -1 ? cleanPhoneValue(row[parent2PhoneCol]) : '';
    const parent2Job = parent2JobCol !== -1 ? String(row[parent2JobCol] ?? '').trim() : '';

    const confessionFather = confessionFatherCol !== -1 ? String(row[confessionFatherCol] ?? '').trim() : '';
    const notes = notesCol !== -1 ? String(row[notesCol] ?? '').trim() : '';

    parsedRows.push({
      rowNumber: r + 1,
      name,
      gender,
      stage: finalStage,
      stageFromColumn,
      age,
      birthDate,
      birthMonth,
      area,
      address,
      phone,
      parentName,
      parentRelation,
      parentPhone,
      parentJob,
      parent2Name: parent2Name || undefined,
      parent2Relation: parent2Relation || undefined,
      parent2Phone: parent2Phone || undefined,
      parent2Job: parent2Job || undefined,
      confessionFather: confessionFather || undefined,
      notes: notes || undefined,
      defaultedFields,
      rawProvided: {
        gender: hasGender,
        phone: hasRealChildPhone,
        parentPhone: hasRealParentPhone,
        parentName: hasParentName,
        address: hasRealAddress,
        area: hasRealArea,
        birthDate: hasBirthDate,
        confessionFather: Boolean(confessionFather),
        notes: Boolean(notes)
      }
    });
  }

  return parsedRows;
}

// ============================================================================
// File Parsing: Servants (Smart Flexible Parsing + Credentials + Defaults)
// ============================================================================

export async function parseSmartServantsFile(
  file: File,
  existingStageNames: string[],
  options: SmartImportOptions = {}
): Promise<SmartServantRow[]> {
  const arrayBuffer = await file.arrayBuffer();
  const workbook = XLSX.read(arrayBuffer, { type: 'array', cellDates: false });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    throw new Error('ملف Excel لا يحتوي على أي أوراق عمل.');
  }
  const worksheet = workbook.Sheets[firstSheetName];
  const rawData: unknown[][] = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: '' });

  if (!rawData || rawData.length < 2) {
    throw new Error('الملف فارغ أو لا يحتوي على صفوف بيانات كافية.');
  }

  const headerIndex = detectHeaderRow(rawData, [
    'اسم', 'خادم', 'name', 'fullname', 'username', 'مستخدم', 'phone', 'تليفون', 'هاتف', 'المرحله', 'الفصل', 'role', 'الصفه'
  ]);
  const headers = (rawData[headerIndex] || []).map(c => normalizeHeader(String(c ?? '')));

  const nameCol = findColumnIndex(headers, 'اسم الخادم', 'الاسم الكامل', 'اسم', 'full name', 'fullname', 'servant name', 'name');
  if (nameCol === -1) {
    throw new Error('لم يتم العثور على عمود الاسم (مثل: اسم الخادم / الاسم / Name).');
  }

  const stageCol = findColumnIndex(headers, 'المرحله الخدميه', 'المرحله', 'الفصل', 'المجموعه', 'الخدمه', 'stage', 'grade', 'class', 'group', 'category');
  const roleCol = findColumnIndex(headers, 'الصفه والدور', 'الصفه', 'الدور', 'المنصب', 'role', 'title', 'position');
  const phoneCol = findColumnIndex(headers, 'رقم التليفون', 'التليفون', 'موبايل', 'هاتف', 'رقم الهاتف', 'phone', 'mobile', 'tel');
  const birthDateCol = findColumnIndex(headers, 'تاريخ الميلاد', 'الميلاد', 'birthdate', 'birth date', 'dob', 'birthday');
  const areaCol = findColumnIndex(headers, 'المنطقه السكن', 'العنوان', 'السكن', 'المنطقه', 'address', 'area');
  const jobCol = findColumnIndex(headers, 'الوظيفه', 'المهنه', 'العمل', 'job', 'profession');
  const confessionFatherCol = findColumnIndex(headers, 'اب الاعتراف', 'أب الاعتراف', 'confession father');
  const notesCol = findColumnIndex(headers, 'ملاحظات', 'notes', 'note', 'remarks');
  const usernameCol = findColumnIndex(headers, 'اسم المستخدم', 'username', 'user name', 'login');
  const passwordCol = findColumnIndex(headers, 'كلمه المرور', 'كلمه السر', 'الباسورد', 'password', 'pass');

  const targetOverride = (options.targetStageOverride && options.targetStageOverride !== 'auto')
    ? options.targetStageOverride.trim()
    : '';
  const applyMode: TargetStageApplyMode = options.applyStageMode || 'empty_only';

  const parsedRows: SmartServantRow[] = [];

  for (let r = headerIndex + 1; r < rawData.length; r++) {
    const row = rawData[r];
    if (!Array.isArray(row) || row.length === 0) continue;

    const name = String(row[nameCol] ?? '').trim();
    if (!name || name.length < 2) continue;

    const defaultedFields: string[] = [];

    // Stage resolution
    const rawStage = stageCol !== -1 ? String(row[stageCol] ?? '').trim() : '';
    const hasStageInColumn = Boolean(rawStage && !isUnassignedStageLabel(rawStage));
    let assignedStage: string;
    let stageFromColumn = false;

    if (targetOverride && applyMode === 'all_rows') {
      assignedStage = targetOverride;
    } else if (hasStageInColumn) {
      assignedStage = normalizeStageName(rawStage, existingStageNames);
      stageFromColumn = true;
    } else if (targetOverride) {
      assignedStage = targetOverride;
    } else {
      assignedStage = UNASSIGNED_STAGE_VALUE;
      defaultedFields.push('المرحلة (تحت التوزيع)');
    }

    // Role
    const rawRole = roleCol !== -1 ? String(row[roleCol] ?? '').trim() : '';
    const roleKey = normalizeStageKey(rawRole);
    let roleType: SmartServantRow['roleType'] = 'crew';
    if (isUnassignedStageLabel(assignedStage)) {
      roleType = 'general_dock';
    } else if (roleKey.includes('مساعد')) {
      roleType = 'first_mate';
    } else if (roleKey.includes('امين')) {
      roleType = 'captain';
    } else if (roleKey.includes('عام')) {
      roleType = 'general_dock';
    }

    // Phone
    const rawPhone = phoneCol !== -1 ? cleanPhoneValue(row[phoneCol]) : '';
    const hasRealPhone = !isPlaceholderOrEmpty(rawPhone, 'phone');
    const phone = hasRealPhone ? rawPhone : DEFAULT_IMPORT_PHONE;
    if (!hasRealPhone) {
      defaultedFields.push(`الهاتف (${DEFAULT_IMPORT_PHONE})`);
    }

    // Address / Area
    const rawArea = areaCol !== -1 ? String(row[areaCol] ?? '').trim() : '';
    const hasRealArea = !isPlaceholderOrEmpty(rawArea, 'address');
    const area = hasRealArea ? rawArea : DEFAULT_IMPORT_ADDRESS;
    if (!hasRealArea) {
      defaultedFields.push(`العنوان (${DEFAULT_IMPORT_ADDRESS})`);
    }

    // Birthdate — keep BLANK if missing (never invent fake date)
    const rawBirthDate = birthDateCol !== -1 ? row[birthDateCol] : '';
    const birthDate = parseFlexibleDate(rawBirthDate);
    const hasBirthDate = Boolean(birthDate);
    const birthMonth = birthDate ? parseBirthDateParts(birthDate, 0).month : 0;

    // Optional fields
    const job = jobCol !== -1 ? String(row[jobCol] ?? '').trim() : '';
    const confessionFather = confessionFatherCol !== -1 ? String(row[confessionFatherCol] ?? '').trim() : '';
    const notes = notesCol !== -1 ? String(row[notesCol] ?? '').trim() : '';

    // Credentials (strict case-sensitive username!)
    const rawUsername = usernameCol !== -1 ? String(row[usernameCol] ?? '').trim() : '';
    const rawPassword = passwordCol !== -1 ? String(row[passwordCol] ?? '').trim() : '';
    if (!rawUsername) {
      defaultedFields.push('اسم المستخدم (توليد تلقائي)');
    }
    if (!rawPassword) {
      defaultedFields.push('كلمة المرور (توليد وتشفير SHA-256)');
    }

    parsedRows.push({
      rowNumber: r + 1,
      name,
      assignedStage,
      stageFromColumn,
      roleType,
      roleTitle: rawRole || undefined,
      phone,
      birthDate,
      birthMonth,
      area,
      job,
      confessionFather,
      notes,
      usernameInput: rawUsername || undefined,
      passwordInput: rawPassword || undefined,
      defaultedFields,
      rawProvided: {
        phone: hasRealPhone,
        area: hasRealArea,
        birthDate: hasBirthDate,
        job: Boolean(job),
        confessionFather: Boolean(confessionFather),
        notes: Boolean(notes),
        username: Boolean(rawUsername),
        password: Boolean(rawPassword)
      }
    });
  }

  return parsedRows;
}

// ============================================================================
// Duplicate Detection & Missing-Field-Only Merge Classifiers
// ============================================================================

export function classifyChildImportRows(
  rows: SmartChildRow[],
  existingChildren: Child[]
): ChildImportPlanRow[] {
  // Index existing records by normalized name + normalized stage
  const byNameAndStage = new Map<string, Child>();
  const byNameOnly = new Map<string, Child[]>();

  for (const child of existingChildren) {
    const nName = normalizePersonName(child.name);
    const nStage = normalizeStageKey(child.stage || '');
    if (!nName) continue;
    byNameAndStage.set(`${nName}||${nStage}`, child);
    const list = byNameOnly.get(nName) || [];
    list.push(child);
    byNameOnly.set(nName, list);
  }

  const seenBatchKeys = new Set<string>();

  return rows.map(row => {
    const nName = normalizePersonName(row.name);
    const nStage = normalizeStageKey(row.stage || '');
    const batchKey = `${nName}||${nStage}`;

    // Deduplicate duplicates INSIDE the same uploaded sheet
    if (seenBatchKeys.has(batchKey)) {
      return {
        rowNumber: row.rowNumber,
        status: 'skip',
        incoming: row,
        matchReason: 'مكرر داخل نفس الملف',
        updatedFields: [],
        defaultedFields: []
      };
    }

    // Look for existing match: exact normalized (name + stage), OR same name if incoming stage is unassigned
    let existing = byNameAndStage.get(batchKey);
    let matchReason = 'مطابقة بالاسم والمرحلة';

    if (!existing && isUnassignedStageLabel(row.stage)) {
      const candidates = byNameOnly.get(nName);
      if (candidates && candidates.length === 1) {
        existing = candidates[0];
        matchReason = 'مطابقة بالاسم';
      }
    }

    if (!existing) {
      seenBatchKeys.add(batchKey);
      return {
        rowNumber: row.rowNumber,
        status: 'new',
        incoming: row,
        updatedFields: [],
        defaultedFields: row.defaultedFields
      };
    }

    // Merge ONLY missing/default fields on existing record — NEVER overwrite existing real data!
    const patch: Partial<Child> = {};
    const updatedFields: string[] = [];

    if (row.rawProvided.phone && isPlaceholderOrEmpty(existing.phone, 'phone')) {
      patch.phone = row.phone;
      updatedFields.push('الهاتف');
    }
    if (row.rawProvided.parentPhone && isPlaceholderOrEmpty(existing.parentPhone, 'phone')) {
      patch.parentPhone = row.parentPhone;
      updatedFields.push('هاتف ولي الأمر');
    }
    if (row.rawProvided.parentName && isPlaceholderOrEmpty(existing.parentName, 'text')) {
      patch.parentName = row.parentName;
      if (row.parentRelation) patch.parentRelation = row.parentRelation;
      updatedFields.push('اسم ولي الأمر');
    }
    if (row.parentJob && isPlaceholderOrEmpty(existing.parentJob, 'text')) {
      patch.parentJob = row.parentJob;
      updatedFields.push('وظيفة ولي الأمر');
    }
    if (row.parent2Name && isPlaceholderOrEmpty(existing.parent2Name, 'text')) {
      patch.parent2Name = row.parent2Name;
      if (row.parent2Relation) patch.parent2Relation = row.parent2Relation;
      updatedFields.push('ولي الأمر (2)');
    }
    if (row.parent2Phone && !isPlaceholderOrEmpty(row.parent2Phone, 'phone') && isPlaceholderOrEmpty(existing.parent2Phone, 'phone')) {
      patch.parent2Phone = row.parent2Phone;
      updatedFields.push('هاتف ولي الأمر (2)');
    }
    if (row.rawProvided.address && isPlaceholderOrEmpty(existing.address, 'address')) {
      patch.address = row.address;
      updatedFields.push('العنوان');
    }
    if (row.rawProvided.area && isPlaceholderOrEmpty(existing.area, 'address')) {
      patch.area = row.area;
      updatedFields.push('المنطقة');
    }
    if (row.rawProvided.birthDate && isPlaceholderOrEmpty(existing.birthDate, 'date')) {
      patch.birthDate = row.birthDate;
      patch.birthMonth = row.birthMonth;
      if (row.age > 0) patch.age = row.age;
      updatedFields.push('تاريخ الميلاد');
    }
    if (row.rawProvided.confessionFather && isPlaceholderOrEmpty(existing.confessionFather, 'text')) {
      patch.confessionFather = row.confessionFather;
      updatedFields.push('أب الاعتراف');
    }
    if (row.rawProvided.notes && isPlaceholderOrEmpty(existing.notes, 'text')) {
      patch.notes = row.notes;
      updatedFields.push('ملاحظات');
    }
    // Fill stage if existing child was unassigned and file provides a real stage
    if (!isUnassignedStageLabel(row.stage) && isUnassignedStageLabel(existing.stage)) {
      patch.stage = row.stage;
      updatedFields.push('المرحلة');
    }

    seenBatchKeys.add(batchKey);

    if (updatedFields.length > 0) {
      return {
        rowNumber: row.rowNumber,
        status: 'update',
        incoming: row,
        existingId: existing.id,
        existingName: existing.name,
        matchReason,
        patch,
        updatedFields,
        defaultedFields: []
      };
    }

    return {
      rowNumber: row.rowNumber,
      status: 'skip',
      incoming: row,
      existingId: existing.id,
      existingName: existing.name,
      matchReason,
      updatedFields: [],
      defaultedFields: []
    };
  });
}

export function classifyServantImportRows(
  rows: SmartServantRow[],
  existingServants: Servant[],
  existingUsers: AppUser[]
): ServantImportPlanRow[] {
  // Exact case-sensitive username map
  const userByExactUsername = new Map<string, AppUser>();
  const takenUsernames = new Set<string>();

  for (const u of existingUsers) {
    if (u.username) {
      const exact = u.username.trim();
      userByExactUsername.set(exact, u);
      takenUsernames.add(exact);
    }
  }

  const servantById = new Map<string, Servant>(existingServants.map(s => [s.id, s]));
  const servantByNameAndStage = new Map<string, Servant>();
  const servantByNameOnly = new Map<string, Servant[]>();

  for (const s of existingServants) {
    const nName = normalizePersonName(s.name);
    const nStage = normalizeStageKey(s.assignedStage || '');
    if (!nName) continue;
    servantByNameAndStage.set(`${nName}||${nStage}`, s);
    const list = servantByNameOnly.get(nName) || [];
    list.push(s);
    servantByNameOnly.set(nName, list);
  }

  const seenBatchKeys = new Set<string>();

  return rows.map(row => {
    const nName = normalizePersonName(row.name);
    const nStage = normalizeStageKey(row.assignedStage || '');
    const exactUsername = row.usernameInput?.trim();
    const batchKey = exactUsername ? `u:${exactUsername}` : `n:${nName}||${nStage}`;

    if (seenBatchKeys.has(batchKey)) {
      return {
        rowNumber: row.rowNumber,
        status: 'skip',
        incoming: row,
        matchReason: 'مكرر داخل نفس الملف',
        updatedFields: [],
        defaultedFields: []
      };
    }

    // 1. Match by EXACT case-sensitive username
    let matchedServant: Servant | undefined;
    let matchedUser: AppUser | undefined;
    let matchReason = '';

    if (exactUsername) {
      const uMatch = userByExactUsername.get(exactUsername);
      if (uMatch) {
        matchedUser = uMatch;
        matchedServant = servantById.get(uMatch.id);
        matchReason = 'مطابقة باسم المستخدم';
      }
    }

    // 2. Fallback: Match by normalized fullName + stage (or name alone if stage is unassigned)
    if (!matchedServant && !matchedUser) {
      const nsMatch = servantByNameAndStage.get(`${nName}||${nStage}`);
      if (nsMatch) {
        matchedServant = nsMatch;
        matchedUser = existingUsers.find(u => u.id === nsMatch.id);
        matchReason = 'مطابقة بالاسم والمرحلة';
      } else if (isUnassignedStageLabel(row.assignedStage)) {
        const nameCandidates = servantByNameOnly.get(nName);
        if (nameCandidates && nameCandidates.length === 1) {
          matchedServant = nameCandidates[0];
          matchedUser = existingUsers.find(u => u.id === matchedServant!.id);
          matchReason = 'مطابقة بالاسم';
        }
      }
    }

    seenBatchKeys.add(batchKey);

    if (!matchedServant && !matchedUser) {
      const generatedUsername = generateUniqueServantUsername(
        row.name,
        takenUsernames,
        row.usernameInput
      );
      const generatedTempPassword = row.passwordInput?.trim() || generateRandomTempPassword(8);

      return {
        rowNumber: row.rowNumber,
        status: 'new',
        incoming: {
          ...row,
          generatedUsername,
          generatedTempPassword
        },
        updatedFields: [],
        defaultedFields: row.defaultedFields
      };
    }

    // Fill ONLY missing/default fields — never overwrite existing real data!
    const canonicalId = matchedUser?.id || matchedServant!.id;
    const currentPhone = matchedServant?.phone || matchedUser?.phone || '';
    const currentArea = matchedServant?.area || matchedUser?.area || '';
    const currentBirthDate = matchedServant?.birthDate || matchedUser?.birthDate || '';
    const currentJob = matchedServant?.job || matchedUser?.job || '';
    const currentConfessionFather = matchedServant?.confessionFather || matchedUser?.confessionFather || '';
    const currentNotes = matchedServant?.notes || matchedUser?.notes || '';
    const currentStage = matchedServant?.assignedStage || matchedUser?.assignedStage || '';

    const patch: Partial<Servant> = {};
    const updatedFields: string[] = [];

    if (row.rawProvided.phone && isPlaceholderOrEmpty(currentPhone, 'phone')) {
      patch.phone = row.phone;
      updatedFields.push('الهاتف');
    }
    if (row.rawProvided.area && isPlaceholderOrEmpty(currentArea, 'address')) {
      patch.area = row.area;
      updatedFields.push('العنوان');
    }
    if (row.rawProvided.birthDate && isPlaceholderOrEmpty(currentBirthDate, 'date')) {
      patch.birthDate = row.birthDate;
      patch.birthMonth = row.birthMonth;
      updatedFields.push('تاريخ الميلاد');
    }
    if (row.rawProvided.job && isPlaceholderOrEmpty(currentJob, 'text')) {
      patch.job = row.job;
      updatedFields.push('الوظيفة');
    }
    if (row.rawProvided.confessionFather && isPlaceholderOrEmpty(currentConfessionFather, 'text')) {
      patch.confessionFather = row.confessionFather;
      updatedFields.push('أب الاعتراف');
    }
    if (row.rawProvided.notes && isPlaceholderOrEmpty(currentNotes, 'text')) {
      patch.notes = row.notes;
      updatedFields.push('ملاحظات');
    }
    if (!isUnassignedStageLabel(row.assignedStage) && isUnassignedStageLabel(currentStage)) {
      patch.assignedStage = row.assignedStage;
      updatedFields.push('المرحلة');
    }

    if (updatedFields.length > 0) {
      return {
        rowNumber: row.rowNumber,
        status: 'update',
        incoming: row,
        existingId: canonicalId,
        existingName: matchedServant?.name || matchedUser?.name || row.name,
        matchReason,
        patch,
        updatedFields,
        defaultedFields: []
      };
    }

    return {
      rowNumber: row.rowNumber,
      status: 'skip',
      incoming: row,
      existingId: canonicalId,
      existingName: matchedServant?.name || matchedUser?.name || row.name,
      matchReason,
      updatedFields: [],
      defaultedFields: []
    };
  });
}

// ============================================================================
// Ready RTL Excel Templates Download
// ============================================================================

export function downloadSmartChildrenTemplate(): void {
  const sampleData = [
    {
      'الاسم الكامل للمخدوم': 'مينا كيرلس شفيق',
      'النوع': 'ولد',
      'المرحلة الدراسية': 'ابتدائي (ثالثة ورابعة)',
      'تاريخ الميلاد': '2017-05-14',
      'تليفون المخدوم': '01223456789',
      'العنوان': 'المعراج العلوي - شارع 10',
      'اسم ولي الأمر (1)': 'كيرلس شفيق',
      'صلة القرابة (1)': 'الأب',
      'تليفون ولي الأمر (1)': '01221112222',
      'مهنة ولي الأمر (1)': 'مهندس مدني',
      'اسم ولي الأمر (2)': 'مريم جرجس',
      'صلة القرابة (2)': 'الأم',
      'تليفون ولي الأمر (2)': '01223334444',
      'أب الاعتراف': 'أبونا يوحنا',
      'ملاحظات': 'شاطر ومواظب على مدارس الأحد'
    }
  ];

  const worksheet = XLSX.utils.json_to_sheet(sampleData);
  worksheet['!dir'] = 'rtl';
  (worksheet as any)['!views'] = [{ rightToLeft: true }];
  worksheet['!cols'] = [
    { wch: 24 }, { wch: 8 }, { wch: 22 }, { wch: 14 }, { wch: 15 },
    { wch: 24 }, { wch: 20 }, { wch: 12 }, { wch: 16 }, { wch: 18 },
    { wch: 20 }, { wch: 12 }, { wch: 16 }, { wch: 18 }, { wch: 28 }
  ];

  const workbook = XLSX.utils.book_new();
  workbook.Workbook = { Views: [{ RTL: true }] };
  XLSX.utils.book_append_sheet(workbook, worksheet, 'نموذج المخدومين');
  XLSX.writeFile(workbook, 'نموذج_استيراد_المخدومين.xlsx');
}

export function downloadSmartServantsTemplate(): void {
  const sampleData = [
    {
      'اسم الخادم': 'بيتر جرجس فوزي',
      'المرحلة الخدمية': 'ابتدائي (ثالثة ورابعة)',
      'الصفة والدور': 'خادم',
      'رقم التليفون': '01223456789',
      'العنوان': 'المعراج العلوي',
      'تاريخ الميلاد': '1998-04-12',
      'الوظيفة': 'مهندس',
      'أب الاعتراف': 'أبونا مرقس',
      'اسم المستخدم (Username)': 'peter.g',
      'كلمة المرور (Password)': '',
      'ملاحظات': 'مسؤول افتقاد'
    }
  ];

  const worksheet = XLSX.utils.json_to_sheet(sampleData);
  worksheet['!dir'] = 'rtl';
  (worksheet as any)['!views'] = [{ rightToLeft: true }];
  worksheet['!cols'] = [
    { wch: 24 }, { wch: 22 }, { wch: 16 }, { wch: 15 }, { wch: 22 },
    { wch: 14 }, { wch: 16 }, { wch: 16 }, { wch: 22 }, { wch: 22 }, { wch: 26 }
  ];

  const workbook = XLSX.utils.book_new();
  workbook.Workbook = { Views: [{ RTL: true }] };
  XLSX.utils.book_append_sheet(workbook, worksheet, 'نموذج الخدام');
  XLSX.writeFile(workbook, 'نموذج_استيراد_الخدام.xlsx');
}
