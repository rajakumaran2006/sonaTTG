import * as XLSX from "xlsx";
import { supabase } from "@/integrations/supabase/client";

export const LAB_PERIODS = [
  { id: 'P1', time: '9:00-9:55', startTime: '09:00', endTime: '09:55', slotNumber: 1 },
  { id: 'P2', time: '9:55-10:50', startTime: '09:55', endTime: '10:50', slotNumber: 2 },
  { id: 'P3', time: '11:05-12:00', startTime: '11:05', endTime: '12:00', slotNumber: 3 },
  { id: 'P4', time: '12:00-12:55', startTime: '12:00', endTime: '12:55', slotNumber: 4 },
  { id: 'P5', time: '1:55-2:50', startTime: '13:55', endTime: '14:50', slotNumber: 5 },
  { id: 'P6', time: '2:50-3:45', startTime: '14:50', endTime: '15:45', slotNumber: 6 },
  { id: 'P7', time: '3:55-4:50', startTime: '15:55', endTime: '16:50', slotNumber: 7 },
];

export const LAB_DAYS = [
  { name: 'Monday', short: 'Mon', value: 1 },
  { name: 'Tuesday', short: 'Tue', value: 2 },
  { name: 'Wednesday', short: 'Wed', value: 3 },
  { name: 'Thursday', short: 'Thu', value: 4 },
  { name: 'Friday', short: 'Fri', value: 5 },
  { name: 'Saturday', short: 'Sat', value: 6 },
];

export function parsePeriodSlots(periodInput: string | number): number[] {
  if (typeof periodInput === 'number') {
    return periodInput >= 1 && periodInput <= 7 ? [periodInput] : [];
  }
  const str = String(periodInput || '').trim().toUpperCase();
  if (!str) return [];

  // Range syntax: P1-P4, 1-4, P5-P7, etc.
  const rangeMatch = str.match(/(?:P)?(\d+)\s*[-–—to]+\s*(?:P)?(\d+)/i);
  if (rangeMatch) {
    const start = parseInt(rangeMatch[1], 10);
    const end = parseInt(rangeMatch[2], 10);
    if (start >= 1 && end <= 7 && start <= end) {
      const slots: number[] = [];
      for (let s = start; s <= end; s++) slots.push(s);
      return slots;
    }
  }

  // Comma or space separated: P1, P2, P3
  if (str.includes(',') || str.includes(' ')) {
    const parts = str.split(/[, ]+/).filter(Boolean);
    const slots: number[] = [];
    for (const p of parts) {
      const num = parseInt(p.replace(/[^0-9]/g, ''), 10);
      if (num >= 1 && num <= 7 && !slots.includes(num)) {
        slots.push(num);
      }
    }
    return slots.sort((a, b) => a - b);
  }

  // Single period: P1, 1, Period 1
  const single = parseInt(str.replace(/[^0-9]/g, ''), 10);
  if (single >= 1 && single <= 7) return [single];

  return [];
}

export function parseDayOfWeek(dayInput: string | number): number | null {
  if (typeof dayInput === 'number') {
    return dayInput >= 1 && dayInput <= 6 ? dayInput : null;
  }
  const clean = String(dayInput || '').trim().toLowerCase();
  if (!clean) return null;

  if (clean.startsWith('mon') || clean === '1') return 1;
  if (clean.startsWith('tue') || clean === '2') return 2;
  if (clean.startsWith('wed') || clean === '3') return 3;
  if (clean.startsWith('thu') || clean === '4') return 4;
  if (clean.startsWith('fri') || clean === '5') return 5;
  if (clean.startsWith('sat') || clean === '6') return 6;

  return null;
}

export function getDayName(dayOfWeek: number): string {
  const match = LAB_DAYS.find(d => d.value === dayOfWeek);
  return match?.name || `Day ${dayOfWeek}`;
}

export function normalizeYearString(yearInput: string | number): string {
  const str = String(yearInput || '').trim().toUpperCase();
  if (str === '1' || str === 'I' || str.includes('YEAR 1') || str.includes('YEAR I')) return 'I';
  if (str === '2' || str === 'II' || str.includes('YEAR 2') || str.includes('YEAR II')) return 'II';
  if (str === '3' || str === 'III' || str.includes('YEAR 3') || str.includes('YEAR III')) return 'III';
  if (str === '4' || str === 'IV' || str.includes('YEAR 4') || str.includes('YEAR IV')) return 'IV';
  return str;
}

export function normalizeSectionString(secInput: string | number): string {
  const str = String(secInput || '').trim().toUpperCase();
  const match = str.match(/[A-Z]/);
  return match ? match[0] : str;
}

export interface ParsedLabScheduleRow {
  rowNumber: number;
  rawLabName: string;
  matchedLabId?: string;
  matchedLabName?: string;
  rawDay: string;
  dayOfWeek: number | null;
  rawPeriods: string;
  slotNumbers: number[];
  departmentName: string;
  matchedDepartmentId?: string;
  year: string;
  section: string;
  subjectName: string;
  semesterType: 'odd' | 'even';
  isValid: boolean;
  errors: string[];
  warnings: string[];
  conflicts: Array<{
    type: 'lab_collision' | 'class_collision';
    description: string;
  }>;
}

/**
 * Downloads a complete, pre-filled Excel template for Lab Schedule Allocation.
 */
export async function downloadLabScheduleExcelTemplate(
  semesterType: 'odd' | 'even' = 'even',
  format: 'xlsx' | 'csv' = 'xlsx'
) {
  // 1. Fetch available labs, departments, and lab subjects from database for reference sheets
  const [labsRes, deptsRes, subjectsRes] = await Promise.all([
    (supabase as any).from('labs').select('id, name, lab_code, room_number, capacity, departments').order('name'),
    (supabase as any).from('departments').select('id, name').order('name'),
    (supabase as any).from('subjects').select('id, name, code, type, hours_per_week, year, tags, department_id, departments(name)').in('type', ['lab', 'project']).order('year').order('name')
  ]);

  const labs = labsRes.data || [];
  const departments = deptsRes.data || [];
  const allLabSubjects = (subjectsRes.data || []).filter((s: any) => {
    const isEven = (s.tags || []).some((t: string) => /even_sem|even\b/i.test(t));
    return semesterType === 'even' ? isEven : !isEven;
  });

  const deptMap = new Map<string, string>();
  departments.forEach((d: any) => deptMap.set(d.id, d.name));

  // Sample data tailored to current institution labs and subjects
  const firstLab = labs[0]?.name || "SoftSkills&Aptitude-III-Year";
  const firstLabCode = labs[0]?.lab_code || "SSA-III";
  const secondLab = labs[1]?.name || "IT COMPUTING LAB 1 - SLOT 1";
  const secondLabCode = labs[1]?.lab_code || "ICL1S1";

  const sampleRows = [
    {
      "Lab Name": firstLab,
      "Lab Code": firstLabCode,
      "Day": "Monday",
      "Periods": "P1-P4",
      "Department": "AIDS",
      "Year": "II",
      "Section": "A",
      "Subject Name": "Soft Skills - II (Integrated)",
      "Semester": semesterType.toUpperCase(),
    },
    {
      "Lab Name": firstLab,
      "Lab Code": firstLabCode,
      "Day": "Monday",
      "Periods": "P5-P7",
      "Department": "IT",
      "Year": "II",
      "Section": "B",
      "Subject Name": "Soft Skills - II (Integrated)",
      "Semester": semesterType.toUpperCase(),
    },
    {
      "Lab Name": secondLab,
      "Lab Code": secondLabCode,
      "Day": "Tuesday",
      "Periods": "P1-P3",
      "Department": "IT",
      "Year": "III",
      "Section": "A",
      "Subject Name": "Java Programming Laboratory",
      "Semester": semesterType.toUpperCase(),
    },
    {
      "Lab Name": secondLab,
      "Lab Code": secondLabCode,
      "Day": "Wednesday",
      "Periods": "P5-P7",
      "Department": "AIDS",
      "Year": "II",
      "Section": "A",
      "Subject Name": "Design and Analysis of Algorithms Lab",
      "Semester": semesterType.toUpperCase(),
    },
    {
      "Lab Name": secondLab,
      "Lab Code": secondLabCode,
      "Day": "Thursday",
      "Periods": "P1-P4",
      "Department": "IT",
      "Year": "II",
      "Section": "C",
      "Subject Name": "Operating Systems Lab (Integrated)",
      "Semester": semesterType.toUpperCase(),
    },
  ];

  if (format === 'csv') {
    const ws = XLSX.utils.json_to_sheet(sampleRows);
    const csv = XLSX.utils.sheet_to_csv(ws);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Lab_Schedule_Allocation_Template_${semesterType.toUpperCase()}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    return;
  }

  // Multi-sheet XLSX Workbook
  const wb = XLSX.utils.book_new();

  // Sheet 1: Main Template
  const templateWs = XLSX.utils.json_to_sheet(sampleRows);
  templateWs["!cols"] = [
    { wch: 34 }, // Lab Name
    { wch: 14 }, // Lab Code
    { wch: 14 }, // Day
    { wch: 12 }, // Periods
    { wch: 14 }, // Department
    { wch: 10 }, // Year
    { wch: 10 }, // Section
    { wch: 38 }, // Subject Name
    { wch: 12 }, // Semester
  ];
  XLSX.utils.book_append_sheet(wb, templateWs, "Lab Schedule Template");

  // Sheet 2: Guide & Instructions
  const guideRows = [
    {
      "Column Name": "Lab Name",
      "Required": "YES",
      "Format / Example": "e.g. SoftSkills&Aptitude-III-Year or IT COMPUTING LAB 1 - SLOT 1",
      "Description": "Exact name of the lab facility. Matches existing labs in the system. See 'Available Labs' sheet."
    },
    {
      "Column Name": "Lab Code",
      "Required": "OPTIONAL",
      "Format / Example": "e.g. SSA-III, ICL1S1",
      "Description": "Code of the lab. Used as secondary fallback if lab name varies."
    },
    {
      "Column Name": "Day",
      "Required": "YES",
      "Format / Example": "Monday, Tuesday, Wednesday, Thursday, Friday, Saturday (or Mon, Tue...)",
      "Description": "Day of the week on which the lab session takes place."
    },
    {
      "Column Name": "Periods",
      "Required": "YES",
      "Format / Example": "P1-P4 (4 hours), P1-P3 (3 hours), P5-P7 (3 hours), or P1, P2",
      "Description": "Continuous period range or single period. P1=9:00-9:55, P2=9:55-10:50, P3=11:05-12:00, P4=12:00-12:55, P5=1:55-2:50, P6=2:50-3:45, P7=3:55-4:50."
    },
    {
      "Column Name": "Department",
      "Required": "YES",
      "Format / Example": "AIDS, IT",
      "Description": "Department offering the class. Must match existing departments in the college."
    },
    {
      "Column Name": "Year",
      "Required": "YES",
      "Format / Example": "II, III, IV (or 2, 3, 4)",
      "Description": "Academic year of the class."
    },
    {
      "Column Name": "Section",
      "Required": "YES",
      "Format / Example": "A, B, C",
      "Description": "Section of the class."
    },
    {
      "Column Name": "Subject Name",
      "Required": "RECOMMENDED",
      "Format / Example": "e.g. Soft Skills - II (Integrated), Java Programming Laboratory",
      "Description": "Name of the lab subject. See 'Available Lab Subjects' sheet for the full list."
    },
    {
      "Column Name": "Semester",
      "Required": "OPTIONAL",
      "Format / Example": "EVEN or ODD",
      "Description": "Target semester. If left blank, defaults to the currently active semester in the system."
    }
  ];
  const guideWs = XLSX.utils.json_to_sheet(guideRows);
  guideWs["!cols"] = [{ wch: 16 }, { wch: 12 }, { wch: 42 }, { wch: 65 }];
  XLSX.utils.book_append_sheet(wb, guideWs, "Instructions & Guide");

  // Sheet 3: Available Labs Reference
  const labRefRows = labs.map((l: any) => {
    const deptNames = Array.isArray(l.departments)
      ? l.departments.map((id: string) => deptMap.get(id) || id).join(', ')
      : '';
    return {
      "Lab Name": l.name,
      "Lab Code": l.lab_code || "—",
      "Room Number": l.room_number || "—",
      "Capacity": l.capacity || 30,
      "Allowed Departments": deptNames || "All Departments"
    };
  });
  const labRefWs = XLSX.utils.json_to_sheet(labRefRows);
  labRefWs["!cols"] = [{ wch: 34 }, { wch: 14 }, { wch: 14 }, { wch: 12 }, { wch: 30 }];
  XLSX.utils.book_append_sheet(wb, labRefWs, "Available Labs");

  // Sheet 4: Available Lab Subjects Reference
  const subjRefRows = allLabSubjects.map((s: any) => ({
    "Department": s.departments?.name || "—",
    "Year": s.year || "—",
    "Subject Code": s.code || "—",
    "Subject Name": s.name,
    "Type": (s.type || "lab").toUpperCase(),
    "Hours / Week": s.hours_per_week || 2
  }));
  const subjRefWs = XLSX.utils.json_to_sheet(subjRefRows);
  subjRefWs["!cols"] = [{ wch: 14 }, { wch: 8 }, { wch: 14 }, { wch: 40 }, { wch: 10 }, { wch: 14 }];
  XLSX.utils.book_append_sheet(wb, subjRefWs, "Available Lab Subjects");

  XLSX.writeFile(wb, `Lab_Schedule_Allocation_Template_${semesterType.toUpperCase()}.xlsx`);
}

/**
 * Parses and validates an uploaded lab schedule spreadsheet buffer.
 */
export async function parseAndValidateLabScheduleFile(
  fileBuffer: ArrayBuffer,
  activeSemesterType: 'odd' | 'even'
): Promise<{
  rows: ParsedLabScheduleRow[];
  totalSlotsToCreate: number;
  validRowCount: number;
  invalidRowCount: number;
  conflictRowCount: number;
  labsInvolved: string[];
  classesInvolved: string[];
}> {
  // 1. Read workbook
  const wb = XLSX.read(fileBuffer, { type: 'array' });
  const sheetName = wb.SheetNames.find(n => {
    const lower = n.toLowerCase();
    return !lower.includes('guide') && !lower.includes('reference') && !lower.includes('instruction') && !lower.includes('available');
  }) || wb.SheetNames[0];
  const sheet = wb.Sheets[sheetName];
  if (!sheet) {
    throw new Error("No readable worksheet found in uploaded file.");
  }

  // 2. Read rows as JSON objects
  const rawRows: Record<string, any>[] = XLSX.utils.sheet_to_json(sheet, { defval: "" });
  if (!rawRows || rawRows.length === 0) {
    throw new Error("The uploaded spreadsheet is empty.");
  }

  // 3. Fetch reference data from database for validation
  const [labsRes, deptsRes, existingSchedulesRes, subjectsRes] = await Promise.all([
    (supabase as any).from('labs').select('id, name, lab_code, capacity'),
    (supabase as any).from('departments').select('id, name'),
    (supabase as any).from('lab_schedules').select('id, lab_id, day_of_week, slot_number, semester, academic_year, year, section, labs(name)'),
    (supabase as any).from('subjects').select('id, name, code, type, year, department_id, departments(name), tags').in('type', ['lab', 'project'])
  ]);

  const dbLabs = labsRes.data || [];
  const dbDepartments = deptsRes.data || [];
  const dbExistingSchedules = existingSchedulesRes.data || [];
  const dbSubjects = subjectsRes.data || [];

  // Helper normalizers
  const normalizeText = (t: any) => String(t || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');

  const parsedRows: ParsedLabScheduleRow[] = [];
  const internalLabSlots = new Map<string, number>(); // `${labId}:${day}:${period}` -> rowNumber
  const internalClassSlots = new Map<string, number>(); // `${dept}:${year}:${sec}:${day}:${period}` -> rowNumber

  const labsSet = new Set<string>();
  const classesSet = new Set<string>();
  let totalSlotsCount = 0;

  for (let idx = 0; idx < rawRows.length; idx++) {
    const raw = rawRows[idx];
    const rowNum = idx + 2; // 1-based row index accounting for header row

    // Normalize keys
    const rowMap: Record<string, any> = {};
    for (const [k, v] of Object.entries(raw)) {
      const cleanKey = k.trim().toLowerCase().replace(/[\s_.-]+/g, "");
      rowMap[cleanKey] = v;
    }

    const labNameRaw = String(rowMap['labname'] || rowMap['lab'] || rowMap['laboratory'] || rowMap['facility'] || '').trim();
    const labCodeRaw = String(rowMap['labcode'] || rowMap['code'] || '').trim();
    const dayRaw = String(rowMap['day'] || rowMap['dayofweek'] || rowMap['weekday'] || '').trim();
    const periodsRaw = String(rowMap['periods'] || rowMap['period'] || rowMap['hour'] || rowMap['hours'] || rowMap['slot'] || rowMap['slots'] || '').trim();
    const deptRaw = String(rowMap['department'] || rowMap['dept'] || rowMap['branch'] || '').trim();
    const yearRaw = String(rowMap['year'] || rowMap['yr'] || rowMap['classyear'] || '').trim();
    const secRaw = String(rowMap['section'] || rowMap['sec'] || '').trim();
    const subjectNameRaw = String(rowMap['subjectname'] || rowMap['subject'] || rowMap['course'] || rowMap['labsubject'] || '').trim();
    const semRaw = String(rowMap['semester'] || rowMap['sem'] || '').trim();

    const errors: string[] = [];
    const warnings: string[] = [];
    const conflicts: Array<{ type: 'lab_collision' | 'class_collision'; description: string }> = [];

    // A. Match Lab
    let matchedLab: any = null;
    if (labNameRaw) {
      const cleanLabName = normalizeText(labNameRaw);
      matchedLab = dbLabs.find((l: any) => normalizeText(l.name) === cleanLabName);
      if (!matchedLab) {
        matchedLab = dbLabs.find((l: any) => normalizeText(l.name).includes(cleanLabName) || cleanLabName.includes(normalizeText(l.name)));
      }
    }
    if (!matchedLab && labCodeRaw) {
      const cleanCode = normalizeText(labCodeRaw);
      matchedLab = dbLabs.find((l: any) => normalizeText(l.lab_code) === cleanCode);
    }
    if (!matchedLab) {
      errors.push(`Lab "${labNameRaw || labCodeRaw || 'Unknown'}" not found in system.`);
    } else {
      labsSet.add(matchedLab.name);
    }

    // B. Match Department
    let matchedDept: any = null;
    if (deptRaw) {
      const cleanDept = normalizeText(deptRaw);
      matchedDept = dbDepartments.find((d: any) => normalizeText(d.name) === cleanDept);
      if (!matchedDept) {
        // e.g. "AIDS" matching "Artificial Intelligence and Data Science"
        if (cleanDept === 'aids' || cleanDept === 'ai' || cleanDept === 'aids') {
          matchedDept = dbDepartments.find((d: any) => d.name.toUpperCase().includes('AI') || d.name.toUpperCase().includes('AIDS'));
        } else if (cleanDept === 'it') {
          matchedDept = dbDepartments.find((d: any) => d.name.toUpperCase() === 'IT' || d.name.toUpperCase().includes('INFO'));
        }
      }
    }
    if (!matchedDept && deptRaw) {
      errors.push(`Department "${deptRaw}" not recognized.`);
    }

    // C. Match Year & Section
    const normYear = normalizeYearString(yearRaw);
    const normSec = normalizeSectionString(secRaw);
    if (!normYear) errors.push(`Year is missing or invalid ("${yearRaw}").`);
    if (!normSec) errors.push(`Section is missing or invalid ("${secRaw}").`);

    if (matchedDept && normYear && normSec) {
      classesSet.add(`${matchedDept.name} Yr ${normYear} Sec ${normSec}`);
    }

    // D. Match Day & Periods
    const dayOfWeek = parseDayOfWeek(dayRaw);
    if (!dayOfWeek) errors.push(`Day "${dayRaw}" is invalid. Please use Monday, Tuesday, etc.`);

    const slotNumbers = parsePeriodSlots(periodsRaw);
    if (slotNumbers.length === 0) {
      errors.push(`Periods "${periodsRaw}" could not be parsed. Use format like P1-P4, P1-P3, or P5.`);
    }

    // E. Determine Target Semester
    const rowSemType: 'odd' | 'even' = semRaw.toLowerCase().includes('even')
      ? 'even'
      : semRaw.toLowerCase().includes('odd')
      ? 'odd'
      : activeSemesterType;

    // F. Resolve Subject Name
    let resolvedSubjName = subjectNameRaw;
    if (!resolvedSubjName && matchedDept && normYear) {
      // Find default lab subject in curriculum
      const defaultSubj = dbSubjects.find((s: any) =>
        s.department_id === matchedDept.id &&
        s.year === normYear &&
        (s.tags || []).some((t: string) => /even_sem|even\b/i.test(t)) === (rowSemType === 'even')
      );
      if (defaultSubj) {
        resolvedSubjName = defaultSubj.name;
      }
    }
    if (!resolvedSubjName) {
      resolvedSubjName = matchedLab?.name || "Laboratory Session";
    }

    // G. Conflict & Collision Checks
    if (matchedLab && dayOfWeek && slotNumbers.length > 0) {
      totalSlotsCount += slotNumbers.length;

      for (const slotNum of slotNumbers) {
        const labSlotKey = `${matchedLab.id}:${dayOfWeek}:${slotNum}`;

        // 1. Internal file conflict (Lab)
        if (internalLabSlots.has(labSlotKey)) {
          const priorRow = internalLabSlots.get(labSlotKey)!;
          conflicts.push({
            type: 'lab_collision',
            description: `Lab "${matchedLab.name}" is scheduled multiple times at ${getDayName(dayOfWeek)} P${slotNum} in this file (conflicts with Row ${priorRow}).`
          });
        } else {
          internalLabSlots.set(labSlotKey, rowNum);
        }

        // 2. Internal file conflict (Class)
        if (matchedDept && normYear && normSec) {
          const classSlotKey = `${matchedDept.name}:${normYear}:${normSec}:${dayOfWeek}:${slotNum}`;
          if (internalClassSlots.has(classSlotKey)) {
            const priorRow = internalClassSlots.get(classSlotKey)!;
            conflicts.push({
              type: 'class_collision',
              description: `Class ${matchedDept.name} Yr ${normYear} Sec ${normSec} is allocated to multiple labs at ${getDayName(dayOfWeek)} P${slotNum} (conflicts with Row ${priorRow}).`
            });
          } else {
            internalClassSlots.set(classSlotKey, rowNum);
          }
        }

        // 3. Database existing schedule conflict (Lab)
        const dbLabConflict = dbExistingSchedules.find((s: any) => {
          if (s.lab_id !== matchedLab.id || s.day_of_week !== dayOfWeek || s.slot_number !== slotNum) return false;
          const acad = (s.academic_year || '').toLowerCase();
          const sem = (s.semester || '').toLowerCase();
          if (rowSemType === 'even' && (acad.includes('odd') || sem.includes('[odd]'))) return false;
          if (rowSemType === 'odd' && (acad.includes('even') || sem.includes('[even]'))) return false;
          return true;
        });

        if (dbLabConflict) {
          const desc = dbLabConflict.semester || 'existing session';
          conflicts.push({
            type: 'lab_collision',
            description: `Lab "${matchedLab.name}" already has an existing session at ${getDayName(dayOfWeek)} P${slotNum} in the database (${desc}).`
          });
        }
      }
    }

    const isValid = errors.length === 0;

    parsedRows.push({
      rowNumber: rowNum,
      rawLabName: labNameRaw || labCodeRaw,
      matchedLabId: matchedLab?.id,
      matchedLabName: matchedLab?.name,
      rawDay: dayRaw,
      dayOfWeek,
      rawPeriods: periodsRaw,
      slotNumbers,
      departmentName: matchedDept?.name || deptRaw,
      matchedDepartmentId: matchedDept?.id,
      year: normYear,
      section: normSec,
      subjectName: resolvedSubjName,
      semesterType: rowSemType,
      isValid,
      errors,
      warnings,
      conflicts,
    });
  }

  const validRowCount = parsedRows.filter(r => r.isValid && r.conflicts.length === 0).length;
  const conflictRowCount = parsedRows.filter(r => r.isValid && r.conflicts.length > 0).length;
  const invalidRowCount = parsedRows.filter(r => !r.isValid).length;

  return {
    rows: parsedRows,
    totalSlotsToCreate: totalSlotsCount,
    validRowCount,
    invalidRowCount,
    conflictRowCount,
    labsInvolved: Array.from(labsSet),
    classesInvolved: Array.from(classesSet),
  };
}

/**
 * Commits parsed lab schedules to Supabase lab_schedules table.
 */
export async function commitImportedLabSchedules(
  rows: ParsedLabScheduleRow[],
  options: {
    overwriteConflicts: boolean;
    academicYear?: string;
  }
): Promise<{
  insertedCount: number;
  overwrittenCount: number;
}> {
  const { overwriteConflicts, academicYear = `${new Date().getFullYear()}-${(new Date().getFullYear() + 1).toString().slice(-2)}` } = options;

  const validRows = rows.filter(r => r.isValid && (overwriteConflicts || r.conflicts.length === 0));
  if (validRows.length === 0) {
    throw new Error("No valid rows available to import.");
  }

  // 1. If overwrite is enabled, identify and delete conflicting DB rows first
  let overwrittenCount = 0;
  if (overwriteConflicts) {
    const labIds = Array.from(new Set(validRows.map(r => r.matchedLabId).filter(Boolean)));
    const days = Array.from(new Set(validRows.map(r => r.dayOfWeek).filter(Boolean)));

    for (const row of validRows) {
      if (!row.matchedLabId || !row.dayOfWeek) continue;
      for (const slotNum of row.slotNumbers) {
        // Delete by lab_id + day_of_week + slot_number
        const { error: delErr } = await (supabase as any)
          .from('lab_schedules')
          .delete()
          .eq('lab_id', row.matchedLabId)
          .eq('day_of_week', row.dayOfWeek)
          .eq('slot_number', slotNum);

        if (!delErr) overwrittenCount++;

        // Also delete by class: year + section + day_of_week + slot_number if matching
        if (row.year && row.section) {
          await (supabase as any)
            .from('lab_schedules')
            .delete()
            .eq('year', row.year)
            .eq('section', row.section)
            .eq('day_of_week', row.dayOfWeek)
            .eq('slot_number', slotNum);
        }
      }
    }
  }

  // 2. Prepare all slot objects for insertion
  const slotsToInsert: any[] = [];

  for (const r of validRows) {
    if (!r.matchedLabId || !r.dayOfWeek) continue;

    for (const slotNum of r.slotNumbers) {
      const periodData = LAB_PERIODS.find(p => p.slotNumber === slotNum);
      const startTime = periodData?.startTime || '09:00';
      const endTime = periodData?.endTime || '09:55';

      const allocationInfo = `${r.departmentName} • Year ${r.year} Sec ${r.section} - ${r.subjectName}`;

      slotsToInsert.push({
        lab_id: r.matchedLabId,
        day_of_week: r.dayOfWeek,
        slot_number: slotNum,
        start_time: startTime,
        end_time: endTime,
        semester: `[${r.semesterType.toUpperCase()}] ${allocationInfo}`,
        year: r.year || null,
        section: r.section || null,
        academic_year: `${academicYear} (${r.semesterType.toUpperCase()})`,
        max_capacity: 30,
        is_available: true,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      });
    }
  }

  // 3. Batch insert in chunks of 50
  const CHUNK_SIZE = 50;
  let insertedCount = 0;

  for (let i = 0; i < slotsToInsert.length; i += CHUNK_SIZE) {
    const chunk = slotsToInsert.slice(i, i + CHUNK_SIZE);
    const { error: insErr } = await (supabase as any)
      .from('lab_schedules')
      .insert(chunk);

    if (insErr) {
      console.error("Error inserting lab schedule chunk:", insErr);
      throw new Error(`Failed to insert lab schedules: ${insErr.message}`);
    }
    insertedCount += chunk.length;
  }

  return {
    insertedCount,
    overwrittenCount,
  };
}

