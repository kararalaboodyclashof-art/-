import { MedicationCategory, MedicationFrequency, ScheduledDose, MedicationItem, PatientRecord, Role, PeriodDefinition, Shift, StaffMember } from '../types';
import { PERIOD_DEFINITIONS, getShiftPeriods, getPeriodNursingMembers, getPeriodAnesMembers, formatPeriodNursesTag } from './fairnessEngine';
import { formatTime12h, parseTimeComponents, toShiftOffsetMinutes } from './timeUtils';

export const FREQUENCY_CONFIG: Record<MedicationFrequency, { label: string; intervalHours: number; dosesPerDay: number }> = {
  once: {
    label: 'جرعة واحدة فقط',
    intervalHours: 24,
    dosesPerDay: 1,
  },
  q12h: {
    label: 'مرتين في اليوم (كل 12 ساعة)',
    intervalHours: 12,
    dosesPerDay: 2,
  },
  q8h: {
    label: 'ثلاث مرات في اليوم (كل 8 ساعات)',
    intervalHours: 8,
    dosesPerDay: 3,
  },
  q6h: {
    label: 'أربع مرات في اليوم (كل 6 ساعات)',
    intervalHours: 6,
    dosesPerDay: 4,
  },
};

/**
 * Finds the matching period index in `periods` for a given shift offset in minutes (from 2:00م / shiftStart).
 */
export function findPeriodIndexForShiftOffset(
  minsFromShiftStart: number,
  periods: PeriodDefinition[],
  shiftStartTime: string = '2:00م'
): number {
  const activePeriods = periods && periods.length > 0 ? periods : PERIOD_DEFINITIONS;
  if (activePeriods.length === 0) return 0;

  let cursor = 0;
  for (let i = 0; i < activePeriods.length; i++) {
    const p = activePeriods[i];
    const startOff = toShiftOffsetMinutes(p.startTime, shiftStartTime);
    const durMins = Math.max(15, Math.round((p.totalDurationHours || 2) * 60));
    const endOff = startOff + durMins;

    // Last period includes exact boundary at shift end
    const isLast = i === activePeriods.length - 1;
    if (
      (minsFromShiftStart >= startOff && minsFromShiftStart < endOff) ||
      (isLast && minsFromShiftStart >= startOff && minsFromShiftStart <= endOff)
    ) {
      return p.index;
    }

    // Fallback sequential window tracking in case custom periods start before shiftStartTime
    if (minsFromShiftStart >= cursor && minsFromShiftStart < cursor + durMins) {
      return p.index;
    }
    cursor += durMins;
  }

  // Nearest period fallback if time falls outside defined custom period windows
  let bestIdx = activePeriods[0].index;
  let bestDist = Infinity;
  for (const p of activePeriods) {
    const startOff = toShiftOffsetMinutes(p.startTime, shiftStartTime);
    const midOff = startOff + Math.round(((p.totalDurationHours || 2) * 60) / 2);
    const dist = Math.abs(minsFromShiftStart - midOff);
    if (dist < bestDist) {
      bestDist = dist;
      bestIdx = p.index;
    }
  }
  return bestIdx;
}

/**
 * Calculates all scheduled doses within the active shift window starting from `initialTime`
 * and advancing forward by frequency interval (6h, 8h, 12h), formatted strictly in 12-hour (ص / م).
 */
export function calculateMedicationDoses(
  initialTime: string,
  frequency: MedicationFrequency,
  medicationId: string,
  customPeriods?: PeriodDefinition[]
): ScheduledDose[] {
  const intervalHours = FREQUENCY_CONFIG[frequency]?.intervalHours || 8;
  const intervalMins = intervalHours * 60;

  const activePeriods = customPeriods && customPeriods.length > 0 ? customPeriods : PERIOD_DEFINITIONS;
  const shiftStartStr = activePeriods[0]?.startTime || '2:00م';
  const startParsed = parseTimeComponents(shiftStartStr);
  const SHIFT_START_MINS = startParsed.hour24 * 60 + startParsed.minute;

  // Compute total shift span from active periods (default 18 hours = 1080 mins)
  const totalSpanMins = Math.max(
    60,
    Math.round(activePeriods.reduce((sum, p) => sum + (p.totalDurationHours || 2), 0) * 60)
  );

  const normalizedInitial = formatTime12h(initialTime);
  const firstOffset = toShiftOffsetMinutes(normalizedInitial, shiftStartStr); // 0..1439

  const matchedOffsets: number[] = [];

  if (frequency === 'once') {
    matchedOffsets.push(firstOffset);
  } else {
    // If initialTime falls inside [0, totalSpanMins], start at firstOffset and step forward.
    // If initialTime falls before shiftStart (e.g. 12:00م for a 2:00م shift), advance from (firstOffset - 1440) into [0, totalSpanMins].
    let cursor = firstOffset <= totalSpanMins ? firstOffset : firstOffset - 1440;
    let safety = 0;
    while (cursor <= totalSpanMins && safety < 24) {
      if (cursor >= 0 && !matchedOffsets.includes(cursor)) {
        matchedOffsets.push(cursor);
      }
      cursor += intervalMins;
      safety++;
    }
    if (matchedOffsets.length === 0) {
      matchedOffsets.push(firstOffset);
    }
  }

  matchedOffsets.sort((a, b) => a - b);

  return matchedOffsets.map((minsFromShiftStart, idx) => {
    const absMins = SHIFT_START_MINS + minsFromShiftStart;
    const dayOffset = absMins < 1440 ? 0 : 1;
    const minsIntoDay = ((absMins % 1440) + 1440) % 1440;
    const hour = Math.floor(minsIntoDay / 60);
    const min = minsIntoDay % 60;
    const internalTimeStr = `${hour.toString().padStart(2, '0')}:${min.toString().padStart(2, '0')}`;
    const timeStr12h = formatTime12h(internalTimeStr);

    const periodIndex = findPeriodIndexForShiftOffset(minsFromShiftStart, activePeriods, shiftStartStr);

    return {
      id: `${medicationId}-dose-${idx + 1}-${Date.now().toString(36)}`,
      medicationId,
      doseTime: timeStr12h,
      dayOffset,
      periodIndex,
      status: 'pending',
      givenAt: null,
      givenByStaffId: null,
      givenByStaffName: null,
    };
  });
}

/**
 * Re-maps existing doses' periodIndex and normalizes doseTime to 12h when shift custom periods are changed.
 */
export function remapMedicationsToPeriods(
  medications: MedicationItem[],
  periods: PeriodDefinition[]
): MedicationItem[] {
  const activePeriods = periods && periods.length > 0 ? periods : PERIOD_DEFINITIONS;
  const shiftStartStr = activePeriods[0]?.startTime || '2:00م';

  return medications.map((med) => ({
    ...med,
    initialTime: formatTime12h(med.initialTime),
    scheduledDoses: (med.scheduledDoses || []).map((dose) => {
      const offsetMins = toShiftOffsetMinutes(dose.doseTime, shiftStartStr);
      const newPeriodIndex = findPeriodIndexForShiftOffset(offsetMins, activePeriods, shiftStartStr);
      return {
        ...dose,
        doseTime: formatTime12h(dose.doseTime),
        periodIndex: newPeriodIndex,
      };
    }),
  }));
}

/**
 * Maps a dose's category to the corresponding role responsible for administering it
 */
export function getResponsibleRoleForCategory(category: MedicationCategory): Role {
  return category === 'anesthesia' ? 'anesthetist' : 'nurse';
}

/**
 * Returns formatted Arabic label for frequency
 */
export function getMedicationFrequencyLabel(frequency: MedicationFrequency): string {
  return FREQUENCY_CONFIG[frequency]?.label || frequency;
}

export interface PatientDoseEntry {
  medication: MedicationItem;
  dose: ScheduledDose;
  time12h: string;
  staffTag: string | null;
  hasMissingNursingStaff: boolean;
}

export interface PatientMedicationGroup {
  patientKey: string;
  patientId?: string;
  patientName: string;
  patientHeader: string;
  age?: string;
  weight?: string;
  bedNumber?: string;
  handoverNote?: string;
  medications: MedicationItem[];
  doses: PatientDoseEntry[];
}

export interface WhatsAppMedicationsExportOptions {
  includePatientMeta?: boolean; // default true
  ultraCompact?: boolean; // default false
  includeHandoverNotes?: boolean; // default false
}

export function normalizePatientNameKey(rawName?: string): string {
  return (rawName || '').trim().replace(/^المريض\s+/, '').trim();
}

export function formatPatientHeader(
  rawName?: string,
  age?: string,
  weight?: string,
  options?: { includeMeta?: boolean; prefixWithPatientWord?: boolean }
): string {
  const clean = (rawName || '').trim();
  const prefixWord = options?.prefixWithPatientWord !== false;
  const normName = normalizePatientNameKey(clean);
  const base = !clean
    ? prefixWord
      ? 'المريض غير محدد'
      : 'غير محدد'
    : prefixWord
      ? clean.startsWith('المريض ') || clean === 'المريض'
        ? clean
        : `المريض ${clean}`
      : normName || clean;

  if (options?.includeMeta === false) {
    return base;
  }

  const cleanAge = (age || '').trim();
  const cleanWeight = (weight || '').trim();
  const metaParts: string[] = [];
  if (cleanAge) metaParts.push(`العمر: ${cleanAge}`);
  if (cleanWeight) metaParts.push(`الوزن: ${cleanWeight}`);

  if (metaParts.length > 0) {
    return `${base} (${metaParts.join('، ')})`;
  }
  return base;
}

export function resolveDoseStaffTag(
  shift: Shift,
  periodIndex: number,
  category: MedicationCategory,
  staffMap: Map<string, StaffMember>
): { staffTag: string | null; hasMissingNursingStaff: boolean } {
  const assignment = shift.assignments.find((a) => a.periodIndex === periodIndex);
  if (category === 'anesthesia') {
    const anes = getPeriodAnesMembers(assignment, staffMap);
    return {
      staffTag: formatPeriodNursesTag(anes),
      hasMissingNursingStaff: anes.length === 0,
    };
  }
  const nurses = getPeriodNursingMembers(assignment, staffMap);
  return {
    staffTag: formatPeriodNursesTag(nurses),
    hasMissingNursingStaff: nurses.length === 0,
  };
}

/**
 * Groups shift medications by patient (single patient header with optional age/weight & handoverNote)
 * and resolves live nursing names per dose.
 */
export function groupMedicationsByPatient(
  shift: Shift,
  medications: MedicationItem[],
  staffMap: Map<string, StaffMember>
): PatientMedicationGroup[] {
  const shiftPeriods = getShiftPeriods(shift);
  const shiftStartStr = shiftPeriods[0]?.startTime || '2:00م';
  const groupsMap = new Map<string, PatientMedicationGroup>();

  const patientsList = shift.patients || [];
  const patientById = new Map<string, PatientRecord>();
  const patientByName = new Map<string, PatientRecord>();
  patientsList.forEach((p) => {
    patientById.set(p.id, p);
    const norm = normalizePatientNameKey(p.name);
    if (norm && !patientByName.has(norm)) {
      patientByName.set(norm, p);
    }
  });

  medications.forEach((med) => {
    const matchedPatient =
      (med.patientId ? patientById.get(med.patientId) : undefined) ||
      (med.patientName ? patientByName.get(normalizePatientNameKey(med.patientName)) : undefined);

    const resolvedName = (matchedPatient?.name || med.patientName || '').trim();
    const normKey = normalizePatientNameKey(resolvedName);
    const key = matchedPatient?.id || normKey || '__unnamed__';

    if (!groupsMap.has(key)) {
      const age = matchedPatient?.age?.trim() || undefined;
      const weight = matchedPatient?.weight?.trim() || undefined;
      const bedNumber = matchedPatient?.bedNumber?.trim() || med.bedNumber?.trim() || undefined;
      const handoverNote = matchedPatient?.handoverNote?.trim() || undefined;
      groupsMap.set(key, {
        patientKey: key,
        patientId: matchedPatient?.id || med.patientId,
        patientName: normKey || resolvedName || 'غير محدد',
        patientHeader: formatPatientHeader(resolvedName, age, weight),
        age,
        weight,
        bedNumber,
        handoverNote,
        medications: [],
        doses: [],
      });
    }
    const group = groupsMap.get(key)!;
    if (!group.bedNumber && med.bedNumber) group.bedNumber = med.bedNumber;
    group.medications.push(med);

    const sortedDoses = [...(med.scheduledDoses || [])].sort(
      (a, b) =>
        toShiftOffsetMinutes(a.doseTime, shiftStartStr) -
        toShiftOffsetMinutes(b.doseTime, shiftStartStr)
    );

    sortedDoses.forEach((dose) => {
      const { staffTag, hasMissingNursingStaff } = resolveDoseStaffTag(
        shift,
        dose.periodIndex,
        med.category,
        staffMap
      );
      group.doses.push({
        medication: med,
        dose,
        time12h: formatTime12h(dose.doseTime),
        staffTag,
        hasMissingNursingStaff,
      });
    });
  });

  return Array.from(groupsMap.values());
}

/**
 * Formats medications grouped by patient in clean, emoji-free, decoration-free plain text for WhatsApp.
 * Supports:
 * - includePatientMeta: show/hide Age & Weight beside patient name
 * - ultraCompact: combine all doses of each medication onto a single compact line
 * - includeHandoverNotes: optionally append quick synced patient/shift handover notes at the bottom
 */
export function formatPatientGroupedMedicationsText(
  shift: Shift,
  staffMap: Map<string, StaffMember>,
  medicationsOverride?: MedicationItem[],
  options?: WhatsAppMedicationsExportOptions
): string {
  const meds = medicationsOverride ?? shift.medications ?? [];
  const includeMeta = options?.includePatientMeta !== false;
  const ultraCompact = options?.ultraCompact === true;
  const includeHandoverNotes = options?.includeHandoverNotes === true;

  const shiftPeriods = getShiftPeriods(shift);
  const shiftStartStr = shiftPeriods[0]?.startTime || shift.startTime || '2:00م';

  const blocks: string[] = [];

  if (meds.length > 0) {
    const groups = groupMedicationsByPatient(shift, meds, staffMap);

    groups.forEach((group) => {
      const headerLine = formatPatientHeader(group.patientName, group.age, group.weight, {
        includeMeta,
        prefixWithPatientWord: true,
      });

      if (ultraCompact) {
        const lines: string[] = [headerLine];

        // Build per-medication chronological unconsumed dose queues (preserving med insertion order for ties)
        interface CompactDoseSlot {
          time12h: string;
          staffTag: string | null;
          offsetMins: number;
        }
        interface MedScheduleQueue {
          medName: string;
          orderIndex: number;
          slots: CompactDoseSlot[];
        }

        const medQueuesMap = new Map<string, MedScheduleQueue>();
        let orderCounter = 0;

        group.doses.forEach((entry) => {
          const medName = entry.medication.name.trim();
          if (!medQueuesMap.has(medName)) {
            medQueuesMap.set(medName, {
              medName,
              orderIndex: orderCounter++,
              slots: [],
            });
          }
          const queue = medQueuesMap.get(medName)!;
          const slotKeyStaff = entry.staffTag || '';
          const alreadyExists = queue.slots.some(
            (s) => s.time12h === entry.time12h && (s.staffTag || '') === slotKeyStaff
          );
          if (!alreadyExists) {
            queue.slots.push({
              time12h: entry.time12h,
              staffTag: entry.staffTag,
              offsetMins: toShiftOffsetMinutes(entry.time12h, shiftStartStr),
            });
          }
        });

        const medQueues = Array.from(medQueuesMap.values());
        medQueues.forEach((q) => {
          q.slots.sort((a, b) => a.offsetMins - b.offsetMins);
        });

        const formatRemainingSlotsForMeds = (names: string[], slots: CompactDoseSlot[]): string => {
          const nurseTimesMap = new Map<string, { staffTag: string | null; times: string[] }>();
          slots.forEach((slot) => {
            const nurseKey = slot.staffTag || '';
            if (!nurseTimesMap.has(nurseKey)) {
              nurseTimesMap.set(nurseKey, { staffTag: slot.staffTag, times: [slot.time12h] });
            } else {
              const bucket = nurseTimesMap.get(nurseKey)!;
              if (!bucket.times.includes(slot.time12h)) {
                bucket.times.push(slot.time12h);
              }
            }
          });

          const segments = Array.from(nurseTimesMap.values()).map(({ staffTag, times }) => {
            const joinedTimes = times.join('، ');
            return staffTag ? `${staffTag} ${joinedTimes}` : joinedTimes;
          });

          return `${names.join('، ')} ${segments.join(' - ')}`;
        };

        const getScheduleSignature = (slots: CompactDoseSlot[]): string =>
          slots.map((s) => `${s.time12h}@@${s.staffTag || ''}`).join('||');

        while (true) {
          const activeQueues = medQueues.filter((q) => q.slots.length > 0);
          if (activeQueues.length === 0) break;

          // Find earliest unconsumed slot across all active medications
          let earliestSlot = activeQueues[0].slots[0];
          for (const q of activeQueues) {
            if (q.slots[0].offsetMins < earliestSlot.offsetMins) {
              earliestSlot = q.slots[0];
            }
          }

          const targetTime = earliestSlot.time12h;
          const targetStaffKey = earliestSlot.staffTag || '';

          // Medications whose earliest unconsumed dose is at this exact (time12h, staffTag)
          const concurrentMeds = activeQueues.filter(
            (q) =>
              q.slots[0].time12h === targetTime &&
              (q.slots[0].staffTag || '') === targetStaffKey
          );

          if (concurrentMeds.length >= 2) {
            // If all concurrent meds share the exact same full remaining schedule, emit & consume all together
            const firstSig = getScheduleSignature(concurrentMeds[0].slots);
            const allIdenticalSchedule = concurrentMeds.every(
              (q) => getScheduleSignature(q.slots) === firstSig
            );

            if (allIdenticalSchedule) {
              const sharedSlots = [...concurrentMeds[0].slots];
              const names = concurrentMeds.map((q) => q.medName);
              concurrentMeds.forEach((q) => {
                q.slots = [];
              });
              lines.push(formatRemainingSlotsForMeds(names, sharedSlots));
            } else {
              // Merge only this concurrent (time, nurse) slot; keep remaining doses intact for later grouping
              const names = concurrentMeds.map((q) => q.medName);
              const singleSlot = { ...concurrentMeds[0].slots[0] };
              concurrentMeds.forEach((q) => {
                q.slots.shift();
              });
              lines.push(formatRemainingSlotsForMeds(names, [singleSlot]));
            }
          } else {
            // Single medication at this slot: consume ALL remaining doses of this medication on one line
            const targetMed = concurrentMeds[0];
            const remaining = [...targetMed.slots];
            targetMed.slots = [];
            lines.push(formatRemainingSlotsForMeds([targetMed.medName], remaining));
          }
        }

        blocks.push(lines.join('\n'));
      } else {
        const lines: string[] = [headerLine];
        group.doses.forEach((entry) => {
          if (entry.staffTag) {
            lines.push(`${entry.medication.name} ${entry.staffTag} ${entry.time12h}`);
          } else {
            lines.push(`${entry.medication.name} ${entry.time12h}`);
          }
        });
        blocks.push(lines.join('\n'));
      }
    });
  }

  if (includeHandoverNotes) {
    const handoverLines: string[] = [];
    const registeredPatients = shift.patients || [];
    registeredPatients.forEach((p) => {
      const note = p.handoverNote?.trim();
      if (note) {
        handoverLines.push(`${normalizePatientNameKey(p.name) || p.name}: ${note}`);
      }
    });
    const generalNote = shift.quickHandoverNote?.trim();
    if (generalNote) {
      handoverLines.push(handoverLines.length > 0 ? `عام: ${generalNote}` : generalNote);
    }

    if (handoverLines.length > 0) {
      blocks.push(['ملخص التسليم والاستلام:', ...handoverLines].join('\n'));
    }
  }

  return blocks.join('\n\n');
}

/**
 * Returns sample standard RCU patients + medications linked by patientId
 */
export function getSampleRCUPatientsAndMedications(
  shiftId: string,
  customPeriods?: PeriodDefinition[]
): { patients: PatientRecord[]; medications: MedicationItem[] } {
  const timestamp = new Date().toISOString();
  const ts = Date.now();

  const patient1: PatientRecord = {
    id: `pat-1-${ts}`,
    shiftId,
    name: 'قاسم',
    age: '5 سنوات',
    weight: '18 كغم',
    bedNumber: 'سرير RCU-1',
    createdAt: timestamp,
  };

  const patient2: PatientRecord = {
    id: `pat-2-${ts}`,
    shiftId,
    name: 'زهراء',
    bedNumber: 'سرير RCU-2',
    createdAt: timestamp,
  };

  const med1Id = `med-nurse-1-${ts}`;
  const med1: MedicationItem = {
    id: med1Id,
    shiftId,
    name: 'سفترياكزون',
    patientId: patient1.id,
    patientName: patient1.name,
    bedNumber: patient1.bedNumber,
    dosage: '750 ملغم',
    route: 'وريدي (IV)',
    category: 'nursing',
    initialTime: '3:00م',
    frequency: 'q12h',
    intervalHours: 12,
    notes: 'يُعطى ببطء مع مراقبة العلامات الحيوية',
    scheduledDoses: calculateMedicationDoses('3:00م', 'q12h', med1Id, customPeriods),
    createdAt: timestamp,
  };

  const med2Id = `med-nurse-2-${ts + 1}`;
  const med2: MedicationItem = {
    id: med2Id,
    shiftId,
    name: 'براسيتامول',
    patientId: patient1.id,
    patientName: patient1.name,
    bedNumber: patient1.bedNumber,
    dosage: '250 ملغم',
    route: 'تسريب وريدي (IV)',
    category: 'nursing',
    initialTime: '4:00م',
    frequency: 'q12h',
    intervalHours: 12,
    notes: 'مسكن وخافض حرارة',
    scheduledDoses: calculateMedicationDoses('4:00م', 'q12h', med2Id, customPeriods),
    createdAt: timestamp,
  };

  const med3Id = `med-nurse-3-${ts + 2}`;
  const med3: MedicationItem = {
    id: med3Id,
    shiftId,
    name: 'فلاجيل',
    patientId: patient2.id,
    patientName: patient2.name,
    bedNumber: patient2.bedNumber,
    dosage: '250 ملغم',
    route: 'وريدي (IV)',
    category: 'nursing',
    initialTime: '3:00م',
    frequency: 'q8h',
    intervalHours: 8,
    notes: 'مضاد حيوي',
    scheduledDoses: calculateMedicationDoses('3:00م', 'q8h', med3Id, customPeriods),
    createdAt: timestamp,
  };

  const med4Id = `med-nurse-4-${ts + 3}`;
  const med4: MedicationItem = {
    id: med4Id,
    shiftId,
    name: 'براسيتامول',
    patientId: patient2.id,
    patientName: patient2.name,
    bedNumber: patient2.bedNumber,
    dosage: '250 ملغم',
    route: 'وريدي (IV)',
    category: 'nursing',
    initialTime: '4:00م',
    frequency: 'q12h',
    intervalHours: 12,
    notes: 'مسكن وخافض حرارة',
    scheduledDoses: calculateMedicationDoses('4:00م', 'q12h', med4Id, customPeriods),
    createdAt: timestamp,
  };

  return {
    patients: [patient1, patient2],
    medications: [med1, med2, med3, med4],
  };
}

export function getSampleRCUMedications(shiftId: string, customPeriods?: PeriodDefinition[]): MedicationItem[] {
  return getSampleRCUPatientsAndMedications(shiftId, customPeriods).medications;
}
