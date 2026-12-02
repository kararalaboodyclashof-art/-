import {
  PeriodDefinition,
  PeriodAssignment,
  StaffMember,
  Shift,
  ShiftScheduleMode,
  Role,
  EmergencyExit,
  HandoverRecord,
} from '../types';
import {
  formatTime12h,
  formatTimeRange12h,
  parseTimeComponents,
  computePeriodDurationHours,
  isLateNightStartTime,
  toShiftOffsetMinutes,
  addMinutesToTime12h,
} from './timeUtils';

export const PERIOD_DEFINITIONS: PeriodDefinition[] = [
  {
    index: 0,
    label: 'الفترة الأولى (استلام الوجبة)',
    startTime: '2:00م',
    endTime: '4:00م',
    displayTime: '2:00م - 4:00م',
    isLateNight: false,
    criticalHours: 0,
    totalDurationHours: 2,
  },
  {
    index: 1,
    label: 'الفترة الثانية',
    startTime: '4:00م',
    endTime: '6:00م',
    displayTime: '4:00م - 6:00م',
    isLateNight: false,
    criticalHours: 0,
    totalDurationHours: 2,
  },
  {
    index: 2,
    label: 'الفترة الثالثة',
    startTime: '6:00م',
    endTime: '8:00م',
    displayTime: '6:00م - 8:00م',
    isLateNight: false,
    criticalHours: 0,
    totalDurationHours: 2,
  },
  {
    index: 3,
    label: 'الفترة الرابعة',
    startTime: '8:00م',
    endTime: '10:00م',
    displayTime: '8:00م - 10:00م',
    isLateNight: false,
    criticalHours: 0,
    totalDurationHours: 2,
  },
  {
    index: 4,
    label: 'الفترة الخامسة',
    startTime: '10:00م',
    endTime: '12:00ص',
    displayTime: '10:00م - 12:00ص',
    isLateNight: true,
    criticalHours: 0,
    totalDurationHours: 2,
  },
  {
    index: 5,
    label: 'الفترة السادسة',
    startTime: '12:00ص',
    endTime: '2:00ص',
    displayTime: '12:00ص - 2:00ص',
    isLateNight: true,
    criticalHours: 0,
    totalDurationHours: 2,
  },
  {
    index: 6,
    label: 'الفترة السابعة',
    startTime: '2:00ص',
    endTime: '4:00ص',
    displayTime: '2:00ص - 4:00ص',
    isLateNight: true,
    criticalHours: 0,
    totalDurationHours: 2,
  },
  {
    index: 7,
    label: 'الفترة الثامنة (الفترة الحرجة الوحيدة)',
    startTime: '4:00ص',
    endTime: '6:00ص',
    displayTime: '4:00ص - 6:00ص',
    isLateNight: true,
    criticalHours: 2, // الفترة الحرجة الوحيدة المعتمدة طوال الخفارة (2.0 ساعة)
    totalDurationHours: 2,
  },
  {
    index: 8,
    label: 'الفترة التاسعة (تسليم الوجبة)',
    startTime: '6:00ص',
    endTime: '8:00ص',
    displayTime: '6:00ص - 8:00ص',
    isLateNight: false,
    criticalHours: 0,
    totalDurationHours: 2,
  },
];

export function isNursingRole(role?: Role | string | null): boolean {
  return role === 'nurse' || role === 'nursing';
}

export function isAnesRole(role?: Role | string | null): boolean {
  return role === 'anesthetist' || role === 'anesthesia';
}

/**
 * Resolves the two flexible staff slot IDs for a period assignment.
 * Supports Nurse+Anes, Nurse+Nurse, Anes+Anes, Solo, and Vacant cleanly.
 */
export function getPeriodSlotIds(assignment?: PeriodAssignment | null): [string | null, string | null] {
  if (!assignment) return [null, null];
  if (assignment.slot1StaffId !== undefined || assignment.slot2StaffId !== undefined) {
    return [assignment.slot1StaffId ?? null, assignment.slot2StaffId ?? null];
  }
  return [assignment.nurseId ?? null, assignment.anesthetistId ?? null];
}

export function getPeriodStaffMembers(
  assignment: PeriodAssignment | undefined | null,
  staffMap: Map<string, StaffMember>
): { slot1: StaffMember | null; slot2: StaffMember | null; members: StaffMember[] } {
  const [id1, id2] = getPeriodSlotIds(assignment);
  const slot1 = id1 ? staffMap.get(id1) || null : null;
  const slot2 = id2 ? staffMap.get(id2) || null : null;
  const seen = new Set<string>();
  const members: StaffMember[] = [];
  [slot1, slot2].forEach((m) => {
    if (m && !seen.has(m.id)) {
      seen.add(m.id);
      members.push(m);
    }
  });
  return { slot1, slot2, members };
}

export function getPeriodNursingMembers(
  assignment: PeriodAssignment | undefined | null,
  staffMap: Map<string, StaffMember>
): StaffMember[] {
  const { members } = getPeriodStaffMembers(assignment, staffMap);
  return members.filter((m) => isNursingRole(m.role));
}

export function getPeriodAnesMembers(
  assignment: PeriodAssignment | undefined | null,
  staffMap: Map<string, StaffMember>
): StaffMember[] {
  const { members } = getPeriodStaffMembers(assignment, staffMap);
  return members.filter((m) => isAnesRole(m.role));
}

/**
 * Formats nursing staff names for medications:
 * 1 nurse -> "(كرار)"
 * 2 nurses -> "(حوراء)+(محمد)"
 * 0 nurses -> null
 */
export function formatPeriodNursesTag(nurses: StaffMember[]): string | null {
  if (!nurses || nurses.length === 0) return null;
  if (nurses.length === 1) return `(${nurses[0].name})`;
  return nurses.map((n) => `(${n.name})`).join('+');
}

export function getPeriodCoverageSummary(
  assignment: PeriodAssignment | undefined | null,
  staffMap: Map<string, StaffMember>
): {
  count: number;
  variant: 'double' | 'single' | 'vacant';
  statusLabel: string;
  comboLabel: string;
} {
  const { slot1, slot2, members } = getPeriodStaffMembers(assignment, staffMap);
  const activeCount = [slot1, slot2].filter(Boolean).length;
  if (activeCount === 0) {
    return {
      count: 0,
      variant: 'vacant',
      statusLabel: 'فترة شاغرة',
      comboLabel: 'بدون مناوب',
    };
  }
  if (activeCount === 1) {
    const only = members[0];
    return {
      count: 1,
      variant: 'single',
      statusLabel: 'تغطية فردية',
      comboLabel: only && isNursingRole(only.role) ? 'ممرض واحد فقط' : 'مخدر واحد فقط',
    };
  }
  const nCount = members.filter((m) => isNursingRole(m.role)).length;
  const aCount = members.filter((m) => isAnesRole(m.role)).length;
  let comboLabel = 'مناوبان';
  if (nCount >= 1 && aCount >= 1) comboLabel = 'ممرض + مخدر';
  else if (nCount >= 2) comboLabel = 'ممرض + ممرض';
  else if (aCount >= 2) comboLabel = 'مخدر + مخدر';

  return {
    count: activeCount,
    variant: 'double',
    statusLabel: 'مغطاة ثنائياً',
    comboLabel,
  };
}

/**
 * Builds a normalized PeriodDefinition in strict 12-hour (ص / م) format with automatic duration & critical overlap.
 */
export function buildPeriodDefinition(
  index: number,
  label: string,
  startTimeRaw: string,
  endTimeRaw: string
): PeriodDefinition {
  const startTime = formatTime12h(startTimeRaw);
  const endTime = formatTime12h(endTimeRaw);
  const displayTime = formatTimeRange12h(startTimeRaw, endTimeRaw);
  const totalDurationHours = computePeriodDurationHours(startTimeRaw, endTimeRaw);
  const criticalMins = calculateCriticalMinutesOverlap(startTimeRaw, endTimeRaw);
  const criticalHours = parseFloat((criticalMins / 60).toFixed(2));
  const isLateNight = isLateNightStartTime(startTimeRaw);

  return {
    index,
    label: label.trim() || `الفترة ${index + 1}`,
    startTime,
    endTime,
    displayTime,
    isLateNight,
    criticalHours,
    totalDurationHours,
  };
}

/**
 * Returns the active period definitions for a given shift (customPeriods if customized, otherwise standard 9 periods).
 */
export function getShiftPeriods(shift?: Shift | null): PeriodDefinition[] {
  if (shift?.customPeriods && shift.customPeriods.length > 0) {
    return shift.customPeriods.map((p, idx) =>
      buildPeriodDefinition(idx, p.label, p.startTime, p.endTime)
    );
  }
  return PERIOD_DEFINITIONS;
}

/**
 * Generates preset period configurations for quick customization (9, 6, 4, or 3 periods across 18 hours)
 * anchored dynamically at `startTimeRaw` (default "2:00م", or e.g. "8:00ص" for morning/emergency shifts).
 */
export function createPresetPeriods(
  preset: 'standard_9' | 'split_6' | 'split_4' | 'intensive_3',
  startTimeRaw: string = '2:00م'
): PeriodDefinition[] {
  const anchorStart = formatTime12h(startTimeRaw || '2:00م');
  const isDefaultAnchor = anchorStart === '2:00م';

  if (preset === 'standard_9' && isDefaultAnchor) {
    return PERIOD_DEFINITIONS.map((p) => ({ ...p }));
  }

  const presetSpecs: Record<
    'standard_9' | 'split_6' | 'split_4' | 'intensive_3',
    Array<{ label: string; durationMins: number }>
  > = {
    standard_9: [
      { label: 'الفترة الأولى (استلام الوجبة)', durationMins: 120 },
      { label: 'الفترة الثانية', durationMins: 120 },
      { label: 'الفترة الثالثة', durationMins: 120 },
      { label: 'الفترة الرابعة', durationMins: 120 },
      { label: 'الفترة الخامسة', durationMins: 120 },
      { label: 'الفترة السادسة', durationMins: 120 },
      { label: 'الفترة السابعة', durationMins: 120 },
      { label: 'الفترة الثامنة', durationMins: 120 },
      { label: 'الفترة التاسعة (تسليم الوجبة)', durationMins: 120 },
    ],
    split_6: [
      { label: 'الفترة الأولى (استلام الوجبة)', durationMins: 180 },
      { label: 'الفترة الثانية', durationMins: 180 },
      { label: 'الفترة الثالثة', durationMins: 180 },
      { label: 'الفترة الرابعة', durationMins: 180 },
      { label: 'الفترة الخامسة', durationMins: 180 },
      { label: 'الفترة السادسة (تسليم الوجبة)', durationMins: 180 },
    ],
    split_4: [
      { label: 'الفترة الأولى (استلام الوجبة)', durationMins: 270 },
      { label: 'الفترة الثانية', durationMins: 270 },
      { label: 'الفترة الثالثة', durationMins: 270 },
      { label: 'الفترة الرابعة (تسليم الوجبة)', durationMins: 270 },
    ],
    intensive_3: [
      { label: 'الوجبة الأولى (استلام الوجبة)', durationMins: 360 },
      { label: 'الوجبة الثانية', durationMins: 360 },
      { label: 'الوجبة الثالثة (تسليم الوجبة)', durationMins: 360 },
    ],
  };

  let cursorMins = 0;
  return presetSpecs[preset].map((spec, idx) => {
    const start = addMinutesToTime12h(anchorStart, cursorMins);
    cursorMins += spec.durationMins;
    const end = addMinutesToTime12h(anchorStart, cursorMins);
    return buildPeriodDefinition(idx, spec.label, start, end);
  });
}

/**
 * Rebases an existing period list to begin at `newStartTimeRaw` while preserving each period's duration and label.
 */
export function rebasePeriodsStartTime(
  periods: PeriodDefinition[],
  newStartTimeRaw: string
): PeriodDefinition[] {
  const active = periods && periods.length > 0 ? periods : PERIOD_DEFINITIONS;
  const anchor = formatTime12h(newStartTimeRaw || '2:00م');
  let cursorMins = 0;

  return active.map((p, idx) => {
    const durMins = Math.max(30, Math.round((p.totalDurationHours || computePeriodDurationHours(p.startTime, p.endTime) || 2) * 60));
    const start = addMinutesToTime12h(anchor, cursorMins);
    cursorMins += durMins;
    const end = addMinutesToTime12h(anchor, cursorMins);
    return buildPeriodDefinition(idx, p.label, start, end);
  });
}

const ARABIC_ORDINALS = [
  'الأولى',
  'الثانية',
  'الثالثة',
  'الرابعة',
  'الخامسة',
  'السادسة',
  'السابعة',
  'الثامنة',
  'التاسعة',
  'العاشرة',
  'الحادية عشرة',
  'الثانية عشرة',
];

/**
 * Generates contiguous periods strictly inside [startTimeRaw -> endTimeRaw] in 12-hour (ص / م) format.
 */
export function buildPeriodsForTimeRange(
  startTimeRaw: string,
  endTimeRaw: string,
  desiredCount?: number
): PeriodDefinition[] {
  const anchorStart = formatTime12h(startTimeRaw || '8:00ص');
  const anchorEnd = formatTime12h(endTimeRaw || '2:00م');
  const totalHours = computePeriodDurationHours(anchorStart, anchorEnd);
  const totalMins = Math.max(60, Math.round(totalHours * 60));

  const count =
    desiredCount && desiredCount >= 1
      ? Math.min(12, Math.max(1, Math.round(desiredCount)))
      : Math.min(12, Math.max(1, Math.round(totalMins / 120)));

  const baseDur = Math.floor(totalMins / count);
  const remainder = totalMins - baseDur * count;

  const periods: PeriodDefinition[] = [];
  let cursor = 0;
  for (let i = 0; i < count; i++) {
    const extra = i < remainder ? 1 : 0;
    const dur = baseDur + extra;
    const start = addMinutesToTime12h(anchorStart, cursor);
    cursor += dur;
    const end = i === count - 1 ? anchorEnd : addMinutesToTime12h(anchorStart, cursor);

    const ord = ARABIC_ORDINALS[i] || `رقم ${i + 1}`;
    let label = `الفترة ${ord}`;
    if (count === 1) {
      label = 'فترة الدوام الكاملة';
    } else if (i === 0) {
      label = `الفترة ${ord} (استلام الوجبة)`;
    } else if (i === count - 1) {
      label = `الفترة ${ord} (تسليم الوجبة)`;
    }

    periods.push(buildPeriodDefinition(i, label, start, end));
  }
  return periods;
}

/**
 * Generates schedule range and periods for the 3 quick shift modes:
 * - regular_18h: 2:00م -> 8:00ص next day (18 hours)
 * - friday_6h: 8:00ص -> 2:00م same day (6 hours)
 * - custom_emergency: arbitrary [customStartRaw -> customEndRaw] in strict 12h ص/م
 */
export function createShiftModePeriods(
  mode: ShiftScheduleMode,
  customStartRaw?: string,
  customEndRaw?: string,
  customPeriodCount?: number
): { startTime: string; endTime: string; periods: PeriodDefinition[] } {
  if (mode === 'regular_18h') {
    const periods =
      customPeriodCount && customPeriodCount !== 9
        ? buildPeriodsForTimeRange('2:00م', '8:00ص', customPeriodCount)
        : PERIOD_DEFINITIONS.map((p) => ({ ...p }));
    return { startTime: '2:00م', endTime: '8:00ص', periods };
  }

  if (mode === 'friday_6h') {
    const count = customPeriodCount && customPeriodCount >= 1 ? customPeriodCount : 3;
    const periods = buildPeriodsForTimeRange('8:00ص', '2:00م', count);
    return { startTime: '8:00ص', endTime: '2:00م', periods };
  }

  // custom_emergency
  const startTime = formatTime12h(customStartRaw || '8:00ص');
  const endTime = formatTime12h(customEndRaw || '4:00م');
  const periods = buildPeriodsForTimeRange(startTime, endTime, customPeriodCount);
  return { startTime, endTime, periods };
}

/**
 * Calculates exact overlap in minutes between a given time range and the sole Critical Window (4:00ص to 6:00ص).
 * Works cleanly for any shift start time (e.g. 2:00م, 8:00ص, etc.) and supports both 12h and legacy 24h strings.
 */
export function calculateCriticalMinutesOverlap(startTimeStr: string, endTimeStr: string): number {
  const s = parseTimeComponents(startTimeStr);
  const e = parseTimeComponents(endTimeStr);

  const sMins = s.hour24 * 60 + s.minute;
  let eMins = e.hour24 * 60 + e.minute;
  if (eMins <= sMins) {
    eMins += 24 * 60;
  }

  const critWindows = [
    [4 * 60, 6 * 60], // 4:00ص - 6:00ص Day 0
    [24 * 60 + 4 * 60, 24 * 60 + 6 * 60], // 4:00ص - 6:00ص Day 1
  ];

  let totalOverlap = 0;
  for (const [wStart, wEnd] of critWindows) {
    const overlapStart = Math.max(sMins, wStart);
    const overlapEnd = Math.min(eMins, wEnd);
    if (overlapEnd > overlapStart) {
      totalOverlap += overlapEnd - overlapStart;
    }
  }
  return totalOverlap;
}

/**
 * Scores an individual candidate staff member for a specific period to ensure fair distribution.
 * Lower score = higher priority for assignment!
 */
export function computeBurdenScore(
  member: StaffMember,
  periodDef: PeriodDefinition,
  assignedPeriodsInCurrentShift: number[],
  lastAssignedPeriodIndex: number | null,
  previousShiftHadCritical: boolean
): { score: number; reason: string; hasConsecutiveConflict: boolean } {
  let score = 0;
  const reasons: string[] = [];
  let hasConsecutiveConflict = false;

  // 1. Total actual work hours weight
  score += member.totalWorkHours * 10;

  // 2. Extra coverage hours weight (reward colleagues who covered for others by lowering their current burden priority)
  score += member.totalExtraCoverageHours * 8;

  // 3. Current shift periods count
  const periodsInShift = assignedPeriodsInCurrentShift.length;
  score += periodsInShift * 40; // High weight to evenly distribute slots across this shift

  // 4. Consecutive work check: PREVENT 4 HOURS CONTINUOUS WORK
  const hasAdjacentPeriod = assignedPeriodsInCurrentShift.some(
    (idx) => Math.abs(idx - periodDef.index) === 1
  );

  if (hasAdjacentPeriod) {
    // Direct consecutive period! (2h + 2h = 4h continuous)
    hasConsecutiveConflict = true;
    score += 10000; // Massive penalty
    reasons.push('تحذير: عمل 4 ساعات متواصلة');
  } else if (assignedPeriodsInCurrentShift.length > 0) {
    const minDistance = Math.min(
      ...assignedPeriodsInCurrentShift.map((idx) => Math.abs(idx - periodDef.index))
    );
    if (minDistance === 2) {
      score -= 5;
      reasons.push('راحة ساعتان سابقة/لاحقة');
    } else if (minDistance >= 3) {
      score -= 20;
      reasons.push(`مرتاح منذ/قبل ${minDistance * 2} ساعات`);
    }
  } else {
    // Has not worked yet in this shift
    score -= 30;
    reasons.push('لم يعمل في هذه الخفارة بعد');
  }

  // 5. Critical period fairness (02:00 - 07:00)
  if (periodDef.criticalHours > 0) {
    // Cumulative critical hours weight
    score += member.totalCriticalHours * 25;

    // Do not assign critical period in consecutive shifts if alternatives exist
    if (previousShiftHadCritical || member.consecutiveShiftsWithCritical > 0) {
      score += 500;
      reasons.push('كلّف بفترة حرجة في الخفارة السابقة');
    } else {
      score -= 15;
      reasons.push('مستحق للتكليف الحرج بالتناوب');
    }
  }

  // 6. Late night periods frequency
  if (periodDef.isLateNight) {
    score += member.lateNightPeriodsCount * 12;
  }

  // Reason summary
  let reasonSummary = reasons.join(' • ');
  if (!reasonSummary) {
    reasonSummary = `رصيد عمل: ${member.totalWorkHours}س | رصيد حرج: ${member.totalCriticalHours}س`;
  } else {
    reasonSummary += ` (إجمالي عمل: ${member.totalWorkHours}س، حرج: ${member.totalCriticalHours}س)`;
  }

  return { score, reason: reasonSummary, hasConsecutiveConflict };
}

export interface ShiftPairUnit {
  pairId: string;
  nurse: StaffMember;
  anesthetist: StaffMember;
  alias: string;
  isTemporary: boolean;
  temporaryReason?: string;
  totalWorkHours: number;
  totalCriticalHours: number;
}

/**
 * دمج الشركاء واستبعاد الكادر المجاز:
 * 1. استبعاد الموظفين المجازين في هذه الخفارة تلقائياً.
 * 2. تحديد الثنائيات الثابتة السليمة (حضور كلا الشريكين).
 * 3. دمج الممرضين ومساعدي التخدير الذين غاب شركاؤهم في "تيم مؤقت (تعويض إجازة)"
 * 4. تحويل أي موظف فردي متبقي ليس له شريك مقابل إلى كادر الإسناد للطوارئ.
 */
export function resolveShiftPairsWithLeaves(
  allStaff: StaffMember[],
  shift: Shift
): {
  intactPairs: ShiftPairUnit[];
  temporaryPairs: ShiftPairUnit[];
  allAvailablePairs: ShiftPairUnit[];
  supportStaff: StaffMember[];
  excludedLeaveStaff: StaffMember[];
  warnings: string[];
} {
  const warnings: string[] = [];
  const leaveEmployeeIds = new Set(shift.leaves.map((l) => l.employeeId));
  const activeStaff = allStaff.filter((s) => s.isActive);
  const presentStaff = activeStaff.filter((s) => !leaveEmployeeIds.has(s.id));
  const excludedLeaveStaff = activeStaff.filter((s) => leaveEmployeeIds.has(s.id));

  const presentNurses = presentStaff.filter((s) => s.role === 'nurse' || s.role === 'nursing');
  const presentAnesthetists = presentStaff.filter((s) => s.role === 'anesthetist' || s.role === 'anesthesia');

  const intactPairs: ShiftPairUnit[] = [];
  const usedNurseIds = new Set<string>();
  const usedAnesIds = new Set<string>();

  // 1. تحديد الثنائيات الثابتة الحاضرة بالكامل
  presentNurses.forEach((nurse) => {
    if (nurse.pairedWithId && !usedNurseIds.has(nurse.id)) {
      const partner = presentAnesthetists.find((a) => a.id === nurse.pairedWithId && !usedAnesIds.has(a.id));
      if (partner) {
        intactPairs.push({
          pairId: nurse.pairId || `pair-${nurse.id}-${partner.id}`,
          nurse,
          anesthetist: partner,
          alias: `ثنائي ${nurse.name} & ${partner.name}`,
          isTemporary: false,
          totalWorkHours: (nurse.totalWorkHours || 0) + (partner.totalWorkHours || 0),
          totalCriticalHours: (nurse.totalCriticalHours || 0) + (partner.totalCriticalHours || 0),
        });
        usedNurseIds.add(nurse.id);
        usedAnesIds.add(partner.id);
      }
    }
  });

  // 2. تجميع الكوادر الفردية (الذين أخذ شركاؤهم إجازة، أو لم يتم ربطهم مسبقاً)
  const soloNurses = presentNurses.filter((n) => !usedNurseIds.has(n.id));
  const soloAnesthetists = presentAnesthetists.filter((a) => !usedAnesIds.has(a.id));

  // ترتيبهم حسب أقل ساعات عمل تراكمية للعدالة في الدمج
  soloNurses.sort((a, b) => (a.totalWorkHours || 0) - (b.totalWorkHours || 0));
  soloAnesthetists.sort((a, b) => (a.totalWorkHours || 0) - (b.totalWorkHours || 0));

  // 3. الدمج التلقائي للشركاء البدلاء: تكوين "تيم مؤقت (تعويض إجازة)"
  const temporaryPairs: ShiftPairUnit[] = [];
  while (soloNurses.length > 0 && soloAnesthetists.length > 0) {
    const nurse = soloNurses.shift()!;
    const anes = soloAnesthetists.shift()!;
    usedNurseIds.add(nurse.id);
    usedAnesIds.add(anes.id);

    const tempPair: ShiftPairUnit = {
      pairId: `temp-pair-${nurse.id}-${anes.id}`,
      nurse,
      anesthetist: anes,
      alias: `تيم مؤقت: ${nurse.name} & ${anes.name} (تعويض إجازة)`,
      isTemporary: true,
      temporaryReason: 'تم دمج الشريكين تلقائياً لتعويض إجازة رفقائهم والمحافظة على استقرار الفرق الثنائية',
      totalWorkHours: (nurse.totalWorkHours || 0) + (anes.totalWorkHours || 0),
      totalCriticalHours: (nurse.totalCriticalHours || 0) + (anes.totalCriticalHours || 0),
    };
    temporaryPairs.push(tempPair);
    warnings.push(`تم دمج الممرض (${nurse.name}) مع مساعد التخدير (${anes.name}) في "تيم مؤقت" لتعويض غياب الشركاء المجازين.`);
  }

  // 4. تحويل أي كادر فردي متبقي (لم يجد شريكاً مقابلاً من التخصص الآخر) إلى كادر الإسناد للطوارئ
  const supportStaff: StaffMember[] = [...soloNurses, ...soloAnesthetists];
  supportStaff.forEach((member) => {
    const roleTitle = member.role === 'nurse' || member.role === 'nursing' ? 'ممرض' : 'مساعد تخدير';
    warnings.push(`تم تحويل الـ${roleTitle} (${member.name}) إلى كادر الإسناد الاحتياطي لعدم توفر شريك مقابل في هذه الخفارة.`);
  });

  const allAvailablePairs = [...intactPairs, ...temporaryPairs];

  return {
    intactPairs,
    temporaryPairs,
    allAvailablePairs,
    supportStaff,
    excludedLeaveStaff,
    warnings,
  };
}

/**
 * اختيار الثنائي المستحق للفترة الحرجة الوحيدة (04:00 - 06:00 فجراً) بنظام التدوير العادل:
 * - يستبعد الثنائي الذي أخذ الفترة الحرجة في الخفارة السابقة مباشرة (ليعود إلى 4 ساعات عمل).
 * - يختار من الثنائيات المتبقية الثنائي الأقل تكليفاً بالفترة الحرجة تاريخياً.
 */
export function selectCriticalRotationPair(
  availablePairs: ShiftPairUnit[],
  previousShifts: Shift[]
): ShiftPairUnit | null {
  if (availablePairs.length === 0) return null;

  // معرفة من كُلّف بالفترة الحرجة (Period 7) في الخفارة السابقة مباشرة
  const lastShift = previousShifts.length > 0 ? previousShifts[previousShifts.length - 1] : null;
  let prevShiftCriticalPairId: string | null = null;
  const prevCriticalStaffIds = new Set<string>();

  if (lastShift) {
    const p7 = lastShift.assignments.find((a) => a.periodIndex === 7);
    if (p7) {
      if (p7.pairId) prevShiftCriticalPairId = p7.pairId;
      getPeriodSlotIds(p7).forEach((id) => {
        if (id) prevCriticalStaffIds.add(id);
      });
    }
  }

  // إحصاء عدد مرات تكليف كل ثنائي بالفترة الحرجة في الخفارات السابقة
  const pairCriticalCounts = new Map<string, number>();
  availablePairs.forEach((p) => {
    pairCriticalCounts.set(p.pairId, 0);
  });

  previousShifts.forEach((s) => {
    const p7 = s.assignments.find((a) => a.periodIndex === 7);
    if (p7) {
      const p7Ids = getPeriodSlotIds(p7);
      availablePairs.forEach((p) => {
        if (
          (p7.pairId && p7.pairId === p.pairId) ||
          p7Ids.includes(p.nurse.id) ||
          p7Ids.includes(p.anesthetist.id)
        ) {
          pairCriticalCounts.set(p.pairId, (pairCriticalCounts.get(p.pairId) || 0) + 1);
        }
      });
    }
  });

  // استبعاد الثنائي الذي أخذ الفترة الحرجة في الخفارة السابقة (إن وُجد بديل)
  const eligiblePairs = availablePairs.filter((p) => {
    if (availablePairs.length <= 1) return true;
    if (prevShiftCriticalPairId && p.pairId === prevShiftCriticalPairId) return false;
    if (prevCriticalStaffIds.has(p.nurse.id) || prevCriticalStaffIds.has(p.anesthetist.id)) return false;
    return true;
  });

  const candidatePool = eligiblePairs.length > 0 ? eligiblePairs : availablePairs;

  // المفاضلة: الأقل مرات تكليف بالفترة الحرجة، ثم الأقل ساعات حرجة تراكمية، ثم الأقل ساعات عمل
  const ranked = [...candidatePool].sort((a, b) => {
    const countA = pairCriticalCounts.get(a.pairId) || 0;
    const countB = pairCriticalCounts.get(b.pairId) || 0;
    if (countA !== countB) return countA - countB;

    if (a.totalCriticalHours !== b.totalCriticalHours) {
      return a.totalCriticalHours - b.totalCriticalHours;
    }
    return a.totalWorkHours - b.totalWorkHours;
  });

  return ranked[0] || null;
}

/**
 * يُرجع حالة وقائمة تدوير الفترة الحرجة بين كافة الثنائيات لتوضيح الدور القادم للمشرف والكادر
 */
export function getCriticalRotationQueue(
  allStaff: StaffMember[],
  allShifts: Shift[],
  currentShiftId?: string
): {
  pairId: string;
  alias: string;
  nurseName: string;
  anesName: string;
  timesAssignedCritical: number;
  lastCriticalShiftNumber: number | null;
  isCurrentShiftCritical: boolean;
  statusText: string;
}[] {
  const currentShift = allShifts.find((s) => s.id === currentShiftId) || allShifts[allShifts.length - 1];
  const { allAvailablePairs } = currentShift
    ? resolveShiftPairsWithLeaves(allStaff, currentShift)
    : { allAvailablePairs: [] };

  const currentCriticalPairId = currentShift?.assignments.find((a) => a.periodIndex === 7)?.pairId || null;

  return allAvailablePairs.map((pair) => {
    let timesCount = 0;
    let lastShiftNum: number | null = null;

    allShifts.forEach((s) => {
      const p7 = s.assignments.find((a) => a.periodIndex === 7);
      const p7Ids = getPeriodSlotIds(p7);
      if (p7 && (p7.pairId === pair.pairId || p7Ids.includes(pair.nurse.id) || p7Ids.includes(pair.anesthetist.id))) {
        timesCount += 1;
        if (lastShiftNum === null || s.number > lastShiftNum) {
          lastShiftNum = s.number;
        }
      }
    });

    const curP7 = currentShift?.assignments.find((a) => a.periodIndex === 7);
    const curP7Ids = getPeriodSlotIds(curP7);
    const isCurrent =
      currentCriticalPairId === pair.pairId ||
      (curP7Ids.includes(pair.nurse.id) && curP7Ids.includes(pair.anesthetist.id));

    let statusText = 'مستحق للتدوير';
    if (isCurrent) {
      statusText = 'مكلف بالفترة الحرجة الحالية (ساعتان فقط)';
    } else if (lastShiftNum === (currentShift ? currentShift.number - 1 : 0)) {
      statusText = 'أخذ الفترة الحرجة الخفارة الماضية (معفى حالياً - 4 ساعات)';
    }

    return {
      pairId: pair.pairId,
      alias: pair.alias,
      nurseName: pair.nurse.name,
      anesName: pair.anesthetist.name,
      timesAssignedCritical: timesCount,
      lastCriticalShiftNumber: lastShiftNum,
      isCurrentShiftCritical: !!isCurrent,
      statusText,
    };
  });
}

/**
 * المحرك الذكي لتوزيع جدول الخفارة (الفترات القياسية الـ 9 أو أي تقسيم مخصص مفتوح):
 * - يثبّت نفس الثنائي (المستلم في الفترة الأولى والمسلم في الفترة الأخيرة) للإشراف الكامل على التسليم والاستلام.
 * - في التقسيم القياسي (9 فترات و5 ثنائيات):
 *   - 4 ثنائيات تعمل 4 ساعات (فترتان متباعدتان دون أي 4 ساعات متواصلة).
 *   - ثنائي واحد يعمل ساعتين فقط في الفترة الحرجة الوحيدة (4:00ص - 6:00ص) بالتناوب العادل.
 * - في التقسيمات المخصصة (أي عدد فترات):
 *   - يوزع الفترات بعدالة بين الثنائيات مع تثبيت نفس الثنائي في أول وآخر فترة متى أمكن.
 */
export function generateSmartSchedule(
  allStaff: StaffMember[],
  shift: Shift,
  previousShifts: Shift[]
): {
  assignments: PeriodAssignment[];
  isCoverageComplete: boolean;
  warnings: string[];
  handoverOfficers: {
    nurseOfficer: StaffMember | null;
    anesOfficer: StaffMember | null;
  };
} {
  const warnings: string[] = [];
  const shiftPeriods = getShiftPeriods(shift);
  const periodsCount = shiftPeriods.length;

  // حل الثنائيات مع معالجة الإجازات والدمج التلقائي
  const pairResolution = resolveShiftPairsWithLeaves(allStaff, shift);
  warnings.push(...pairResolution.warnings);

  const availablePairs = pairResolution.allAvailablePairs;
  const assignments: PeriodAssignment[] = new Array(periodsCount);
  let isComplete = true;

  let handoverNurse: StaffMember | null = null;
  let handoverAnes: StaffMember | null = null;

  // هل هو الجدول القياسي 9 فترات أم تقسيم مخصص؟
  const isStandardNine = periodsCount === 9 && !shift.customPeriods;

  if (isStandardNine && availablePairs.length >= 5) {
    // التحقق من وجود مسؤولي تسليم واستلام محددين مسبقاً لتجنب اختيارهم للفترة الحرجة إن وجد بديل
    const preselectedNurseId = shift.handover?.nurseOfficerId;
    const preselectedAnesId = shift.handover?.anesOfficerId;

    let criticalCandidatePool = availablePairs;
    if (preselectedNurseId || preselectedAnesId) {
      const nonHandoverPairs = availablePairs.filter(
        (p) => p.nurse.id !== preselectedNurseId && p.anesthetist.id !== preselectedAnesId
      );
      if (nonHandoverPairs.length >= 1) {
        criticalCandidatePool = nonHandoverPairs;
      }
    }

    // 1. اختيار الثنائي المكلف بالفترة الحرجة الوحيدة (4:00ص - 6:00ص) بنظام التدوير
    const criticalPair = selectCriticalRotationPair(criticalCandidatePool, previousShifts);

    if (criticalPair) {
      // إسناد الفترة الحرجة (الفترة رقم 7) لهذا الثنائي حصراً (يعمل ساعتين فقط!)
      assignments[7] = {
        periodIndex: 7,
        slot1StaffId: criticalPair.nurse.id,
        slot2StaffId: criticalPair.anesthetist.id,
        nurseId: criticalPair.nurse.id,
        anesthetistId: criticalPair.anesthetist.id,
        pairId: criticalPair.pairId,
        pairName: criticalPair.alias,
        nurseReason: `ثنائي الفترة الحرجة الوحيدة (4:00ص - 6:00ص) بالتناوب العادل • ساعتان تعويضيتان للخفارة`,
        anesthetistReason: `ثنائي الفترة الحرجة الوحيدة (4:00ص - 6:00ص) بالتناوب العادل • ساعتان تعويضيتان للخفارة`,
        isCovered: true,
        hasConflict: false,
        conflictReason: null,
        isManualOverride: false,
        isTemporaryPair: criticalPair.isTemporary,
        isCriticalPeriodSlot: true,
      };

      // الثنائيات الأربعة المتبقية التي ستغطي الـ 8 فترات الأخرى (بمعدل 4 ساعات = فترتان لكل ثنائي)
      const remainingPairs = availablePairs.filter((p) => p.pairId !== criticalPair.pairId);

      // اختيار ثنائي التسليم والاستلام (المستلم في الأولى والمسلم في الأخيرة)
      if (preselectedNurseId || preselectedAnesId) {
        const foundIdx = remainingPairs.findIndex(
          (p) => p.nurse.id === preselectedNurseId || p.anesthetist.id === preselectedAnesId
        );
        if (foundIdx > 0) {
          const matched = remainingPairs.splice(foundIdx, 1)[0];
          remainingPairs.unshift(matched);
        }
      } else {
        // اختيار الأقل تكليفاً بمسؤولية التسليم والاستلام للعدالة
        remainingPairs.sort((a, b) => {
          const hA = (a.nurse.handoverOfficerCount || 0) + (a.anesthetist.handoverOfficerCount || 0);
          const hB = (b.nurse.handoverOfficerCount || 0) + (b.anesthetist.handoverOfficerCount || 0);
          return hA - hB || a.totalWorkHours - b.totalWorkHours;
        });
      }

      const handoverPair = remainingPairs[0]; // المستلم في الفترة 0 والمسلم في الفترة 8 (نفس الثنائي!)
      const p1Pair = remainingPairs[1];
      const p2Pair = remainingPairs[2];
      const p3Pair = remainingPairs[3];

      // توزيع الفترات الثمانية مع تثبيت الثنائي المستلم هو نفسه المسلم ومنع أي 4 ساعات متواصلة:
      // الفترة 0 (2:00م - 4:00م): ثنائي التسليم والاستلام (استلام الوجبة)
      // الفترة 1 (4:00م - 6:00م): الثنائي الثاني
      // الفترة 2 (6:00م - 8:00م): الثنائي الثالث
      // الفترة 3 (8:00م - 10:00م): الثنائي الرابع
      // الفترة 4 (10:00م - 12:00ص): الثنائي الثاني (راحة 4 ساعات بين 1 و 4)
      // الفترة 5 (12:00ص - 2:00ص): الثنائي الثالث (راحة 4 ساعات بين 2 و 5)
      // الفترة 6 (2:00ص - 4:00ص): الثنائي الرابع (راحة 4 ساعات بين 3 و 6)
      // الفترة 7 (4:00ص - 6:00ص): ثنائي الفترة الحرجة الوحيدة (ساعتان فقط!)
      // الفترة 8 (6:00ص - 8:00ص): ثنائي التسليم والاستلام (تسليم الوجبة — نفس الثنائي الأول بعد راحة 14 ساعة!)

      const schedulePlan = [
        { period: 0, pair: handoverPair, note: 'الوجبة الأولى (استلام المناوبة 2:00م) — مشرف التسليم والاستلام' },
        { period: 1, pair: p1Pair, note: 'الوجبة الثانية' },
        { period: 2, pair: p2Pair, note: 'الوجبة الثالثة' },
        { period: 3, pair: p3Pair, note: 'الوجبة الرابعة' },
        { period: 4, pair: p1Pair, note: 'الوجبة الخامسة (بعد فترة راحة 4 ساعات)' },
        { period: 5, pair: p2Pair, note: 'الوجبة السادسة (بعد فترة راحة 4 ساعات)' },
        { period: 6, pair: p3Pair, note: 'الوجبة السابعة (بعد فترة راحة 4 ساعات)' },
        { period: 8, pair: handoverPair, note: 'الوجبة التاسعة (تسليم المناوبة 8:00ص) — نفس الثنائي المستلم' },
      ];

      schedulePlan.forEach(({ period, pair, note }) => {
        assignments[period] = {
          periodIndex: period,
          slot1StaffId: pair.nurse.id,
          slot2StaffId: pair.anesthetist.id,
          nurseId: pair.nurse.id,
          anesthetistId: pair.anesthetist.id,
          pairId: pair.pairId,
          pairName: pair.alias,
          nurseReason: `ثنائي ثابت (${pair.alias}) • ${note} • إجمالي 4 ساعات متباعدة`,
          anesthetistReason: `ثنائي ثابت (${pair.alias}) • ${note} • إجمالي 4 ساعات متباعدة`,
          isCovered: true,
          hasConflict: false,
          conflictReason: null,
          isManualOverride: false,
          isTemporaryPair: pair.isTemporary,
          isCriticalPeriodSlot: false,
        };
      });

      handoverNurse = handoverPair.nurse;
      handoverAnes = handoverPair.anesthetist;
    }
  } else if (isStandardNine && availablePairs.length === 4) {
    // حالة 4 ثنائيات في الجدول القياسي (9 فترات):
    // نفس الثنائي p0 يستلم في الأولى (0) ويسلم في الأخيرة (8) مع الفترة (4) في المنتصف (راحة 6س بين كل منهما)
    const preselectedNurseId = shift.handover?.nurseOfficerId;
    const preselectedAnesId = shift.handover?.anesOfficerId;

    let criticalPool = availablePairs;
    if (preselectedNurseId || preselectedAnesId) {
      const others = availablePairs.filter(
        (p) => p.nurse.id !== preselectedNurseId && p.anesthetist.id !== preselectedAnesId
      );
      if (others.length >= 1) criticalPool = others;
    }

    const criticalPair = selectCriticalRotationPair(criticalPool, previousShifts) || availablePairs[3];
    const otherPairs = availablePairs.filter((p) => p.pairId !== criticalPair.pairId);

    if (preselectedNurseId || preselectedAnesId) {
      const idx = otherPairs.findIndex(
        (p) => p.nurse.id === preselectedNurseId || p.anesthetist.id === preselectedAnesId
      );
      if (idx > 0) {
        const m = otherPairs.splice(idx, 1)[0];
        otherPairs.unshift(m);
      }
    }

    const p0 = otherPairs[0]; // المستلم في 0 والمسلم في 8
    const p1 = otherPairs[1];
    const p2 = otherPairs[2];
    const p3 = criticalPair;

    const plan = [
      { period: 0, pair: p0, note: 'استلام المناوبة (أول الخفارة)' },
      { period: 1, pair: p1, note: 'توزيع متوازن دون تتابع' },
      { period: 2, pair: p2, note: 'توزيع متوازن دون تتابع' },
      { period: 3, pair: p3, note: 'توزيع متوازن دون تتابع' },
      { period: 4, pair: p0, note: 'فترة منتصف الخفارة (راحة 6 ساعات)' },
      { period: 5, pair: p1, note: 'توزيع متوازن دون تتابع' },
      { period: 6, pair: p2, note: 'توزيع متوازن دون تتابع' },
      { period: 7, pair: p3, isCritical: true, note: 'ثنائي الفترة الحرجة (4:00ص - 6:00ص)' },
      { period: 8, pair: p0, note: 'تسليم المناوبة (نفس الثنائي المستلم)' },
    ];

    plan.forEach(({ period, pair, isCritical, note }) => {
      assignments[period] = {
        periodIndex: period,
        slot1StaffId: pair.nurse.id,
        slot2StaffId: pair.anesthetist.id,
        nurseId: pair.nurse.id,
        anesthetistId: pair.anesthetist.id,
        pairId: pair.pairId,
        pairName: pair.alias,
        nurseReason: `${note} • ${pair.alias}`,
        anesthetistReason: `${note} • ${pair.alias}`,
        isCovered: true,
        hasConflict: false,
        conflictReason: null,
        isManualOverride: false,
        isTemporaryPair: pair.isTemporary,
        isCriticalPeriodSlot: !!isCritical,
      };
    });

    handoverNurse = p0.nurse;
    handoverAnes = p0.anesthetist;
  } else if (availablePairs.length > 0 && periodsCount > 0) {
    // محرك التوزيع الذكي المفتوح للفترات المخصصة (3، 4، 6، 8، إلخ) باستخدام الثنائيات المتاحة
    const sortedPairs = [...availablePairs];
    const preselectedNurseId = shift.handover?.nurseOfficerId;
    const preselectedAnesId = shift.handover?.anesOfficerId;

    if (preselectedNurseId || preselectedAnesId) {
      const idx = sortedPairs.findIndex(
        (p) => p.nurse.id === preselectedNurseId || p.anesthetist.id === preselectedAnesId
      );
      if (idx > 0) {
        const m = sortedPairs.splice(idx, 1)[0];
        sortedPairs.unshift(m);
      }
    } else {
      sortedPairs.sort((a, b) => {
        const hA = (a.nurse.handoverOfficerCount || 0) + (a.anesthetist.handoverOfficerCount || 0);
        const hB = (b.nurse.handoverOfficerCount || 0) + (b.anesthetist.handoverOfficerCount || 0);
        return hA - hB || a.totalWorkHours - b.totalWorkHours;
      });
    }

    const handoverPair = sortedPairs[0];
    const pairHours = new Map<string, number>();
    sortedPairs.forEach((p) => pairHours.set(p.pairId, 0));

    // تثبيت الثنائي المستلم هو نفسه المسلم (أول فترة وآخر فترة)
    if (periodsCount >= 1) {
      const p0 = shiftPeriods[0];
      assignments[0] = {
        periodIndex: 0,
        slot1StaffId: handoverPair.nurse.id,
        slot2StaffId: handoverPair.anesthetist.id,
        nurseId: handoverPair.nurse.id,
        anesthetistId: handoverPair.anesthetist.id,
        pairId: handoverPair.pairId,
        pairName: handoverPair.alias,
        nurseReason: `استلام المناوبة (${p0.displayTime}) — مشرف التسليم والاستلام`,
        anesthetistReason: `استلام المناوبة (${p0.displayTime}) — مشرف التسليم والاستلام`,
        isCovered: true,
        hasConflict: false,
        conflictReason: null,
        isManualOverride: false,
        isTemporaryPair: handoverPair.isTemporary,
        isCriticalPeriodSlot: p0.criticalHours > 0,
      };
      pairHours.set(handoverPair.pairId, (pairHours.get(handoverPair.pairId) || 0) + p0.totalDurationHours);
    }

    if (periodsCount >= 2) {
      const lastIdx = periodsCount - 1;
      const pLast = shiftPeriods[lastIdx];
      assignments[lastIdx] = {
        periodIndex: lastIdx,
        slot1StaffId: handoverPair.nurse.id,
        slot2StaffId: handoverPair.anesthetist.id,
        nurseId: handoverPair.nurse.id,
        anesthetistId: handoverPair.anesthetist.id,
        pairId: handoverPair.pairId,
        pairName: handoverPair.alias,
        nurseReason: `تسليم المناوبة (${pLast.displayTime}) — نفس الثنائي المستلم`,
        anesthetistReason: `تسليم المناوبة (${pLast.displayTime}) — نفس الثنائي المستلم`,
        isCovered: true,
        hasConflict: false,
        conflictReason: null,
        isManualOverride: false,
        isTemporaryPair: handoverPair.isTemporary,
        isCriticalPeriodSlot: pLast.criticalHours > 0,
      };
      pairHours.set(handoverPair.pairId, (pairHours.get(handoverPair.pairId) || 0) + pLast.totalDurationHours);
    }

    // توزيع الفترات الوسطية بعدالة ومنع التتابع قدر الإمكان
    for (let i = 1; i < periodsCount - 1; i++) {
      const def = shiftPeriods[i];
      const prevPairId = assignments[i - 1]?.pairId;
      const nextPairId = assignments[i + 1]?.pairId;

      const candidates = [...sortedPairs].sort((a, b) => {
        const adjA = (a.pairId === prevPairId || a.pairId === nextPairId) ? 1 : 0;
        const adjB = (b.pairId === prevPairId || b.pairId === nextPairId) ? 1 : 0;
        if (adjA !== adjB) return adjA - adjB;

        const hrsA = pairHours.get(a.pairId) || 0;
        const hrsB = pairHours.get(b.pairId) || 0;
        if (hrsA !== hrsB) return hrsA - hrsB;

        if (def.criticalHours > 0) {
          return a.totalCriticalHours - b.totalCriticalHours;
        }
        return a.totalWorkHours - b.totalWorkHours;
      });

      const chosen = candidates[0];
      const isAdj = chosen.pairId === prevPairId || chosen.pairId === nextPairId;

      assignments[i] = {
        periodIndex: i,
        slot1StaffId: chosen.nurse.id,
        slot2StaffId: chosen.anesthetist.id,
        nurseId: chosen.nurse.id,
        anesthetistId: chosen.anesthetist.id,
        pairId: chosen.pairId,
        pairName: chosen.alias,
        nurseReason: `توزيع مرن (${def.displayTime}) • ${chosen.alias}`,
        anesthetistReason: `توزيع مرن (${def.displayTime}) • ${chosen.alias}`,
        isCovered: true,
        hasConflict: isAdj,
        conflictReason: isAdj ? 'تنبيه: تكليف فترتين متتاليتين لضمان التغطية حسب عدد الفرق المتاحة' : null,
        isManualOverride: false,
        isTemporaryPair: chosen.isTemporary,
        isCriticalPeriodSlot: def.criticalHours > 0,
      };

      pairHours.set(chosen.pairId, (pairHours.get(chosen.pairId) || 0) + def.totalDurationHours);
    }

    handoverNurse = handoverPair.nurse;
    handoverAnes = handoverPair.anesthetist;
  } else {
    // حالة الكوادر غير المكتملة ثنائياً: توزيع فردي ذكي عبر جميع الفترات المحددة
    if (availablePairs.length === 0) {
      warnings.push('تنبيه: يتم التوزيع الفردي الذكي لعدم توفر ثنائيات مكتملة.');
    }

    const presentNurses = allStaff.filter((s) => s.isActive && !shift.leaves.some((l) => l.employeeId === s.id) && (s.role === 'nurse' || s.role === 'nursing'));
    const presentAnes = allStaff.filter((s) => s.isActive && !shift.leaves.some((l) => l.employeeId === s.id) && (s.role === 'anesthetist' || s.role === 'anesthesia'));

    const nurseHours = new Map<string, number>();
    const anesHours = new Map<string, number>();
    presentNurses.forEach((n) => nurseHours.set(n.id, 0));
    presentAnes.forEach((a) => anesHours.set(a.id, 0));

    // تثبيت نفس المستلم في الأولى والمسلم في الأخيرة إذا توفر كادر
    const firstNurse = presentNurses.length > 0
      ? [...presentNurses].sort((a, b) => a.handoverOfficerCount - b.handoverOfficerCount || a.totalWorkHours - b.totalWorkHours)[0]
      : null;
    const firstAnes = presentAnes.length > 0
      ? [...presentAnes].sort((a, b) => a.handoverOfficerCount - b.handoverOfficerCount || a.totalWorkHours - b.totalWorkHours)[0]
      : null;

    for (let i = 0; i < periodsCount; i++) {
      const def = shiftPeriods[i];
      const isHandoverEdge = i === 0 || (periodsCount >= 2 && i === periodsCount - 1);

      let selNurse: StaffMember | null = null;
      let selAnes: StaffMember | null = null;

      if (isHandoverEdge && firstNurse) {
        selNurse = firstNurse;
      } else if (presentNurses.length > 0) {
        const sorted = [...presentNurses].sort((a, b) => {
          const hA = nurseHours.get(a.id) || 0;
          const hB = nurseHours.get(b.id) || 0;
          return hA - hB || a.totalWorkHours - b.totalWorkHours;
        });
        selNurse = sorted[0];
      }

      if (isHandoverEdge && firstAnes) {
        selAnes = firstAnes;
      } else if (presentAnes.length > 0) {
        const sorted = [...presentAnes].sort((a, b) => {
          const hA = anesHours.get(a.id) || 0;
          const hB = anesHours.get(b.id) || 0;
          return hA - hB || a.totalWorkHours - b.totalWorkHours;
        });
        selAnes = sorted[0];
      }

      if (selNurse) nurseHours.set(selNurse.id, (nurseHours.get(selNurse.id) || 0) + def.totalDurationHours);
      if (selAnes) anesHours.set(selAnes.id, (anesHours.get(selAnes.id) || 0) + def.totalDurationHours);

      assignments[i] = {
        periodIndex: i,
        slot1StaffId: selNurse ? selNurse.id : null,
        slot2StaffId: selAnes ? selAnes.id : null,
        nurseId: selNurse ? selNurse.id : null,
        anesthetistId: selAnes ? selAnes.id : null,
        nurseReason: selNurse
          ? isHandoverEdge
            ? `مشرف التسليم والاستلام (${def.displayTime})`
            : `تكليف فردي متوازن (${selNurse.name})`
          : 'شاغر',
        anesthetistReason: selAnes
          ? isHandoverEdge
            ? `مشرف التسليم والاستلام (${def.displayTime})`
            : `تكليف فردي متوازن (${selAnes.name})`
          : 'شاغر',
        isCovered: selNurse !== null && selAnes !== null,
        hasConflict: false,
        conflictReason: null,
        isManualOverride: false,
        isCriticalPeriodSlot: def.criticalHours > 0,
      };
    }

    handoverNurse = firstNurse;
    handoverAnes = firstAnes;
  }

  // التحقق النهائي من اكتمال التغطية
  const uncoveredCount = assignments.filter((a) => !a || !a.isCovered).length;
  if (uncoveredCount > 0) {
    isComplete = false;
    warnings.push(`يوجد ${uncoveredCount} فترات غير مغطاة بالكامل بكادر مؤهل!`);
  }

  return {
    assignments,
    isCoverageComplete: isComplete,
    warnings,
    handoverOfficers: {
      nurseOfficer: handoverNurse,
      anesOfficer: handoverAnes,
    },
  };
}

/**
 * Finds the most suitable qualified substitute for an emergency short exit (1 or 2 hours)
 */
export function findBestSubstituteForEmergencyExit(
  allStaff: StaffMember[],
  shift: Shift,
  exitingStaffId: string,
  role: Role,
  exitTimeStr: string,
  returnTimeStr: string
): { substitute: StaffMember | null; reason: string; warnings: string[] } {
  const warnings: string[] = [];
  const leaveEmployeeIds = new Set(shift.leaves.map((l) => l.employeeId));

  // Eligible pool: Active staff with same role, not on leave, not the exiting person
  const candidates = allStaff.filter(
    (s) => s.isActive && s.role === role && s.id !== exitingStaffId && !leaveEmployeeIds.has(s.id)
  );

  if (candidates.length === 0) {
    return {
      substitute: null,
      reason: 'لا يوجد بديل مؤهل متاح من نفس التخصص',
      warnings: ['تعذر العثور على بديل: جميع الكوادر إما مجازون أو غير متاحين'],
    };
  }

  // Check who is already on duty during this period
  const shiftPeriods = getShiftPeriods(shift);
  const affectedPeriods: number[] = [];
  for (let i = 0; i < shiftPeriods.length; i++) {
    const assignment = shift.assignments.find((a) => a.periodIndex === i);
    if (assignment && getPeriodSlotIds(assignment).includes(exitingStaffId)) {
      affectedPeriods.push(i);
    }
  }

  // Score candidates
  const scoredCandidates = candidates.map((cand) => {
    let score = cand.totalWorkHours * 10 + cand.totalExtraCoverageHours * 8;

    // Check if this candidate is already assigned to the affected period(s)
    let isBusyInPeriod = false;
    let hasConsecutiveIssue = false;

    affectedPeriods.forEach((pIdx) => {
      const assignment = shift.assignments.find((a) => a.periodIndex === pIdx);
      if (assignment && getPeriodSlotIds(assignment).includes(cand.id)) {
        isBusyInPeriod = true;
      }

      // Check adjacent periods to avoid 4 continuous hours
      const prevAssignment = shift.assignments.find((a) => a.periodIndex === pIdx - 1);
      const nextAssignment = shift.assignments.find((a) => a.periodIndex === pIdx + 1);

      if (prevAssignment && getPeriodSlotIds(prevAssignment).includes(cand.id)) {
        hasConsecutiveIssue = true;
      }
      if (nextAssignment && getPeriodSlotIds(nextAssignment).includes(cand.id)) {
        hasConsecutiveIssue = true;
      }
    });

    if (isBusyInPeriod) {
      score += 50000; // Cannot substitute for oneself or during own slot
    }
    if (hasConsecutiveIssue) {
      score += 2000;
    }

    // Critical hours overlap
    const criticalMins = calculateCriticalMinutesOverlap(exitTimeStr, returnTimeStr);
    if (criticalMins > 0) {
      score += cand.totalCriticalHours * 20;
    }

    return {
      member: cand,
      score,
      isBusyInPeriod,
      hasConsecutiveIssue,
    };
  });

  scoredCandidates.sort((a, b) => a.score - b.score);
  const best = scoredCandidates[0];

  if (best.isBusyInPeriod) {
    warnings.push('تنبيه: جميع البدلاء المتاحين مرتبطون بمهام في نفس الفترة!');
  }
  if (best.hasConsecutiveIssue) {
    warnings.push('ملاحظة: تكليف هذا البديل قد يجعله يعمل فترات متقاربة، يرجى مراجعة المشرف.');
  }

  const reason = `تم الاختيار بناءً على أقل رصيد ساعات عمل تراكمية (${best.member.totalWorkHours}س) وأعلى جاهزية راحة`;
  return { substitute: best.member, reason, warnings };
}

/**
 * Re-computes cumulative metrics across all 9 shifts for each staff member.
 * Ensures total hours, extra coverage, critical hours, and late night counters are 100% accurate.
 */
export function recalculateAllStaffMetrics(
  allStaff: StaffMember[],
  allShifts: Shift[]
): StaffMember[] {
  // Initialize counters map
  const metricsMap = new Map<
    string,
    {
      totalWorkHours: number;
      totalExtraCoverageHours: number;
      totalCriticalHours: number;
      lateNightPeriodsCount: number;
      shiftsAttendedCount: number;
      handoverOfficerCount: number;
      consecutiveShiftsWithCritical: number;
    }
  >();

  allStaff.forEach((s) => {
    metricsMap.set(s.id, {
      totalWorkHours: 0,
      totalExtraCoverageHours: 0,
      totalCriticalHours: 0,
      lateNightPeriodsCount: 0,
      shiftsAttendedCount: 0,
      handoverOfficerCount: 0,
      consecutiveShiftsWithCritical: 0,
    });
  });

  // Track shift attendance and critical shifts sequence
  allShifts.forEach((shift) => {
    const leaveSet = new Set(shift.leaves.map((l) => l.employeeId));
    const workedInThisShift = new Set<string>();
    const workedCriticalInThisShift = new Set<string>();
    const shiftPeriods = getShiftPeriods(shift);

    // Process periods (supports Nurse+Anes, Nurse+Nurse, Anes+Anes, Solo, Vacant)
    shift.assignments.forEach((assignment) => {
      const def = shiftPeriods[assignment.periodIndex];
      if (!def) return;

      const uniqueSlotIds = Array.from(
        new Set(getPeriodSlotIds(assignment).filter((id): id is string => Boolean(id)))
      );

      uniqueSlotIds.forEach((staffId) => {
        if (metricsMap.has(staffId)) {
          const m = metricsMap.get(staffId)!;
          m.totalWorkHours += def.totalDurationHours;
          m.totalCriticalHours += def.criticalHours;
          if (def.isLateNight) m.lateNightPeriodsCount += 1;
          workedInThisShift.add(staffId);
          if (def.criticalHours > 0) workedCriticalInThisShift.add(staffId);
        }
      });
    });

    // Process emergency exits adjustments
    shift.emergencyExits.forEach((exit) => {
      const exitHours = exit.durationMinutes / 60;
      const criticalHours = exit.criticalMinutesOverlap / 60;

      // Exiting staff loses these hours
      if (metricsMap.has(exit.employeeId)) {
        const m = metricsMap.get(exit.employeeId)!;
        m.totalWorkHours = Math.max(0, m.totalWorkHours - exitHours);
        m.totalCriticalHours = Math.max(0, m.totalCriticalHours - criticalHours);
      }

      // Substitute staff gains these hours as work + extra coverage!
      if (metricsMap.has(exit.substituteId)) {
        const m = metricsMap.get(exit.substituteId)!;
        m.totalWorkHours += exitHours;
        m.totalExtraCoverageHours += exitHours;
        m.totalCriticalHours += criticalHours;
        workedInThisShift.add(exit.substituteId);
        if (criticalHours > 0) workedCriticalInThisShift.add(exit.substituteId);
      }
    });

    // Handover officer count (tracks both nurse and anesthetist officers)
    if (shift.handover) {
      if (shift.handover.nurseOfficerId && metricsMap.has(shift.handover.nurseOfficerId)) {
        metricsMap.get(shift.handover.nurseOfficerId)!.handoverOfficerCount += 1;
      }
      if (shift.handover.anesOfficerId && metricsMap.has(shift.handover.anesOfficerId)) {
        metricsMap.get(shift.handover.anesOfficerId)!.handoverOfficerCount += 1;
      }
      if (!shift.handover.nurseOfficerId && !shift.handover.anesOfficerId && shift.handover.officerId && metricsMap.has(shift.handover.officerId)) {
        metricsMap.get(shift.handover.officerId)!.handoverOfficerCount += 1;
      }
    }

    // Update attendance count (only if present and not on leave)
    allStaff.forEach((s) => {
      if (!leaveSet.has(s.id) && workedInThisShift.has(s.id)) {
        metricsMap.get(s.id)!.shiftsAttendedCount += 1;
      }

      // Update consecutive shifts with critical
      const m = metricsMap.get(s.id)!;
      if (workedCriticalInThisShift.has(s.id)) {
        m.consecutiveShiftsWithCritical += 1;
      } else {
        m.consecutiveShiftsWithCritical = 0;
      }
    });
  });

  return allStaff.map((staff) => {
    const updated = metricsMap.get(staff.id);
    if (!updated) return staff;
    return {
      ...staff,
      totalWorkHours: parseFloat(updated.totalWorkHours.toFixed(1)),
      totalExtraCoverageHours: parseFloat(updated.totalExtraCoverageHours.toFixed(1)),
      totalCriticalHours: parseFloat(updated.totalCriticalHours.toFixed(1)),
      lateNightPeriodsCount: updated.lateNightPeriodsCount,
      shiftsAttendedCount: updated.shiftsAttendedCount,
      handoverOfficerCount: updated.handoverOfficerCount,
      consecutiveShiftsWithCritical: updated.consecutiveShiftsWithCritical,
    };
  });
}

/**
 * Assigns or rotates the Handover Officers (one Nurse and one Anesthetist) for a given shift fairly.
 * Selects eligible active members with the lowest handoverOfficerCount in each category.
 */
export function selectFairHandoverOfficers(
  allStaff: StaffMember[],
  shift: Shift
): {
  nurseOfficer: { id: string; name: string } | null;
  anesOfficer: { id: string; name: string } | null;
} {
  const leaveSet = new Set(shift.leaves.map((l) => l.employeeId));
  const eligible = allStaff.filter((s) => s.isActive && !leaveSet.has(s.id));

  const eligibleNurses = eligible.filter((s) => s.role === 'nurse');
  const eligibleAnes = eligible.filter((s) => s.role === 'anesthetist');

  // Check if there are intact pairs where both nurse and anesthetist are eligible and present
  const presentPairs: { nurse: StaffMember; anes: StaffMember }[] = [];
  eligibleNurses.forEach((nurse) => {
    if (nurse.pairedWithId) {
      const partner = eligibleAnes.find((a) => a.id === nurse.pairedWithId);
      if (partner) {
        presentPairs.push({ nurse, anes: partner });
      }
    }
  });

  if (presentPairs.length > 0) {
    // Sort present pairs by least handoverOfficerCount and least total work hours
    presentPairs.sort((a, b) => {
      const handoverBurdenA = (a.nurse.handoverOfficerCount || 0) + (a.anes.handoverOfficerCount || 0);
      const handoverBurdenB = (b.nurse.handoverOfficerCount || 0) + (b.anes.handoverOfficerCount || 0);
      if (handoverBurdenA !== handoverBurdenB) return handoverBurdenA - handoverBurdenB;

      const hoursA = (a.nurse.totalWorkHours || 0) + (a.anes.totalWorkHours || 0);
      const hoursB = (b.nurse.totalWorkHours || 0) + (b.anes.totalWorkHours || 0);
      return hoursA - hoursB;
    });

    const chosenPair = presentPairs[0];
    return {
      nurseOfficer: { id: chosenPair.nurse.id, name: chosenPair.nurse.name },
      anesOfficer: { id: chosenPair.anes.id, name: chosenPair.anes.name },
    };
  }

  eligibleNurses.sort((a, b) => {
    if (a.handoverOfficerCount !== b.handoverOfficerCount) {
      return a.handoverOfficerCount - b.handoverOfficerCount;
    }
    return a.totalWorkHours - b.totalWorkHours;
  });

  eligibleAnes.sort((a, b) => {
    if (a.handoverOfficerCount !== b.handoverOfficerCount) {
      return a.handoverOfficerCount - b.handoverOfficerCount;
    }
    return a.totalWorkHours - b.totalWorkHours;
  });

  const bestNurse = eligibleNurses[0] || null;
  const bestAnes = eligibleAnes[0] || null;

  return {
    nurseOfficer: bestNurse ? { id: bestNurse.id, name: bestNurse.name } : null,
    anesOfficer: bestAnes ? { id: bestAnes.id, name: bestAnes.name } : null,
  };
}

export function selectFairHandoverOfficer(
  allStaff: StaffMember[],
  shift: Shift
): { officerId: string; officerName: string; officerRole: Role } | null {
  const pair = selectFairHandoverOfficers(allStaff, shift);
  if (pair.nurseOfficer) {
    return {
      officerId: pair.nurseOfficer.id,
      officerName: pair.nurseOfficer.name,
      officerRole: 'nurse',
    };
  }
  if (pair.anesOfficer) {
    return {
      officerId: pair.anesOfficer.id,
      officerName: pair.anesOfficer.name,
      officerRole: 'anesthetist',
    };
  }
  return null;
}

/**
 * Generates initial 9 shifts structure based on standard schedule (18h shift + 3 days rest)
 */
export function generateMonthlyShiftsStructure(startDateStr: string = '2026-11-01'): Shift[] {
  const shifts: Shift[] = [];
  let currentDate = new Date(startDateStr);

  for (let shiftNum = 1; shiftNum <= 9; shiftNum++) {
    const startIso = currentDate.toISOString().split('T')[0];
    const nextDay = new Date(currentDate);
    nextDay.setDate(nextDay.getDate() + 1);
    const endIso = nextDay.toISOString().split('T')[0];

    const emptyAssignments: PeriodAssignment[] = PERIOD_DEFINITIONS.map((p) => ({
      periodIndex: p.index,
      slot1StaffId: null,
      slot2StaffId: null,
      nurseId: null,
      anesthetistId: null,
      nurseReason: 'في انتظار التوزيع الذكي أو التحديد اليدوي',
      anesthetistReason: 'في انتظار التوزيع الذكي أو التحديد اليدوي',
      isCovered: false,
      hasConflict: false,
      conflictReason: null,
      isManualOverride: false,
    }));

    const handover: HandoverRecord = {
      shiftNumber: shiftNum,
      shiftId: `shift-${shiftNum}`,
      startDate: startIso,
      endDate: endIso,
      nurseOfficerId: null,
      nurseOfficerName: 'لم يحدد بعد',
      anesOfficerId: null,
      anesOfficerName: 'لم يحدد بعد',
      officerId: null,
      officerName: 'لم يحدد بعد',
      officerRole: null,
      handoverTime: '8:00ص',
      handoverNotes: '',
      followUpIssues: '',
      teamReceiptConfirmation: false,
      supervisorSignature: '',
      status: 'pending',
      approvedAt: null,
    };

    shifts.push({
      id: `shift-${shiftNum}`,
      number: shiftNum,
      startDate: startIso,
      endDate: endIso,
      startTime: '2:00م',
      endTime: '8:00ص',
      status: 'draft',
      leaves: [],
      emergencyExits: [],
      assignments: emptyAssignments,
      handover,
      isCoverageComplete: false,
      warningMessages: [],
      supervisorApproval: {
        isApproved: false,
        approvedBy: '',
        approvedAt: null,
        notes: '',
      },
    });

    // Advance by 1 day (shift duration) + 3 days rest = 4 days total per cycle
    currentDate.setDate(currentDate.getDate() + 4);
  }

  return shifts;
}

/**
 * توليد وتوزيع المناوبتين (Shift A & Shift B) المتوازنتين بالتساوي
 * مع الحفاظ الصارم على الثنائيات الثابتة (Pairs) معاً في نفس المناوبة ككتلة واحدة غير قابلة للتجزئة.
 */
export function generateShiftSchedule(
  activeStaff: StaffMember[],
  history: Record<string, { totalHours?: number }> = {}
): { shiftA: StaffMember[]; shiftB: StaffMember[] } {
  // 1. Identify all intact pairs in activeStaff (both nurse and anesthetist present and active)
  const intactPairs: { nurse: StaffMember; anesthetist: StaffMember; totalHours: number }[] = [];
  const pairedIds = new Set<string>();

  const nurses = activeStaff.filter((s) => s.role === 'nursing' || s.role === 'nurse');
  const anesthetics = activeStaff.filter((s) => s.role === 'anesthesia' || s.role === 'anesthetist');

  nurses.forEach((nurse) => {
    if (nurse.pairedWithId) {
      const partner = anesthetics.find((a) => a.id === nurse.pairedWithId);
      if (partner) {
        pairedIds.add(nurse.id);
        pairedIds.add(partner.id);
        const hoursNurse = history[nurse.id]?.totalHours ?? nurse.totalWorkHours ?? nurse.totalHours ?? 0;
        const hoursAnes = history[partner.id]?.totalHours ?? partner.totalWorkHours ?? partner.totalHours ?? 0;
        intactPairs.push({
          nurse,
          anesthetist: partner,
          totalHours: hoursNurse + hoursAnes,
        });
      }
    }
  });

  // Sort pairs by combined hours to alternate and balance between Shift A and Shift B
  intactPairs.sort((a, b) => a.totalHours - b.totalHours);

  const shiftAPairs: { nurse: StaffMember; anesthetist: StaffMember }[] = [];
  const shiftBPairs: { nurse: StaffMember; anesthetist: StaffMember }[] = [];

  let hoursShiftA = 0;
  let hoursShiftB = 0;

  intactPairs.forEach((pair) => {
    if (hoursShiftA <= hoursShiftB) {
      shiftAPairs.push(pair);
      hoursShiftA += pair.totalHours;
    } else {
      shiftBPairs.push(pair);
      hoursShiftB += pair.totalHours;
    }
  });

  // 2. Remaining unpaired staff
  const unpairedNurses = nurses.filter((n) => !pairedIds.has(n.id));
  const unpairedAnesthetics = anesthetics.filter((a) => !pairedIds.has(a.id));

  const sortByLeastHours = (staffList: StaffMember[]) => {
    return [...staffList].sort((a, b) => {
      const hoursA = history[a.id]?.totalHours ?? a.totalWorkHours ?? a.totalHours ?? 0;
      const hoursB = history[b.id]?.totalHours ?? b.totalWorkHours ?? b.totalHours ?? 0;
      return hoursA - hoursB;
    });
  };

  const sortedUnpairedNurses = sortByLeastHours(unpairedNurses);
  const sortedUnpairedAnes = sortByLeastHours(unpairedAnesthetics);

  const halfNurses = Math.ceil(sortedUnpairedNurses.length / 2);
  const halfAnes = Math.ceil(sortedUnpairedAnes.length / 2);

  const shiftA = [
    ...shiftAPairs.map((p) => p.nurse),
    ...shiftAPairs.map((p) => p.anesthetist),
    ...sortedUnpairedNurses.slice(0, halfNurses),
    ...sortedUnpairedAnes.slice(0, halfAnes),
  ];

  const shiftB = [
    ...shiftBPairs.map((p) => p.nurse),
    ...shiftBPairs.map((p) => p.anesthetist),
    ...sortedUnpairedNurses.slice(halfNurses),
    ...sortedUnpairedAnes.slice(halfAnes),
  ];

  return { shiftA, shiftB };
}

