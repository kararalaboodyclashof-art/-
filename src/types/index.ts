export type Role = 'nurse' | 'anesthetist' | 'nursing' | 'anesthesia';

export type QualificationLevel = 'certified' | 'senior' | 'specialist';

export interface StaffPair {
  id: string; // pair ID
  nurseId: string;
  nurseName: string;
  anesthetistId: string;
  anesthetistName: string;
  aliasName?: string; // e.g. "ثنائي علي & سيف"
  createdAt?: string;
  isTemporary?: boolean; // True if formed dynamically to cover for staff on leave
  temporaryReason?: string;
}

export interface StaffMember {
  id: string;
  name: string;
  role: Role;
  qualification: QualificationLevel;
  phone?: string;
  isActive: boolean;
  pairedWithId?: string | null; // ID of the paired colleague (Nurse <-> Anesthetist)
  pairedWithName?: string | null; // Name of the paired colleague
  pairId?: string | null; // ID of the StaffPair
  totalWorkHours: number;
  totalHours?: number; // Alias for total hours matching user code
  totalExtraCoverageHours: number;
  totalCriticalHours: number;
  lateNightPeriodsCount: number;
  shiftsAttendedCount: number;
  handoverOfficerCount: number;
  consecutiveShiftsWithCritical: number;
  notes?: string;
}

export interface PeriodDefinition {
  index: number; // 0 to N-1
  label: string;
  startTime: string; // e.g. "2:00م"
  endTime: string; // e.g. "4:00م"
  displayTime: string; // e.g. "2:00م - 4:00م"
  isLateNight: boolean;
  criticalHours: number; // overlap with 4:00ص - 6:00ص critical window
  totalDurationHours: number; // dynamic duration in hours
}

export interface PeriodAssignment {
  periodIndex: number;
  slot1StaffId?: string | null;
  slot2StaffId?: string | null;
  nurseId: string | null;
  anesthetistId: string | null;
  customNurseName?: string | null;
  customAnesthetistName?: string | null;
  pairId?: string | null;
  pairName?: string | null;
  nurseReason: string;
  anesthetistReason: string;
  isCovered: boolean;
  hasConflict: boolean;
  conflictReason: string | null;
  isManualOverride: boolean;
  isTemporaryPair?: boolean;
  isCriticalPeriodSlot?: boolean;
}

export interface EmergencyExit {
  id: string;
  shiftId: string;
  employeeId: string;
  employeeName: string;
  role: Role;
  exitTime: string; // HH:mm
  returnTime: string; // HH:mm
  durationMinutes: number;
  reason: string;
  substituteId: string;
  substituteName: string;
  criticalMinutesOverlap: number;
  status: 'active' | 'resolved';
  createdAt: string;
  notes?: string;
}

export interface LeaveRecord {
  employeeId: string;
  shiftId: string;
  type: 'sick' | 'annual' | 'emergency' | 'administrative';
  reason: string;
  dateAdded: string;
}

export interface HandoverRecord {
  shiftNumber: number; // 1 to 9
  shiftId: string;
  startDate: string;
  endDate: string;
  // Two handover officers: Nurse and Anesthetist
  nurseOfficerId?: string | null;
  nurseOfficerName?: string;
  anesOfficerId?: string | null;
  anesOfficerName?: string;
  // Legacy / single fields
  officerId?: string | null;
  officerName?: string;
  officerRole?: Role | null;
  handoverTime: string;
  handoverNotes: string;
  followUpIssues: string;
  teamReceiptConfirmation: boolean;
  supervisorSignature: string;
  status: 'pending' | 'signed' | 'approved';
  approvedAt: string | null;
}

export type MedicationCategory = 'nursing' | 'anesthesia';
export type MedicationFrequency = 'once' | 'q12h' | 'q8h' | 'q6h';

export interface ScheduledDose {
  id: string;
  medicationId: string;
  doseTime: string; // e.g. "2:00م", "10:00م", "6:00ص"
  dayOffset: number; // 0 for shift day (2:00م - 11:59م), 1 for next morning (12:00ص - 8:00ص)
  periodIndex: number; // 0 to N-1 corresponding to active shift periods
  status: 'pending' | 'given' | 'missed';
  givenAt?: string | null;
  givenByStaffId?: string | null;
  givenByStaffName?: string | null;
  notes?: string;
}

export interface PatientRecord {
  id: string;
  shiftId: string;
  name: string;
  age?: string; // العمر (اختياري)
  weight?: string; // الوزن (اختياري)
  bedNumber?: string; // رقم السرير (اختياري)
  handoverNote?: string; // ملاحظة التسليم والاستلام السريعة المرتبطة بالمريض (اختياري)
  createdAt: string;
}

export interface MedicationItem {
  id: string;
  shiftId: string;
  name: string; // اسم العلاج
  patientId?: string; // معرف المريض المسجل في الخفارة
  patientName?: string; // اسم المريض
  bedNumber?: string; // رقم السرير
  dosage?: string; // الجرعة
  route?: string; // طريقة الإعطاء (وريدي IV، عضلي IM، فموي، استنشاق)
  category: MedicationCategory; // تمريض أو تخدير
  initialTime: string; // وقت الجرعة الأولى
  frequency: MedicationFrequency; // مرتين (كل 12س)، 3 مرات (كل 8س)، 4 مرات (كل 6س)
  intervalHours: number; // 12, 8, 6
  notes?: string;
  scheduledDoses: ScheduledDose[];
  createdAt: string;
}

export type ShiftScheduleMode = 'regular_18h' | 'friday_6h' | 'custom_emergency';

export interface Shift {
  id: string;
  number: number; // 1 to 9+
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  startTime: string; // "2:00م"
  endTime: string; // "8:00ص"
  scheduleMode?: ShiftScheduleMode;
  status: 'draft' | 'approved' | 'active' | 'completed';
  customPeriods?: PeriodDefinition[];
  leaves: LeaveRecord[];
  emergencyExits: EmergencyExit[];
  assignments: PeriodAssignment[];
  handover: HandoverRecord;
  quickHandoverNote?: string; // ملخص سريع عام للتسليم والاستلام (اختياري)
  patients?: PatientRecord[];
  medications?: MedicationItem[];
  isCoverageComplete: boolean;
  warningMessages: string[];
  supervisorApproval: {
    isApproved: boolean;
    approvedBy: string;
    approvedAt: string | null;
    notes: string;
  };
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  author: string;
  reason: string;
  changesSummary: string;
}

export interface AppSettings {
  hospitalName: string;
  departmentName: string;
  shiftDurationHours: number;
  shiftStartTime: string;
  shiftEndTime: string;
  restDaysAfterShift: number;
  periodsCount: number;
  periodDurationHours: number;
  criticalPeriodStart: string;
  criticalPeriodEnd: string;
  supervisorPin: string;
}

export interface SupportTeam {
  id: string | number;
  names: string;
  member1?: string;
  member2?: string;
  extraWorkCount: number; // عدد مرات الاستعانة بهم (لأجل العدالة والتقارير)
  notes?: string;
  usedInShifts?: string[]; // IDs of shifts where this team was called
  createdAt?: string;
}

export interface AppDatabase {
  version: number;
  lastUpdated: string;
  staff: StaffMember[];
  shifts: Shift[];
  auditLog: AuditLogEntry[];
  settings: AppSettings;
  supportTeams?: SupportTeam[];
  staffPairs?: StaffPair[];
}

export interface ScenarioTestResult {
  id: number;
  name: string;
  description: string;
  status: 'passed' | 'warning' | 'failed';
  details: string[];
  metrics: Record<string, any>;
}
