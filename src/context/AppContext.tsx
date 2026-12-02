import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import {
  StaffMember,
  Shift,
  AppDatabase,
  AppSettings,
  AuditLogEntry,
  PeriodAssignment,
  EmergencyExit,
  LeaveRecord,
  Role,
  MedicationItem,
  PatientRecord,
  ScheduledDose,
  SupportTeam,
  StaffPair,
  PeriodDefinition,
  ShiftScheduleMode,
} from '../types';
import {
  generateSmartSchedule,
  recalculateAllStaffMetrics,
  generateMonthlyShiftsStructure,
  selectFairHandoverOfficer,
  selectFairHandoverOfficers,
  findBestSubstituteForEmergencyExit,
  calculateCriticalMinutesOverlap,
  PERIOD_DEFINITIONS,
  getShiftPeriods,
  buildPeriodDefinition,
  createShiftModePeriods,
  rebasePeriodsStartTime,
  getPeriodSlotIds,
  getPeriodStaffMembers,
  isNursingRole,
  isAnesRole,
} from '../utils/fairnessEngine';
import {
  calculateMedicationDoses,
  getSampleRCUPatientsAndMedications,
  normalizePatientNameKey,
  remapMedicationsToPeriods,
  formatPatientGroupedMedicationsText,
  WhatsAppMedicationsExportOptions,
} from '../utils/medicationScheduler';
import { formatTime12h, parseTimeComponents } from '../utils/timeUtils';
import { createStandardTestSquad } from '../utils/testScenarios';

interface AppContextType {
  database: AppDatabase;
  isLoading: boolean;
  isSaving: boolean;
  serverConnected: boolean;
  activeView: string;
  setActiveView: (view: string) => void;
  isSupervisorMode: boolean;
  setIsSupervisorMode: (val: boolean) => void;
  selectedShiftId: string;
  setSelectedShiftId: (id: string) => void;
  currentShift: Shift | null;

  // Actions
  addStaffMember: (member: Omit<StaffMember, 'id' | 'totalWorkHours' | 'totalExtraCoverageHours' | 'totalCriticalHours' | 'lateNightPeriodsCount' | 'shiftsAttendedCount' | 'handoverOfficerCount' | 'consecutiveShiftsWithCritical'>) => Promise<StaffMember>;
  updateStaffMember: (id: string, updates: Partial<StaffMember>, reason?: string) => Promise<void>;
  deleteStaffMember: (id: string, reason?: string) => Promise<void>;
  loadPresetStaffSquad: () => Promise<void>;
  initializeMonthlyShifts: (startDate?: string) => Promise<void>;

  runSmartSchedulerForShift: (
    shiftId: string,
    supervisorReason?: string,
    options?: { overwriteManual?: boolean }
  ) => Promise<void>;
  recordLeave: (shiftId: string, employeeId: string, type: LeaveRecord['type'], reason: string) => Promise<void>;
  cancelLeave: (shiftId: string, employeeId: string) => Promise<void>;
  recordEmergencyExit: (exitData: {
    shiftId: string;
    employeeId: string;
    role: Role;
    exitTime: string;
    returnTime: string;
    reason: string;
    substituteId: string;
    notes?: string;
  }) => Promise<void>;
  resolveEmergencyExit: (shiftId: string, exitId: string) => Promise<void>;

  updatePeriodAssignment: (
    shiftId: string,
    periodIndex: number,
    slot1StaffId: string | null,
    slot2StaffId: string | null,
    reason: string
  ) => Promise<void>;
  quickUpdatePeriodAssignment: (
    shiftId: string,
    periodIndex: number,
    updates: {
      slot1StaffId?: string | null;
      slot2StaffId?: string | null;
      nurseId?: string | null;
      anesthetistId?: string | null;
      reason?: string;
    }
  ) => Promise<void>;
  addAndAssignStaffMember: (
    shiftId: string,
    periodIndex: number,
    slot: 1 | 2,
    name: string,
    role: Role
  ) => Promise<StaffMember | null>;
  updateShiftCustomPeriods: (shiftId: string, periods: PeriodDefinition[]) => Promise<void>;
  updateShiftStartTime: (shiftId: string, newStartTime: string) => Promise<void>;
  applyShiftScheduleMode: (
    shiftId: string,
    mode: ShiftScheduleMode,
    customStartTime?: string,
    customEndTime?: string,
    periodCount?: number
  ) => Promise<void>;
  updateHandover: (shiftId: string, updates: Partial<Shift['handover']> & { autoAddStaff?: boolean }) => Promise<void>;
  addSingleShift: (shiftData: {
    startDate: string;
    endDate?: string;
    nurseOfficerId?: string | null;
    nurseOfficerName?: string;
    anesOfficerId?: string | null;
    anesOfficerName?: string;
    handoverNotes?: string;
    autoAddStaff?: boolean;
  }) => Promise<void>;
  deleteShift: (shiftId: string) => Promise<void>;
  approveShiftSchedule: (shiftId: string, approvedBy: string, notes: string) => Promise<void>;

  // Patients & Medications management
  addShiftPatient: (
    shiftId: string,
    patientData: { name: string; age?: string; weight?: string; bedNumber?: string; handoverNote?: string }
  ) => Promise<PatientRecord | null>;
  updateShiftPatient: (
    shiftId: string,
    patientId: string,
    updates: Partial<Pick<PatientRecord, 'name' | 'age' | 'weight' | 'bedNumber' | 'handoverNote'>>
  ) => Promise<void>;
  updatePatientHandoverNote: (shiftId: string, patientId: string, handoverNote: string) => Promise<void>;
  updateShiftQuickHandoverNote: (shiftId: string, note: string) => Promise<void>;
  deleteShiftPatient: (shiftId: string, patientId: string) => Promise<void>;
  addMedication: (shiftId: string, medicationData: Omit<MedicationItem, 'id' | 'shiftId' | 'scheduledDoses' | 'createdAt'>) => Promise<void>;
  updateMedication: (shiftId: string, medicationId: string, updates: Partial<MedicationItem>) => Promise<void>;
  deleteMedication: (shiftId: string, medicationId: string) => Promise<void>;
  toggleDoseStatus: (shiftId: string, medicationId: string, doseId: string, status: 'pending' | 'given' | 'missed', staffId?: string, staffName?: string, notes?: string) => Promise<void>;
  loadSampleMedications: (shiftId: string) => Promise<void>;

  // Support Staff (كادر الإسناد للطوارئ)
  supportTeams: SupportTeam[];
  addSupportTeam: (member1: string, member2: string, notes?: string) => Promise<void>;
  toggleSupportUsage: (teamId: string | number, shiftId?: string) => Promise<void>;
  deleteSupportTeam: (teamId: string | number) => Promise<void>;

  // Staff Pairs (الثنائيات الثابتة: ممرض + تخدير)
  staffPairs: StaffPair[];
  linkStaffPair: (nurseId: string, anesthetistId: string, aliasName?: string) => Promise<void>;
  unlinkStaffPair: (pairId: string) => Promise<void>;
  syncSupportTeamsFromPairs: () => Promise<void>;

  isReadOnlyMode: boolean;
  setIsReadOnlyMode: (val: boolean) => void;
  hasNewChangesSinceBackup: boolean;
  dismissBackupReminder: () => void;
  formatShiftWhatsAppText: (shiftId?: string, medOptions?: WhatsAppMedicationsExportOptions) => string;
  shareShiftSummaryToWhatsApp: (shiftId?: string) => Promise<{ success: boolean; text: string }>;

  resetDatabaseToEmpty: (reason?: string) => Promise<void>;
  updateSettings: (newSettings: Partial<AppSettings>) => Promise<void>;
  exportBackupJson: () => void;
  exportDatabaseJson: () => void;
  shareToWhatsApp: () => Promise<{ success: boolean; method: string }>;
  importDatabaseJson: (content: string | object) => Promise<{ success: boolean; staffCount: number; shiftsCount: number; message: string }>;
  pushToCloudRoom: (roomCode: string) => Promise<{ success: boolean; message: string }>;
  pullFromCloudRoom: (roomCode: string) => Promise<{ success: boolean; staffCount: number; shiftsCount: number; message: string }>;
  restoreFromBackupJson: (backupData: AppDatabase) => Promise<void>;
  refreshDatabase: () => Promise<void>;
  lastLocalSaveTime: string | null;
}

const DEFAULT_SETTINGS: AppSettings = {
  hospitalName: 'مستشفى الحسين التخصصي للاطفال',
  departmentName: 'Rcu العناية المركزة',
  shiftDurationHours: 18,
  shiftStartTime: '2:00م',
  shiftEndTime: '8:00ص',
  restDaysAfterShift: 3,
  periodsCount: 9,
  periodDurationHours: 2,
  criticalPeriodStart: '4:00ص',
  criticalPeriodEnd: '6:00ص',
  supervisorPin: '1234',
};

const DEFAULT_EMPTY_DB: AppDatabase = {
  version: 1,
  lastUpdated: new Date().toISOString(),
  staff: [], // Empty initially per prompt requirements
  shifts: [], // Empty initially
  auditLog: [],
  settings: DEFAULT_SETTINGS,
};

const LOCAL_STORAGE_KEY = 'nurseshift_local_db';

const AppContext = createContext<AppContextType | undefined>(undefined);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Initialize state synchronously from localStorage cache for instant zero-latency loading
  const [database, setDatabase] = useState<AppDatabase>(() => {
    if (typeof window !== 'undefined') {
      try {
        const cached = localStorage.getItem(LOCAL_STORAGE_KEY);
        let parsed = cached ? JSON.parse(cached) : null;
        const hospitalStaffRaw = localStorage.getItem('hospital_staff');
        const hospitalStaff = hospitalStaffRaw ? JSON.parse(hospitalStaffRaw) : null;

        if (parsed && Array.isArray(parsed.staff) && Array.isArray(parsed.shifts)) {
          // Normalize legacy 24h settings to strict 12h (ص/م)
          if (parsed.settings) {
            parsed.settings = {
              ...DEFAULT_SETTINGS,
              ...parsed.settings,
              shiftStartTime: formatTime12h(parsed.settings.shiftStartTime || '2:00م'),
              shiftEndTime: formatTime12h(parsed.settings.shiftEndTime || '8:00ص'),
              criticalPeriodStart: formatTime12h(
                parsed.settings.criticalPeriodStart === '02:00' ? '4:00ص' : (parsed.settings.criticalPeriodStart || '4:00ص')
              ),
              criticalPeriodEnd: formatTime12h(
                parsed.settings.criticalPeriodEnd === '07:00' ? '6:00ص' : (parsed.settings.criticalPeriodEnd || '6:00ص')
              ),
            };
          }
          // If parsed staff is empty but hospital_staff has entries, load them in
          if (parsed.staff.length === 0 && Array.isArray(hospitalStaff) && hospitalStaff.length > 0) {
            parsed.staff = hospitalStaff.map((s: any) => ({
              id: String(s.id),
              name: s.name,
              role: s.role === 'nursing' ? 'nurse' : s.role === 'anesthesia' ? 'anesthetist' : s.role,
              qualification: s.qualification || 'senior',
              phone: s.phone || '',
              isActive: true,
              totalWorkHours: s.totalHours ?? s.totalWorkHours ?? 0,
              totalHours: s.totalHours ?? s.totalWorkHours ?? 0,
              totalExtraCoverageHours: 0,
              totalCriticalHours: 0,
              lateNightPeriodsCount: 0,
              shiftsAttendedCount: 0,
              handoverOfficerCount: 0,
              consecutiveShiftsWithCritical: 0,
              notes: s.notes || '',
            }));
          }
          return parsed;
        }

        if (Array.isArray(hospitalStaff) && hospitalStaff.length > 0) {
          return {
            ...DEFAULT_EMPTY_DB,
            staff: hospitalStaff.map((s: any) => ({
              id: String(s.id),
              name: s.name,
              role: s.role === 'nursing' ? 'nurse' : s.role === 'anesthesia' ? 'anesthetist' : s.role,
              qualification: s.qualification || 'senior',
              phone: s.phone || '',
              isActive: true,
              totalWorkHours: s.totalHours ?? s.totalWorkHours ?? 0,
              totalHours: s.totalHours ?? s.totalWorkHours ?? 0,
              totalExtraCoverageHours: 0,
              totalCriticalHours: 0,
              lateNightPeriodsCount: 0,
              shiftsAttendedCount: 0,
              handoverOfficerCount: 0,
              consecutiveShiftsWithCritical: 0,
              notes: s.notes || '',
            })),
          };
        }
      } catch (err) {
        console.warn('Could not read cached database from localStorage:', err);
      }
    }
    return DEFAULT_EMPTY_DB;
  });

  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [serverConnected, setServerConnected] = useState(false);
  const [lastLocalSaveTime, setLastLocalSaveTime] = useState<string | null>(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('nurseshift_last_save_time') || null;
    }
    return null;
  });
  const [activeView, setActiveView] = useState('dashboard');
  const [isSupervisorMode, setIsSupervisorMode] = useState(true); // Supervisor mode enabled for administrative access

  // Support Teams (كادر الإسناد للطوارئ)
  const [supportTeams, setSupportTeams] = useState<SupportTeam[]>(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem('support_teams');
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed)) return parsed;
        }
      } catch (err) {
        console.warn('Could not read support_teams from localStorage:', err);
      }
    }
    return database.supportTeams || [];
  });

  useEffect(() => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('support_teams', JSON.stringify(supportTeams));
    }
  }, [supportTeams]);

  // Staff Pairs (الثنائيات الثابتة: ممرض + تخدير)
  const [staffPairs, setStaffPairs] = useState<StaffPair[]>(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem('hospital_staff_pairs');
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed)) return parsed;
        }
      } catch (err) {
        console.warn('Could not read hospital_staff_pairs from localStorage:', err);
      }
    }
    return database.staffPairs || [];
  });

  useEffect(() => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('hospital_staff_pairs', JSON.stringify(staffPairs));
    }
  }, [staffPairs]);

  // Read-only mode toggle to protect mobile viewing against accidental screen touches
  const [isReadOnlyMode, setIsReadOnlyModeState] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('nurseshift_readonly_mode') === 'true';
    }
    return false;
  });

  const setIsReadOnlyMode = (val: boolean) => {
    setIsReadOnlyModeState(val);
    if (typeof window !== 'undefined') {
      localStorage.setItem('nurseshift_readonly_mode', String(val));
    }
  };

  // Smart backup reminder tracking (shows reminder to export JSON for the backup colleague after changes)
  const [hasNewChangesSinceBackup, setHasNewChangesSinceBackup] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('nurseshift_backup_pending') === 'true';
    }
    return false;
  });

  const dismissBackupReminder = () => {
    setHasNewChangesSinceBackup(false);
    if (typeof window !== 'undefined') {
      localStorage.setItem('nurseshift_backup_pending', 'false');
    }
  };

  const [selectedShiftId, setSelectedShiftId] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      try {
        const cached = localStorage.getItem(LOCAL_STORAGE_KEY);
        if (cached) {
          const parsed = JSON.parse(cached);
          if (parsed.shifts && parsed.shifts.length > 0) {
            return parsed.shifts[0].id;
          }
        }
      } catch {
        // fallback
      }
    }
    return '';
  });

  // Fetch from server DB or fallback to localStorage without clobbering newer local manual edits
  const refreshDatabase = useCallback(async () => {
    setIsLoading(true);
    let localParsed: AppDatabase | null = null;
    try {
      const cached = localStorage.getItem(LOCAL_STORAGE_KEY);
      if (cached) {
        const p = JSON.parse(cached);
        if (p && Array.isArray(p.staff) && Array.isArray(p.shifts)) {
          localParsed = p;
        }
      }
    } catch {
      // ignore local parse failure
    }

    try {
      const res = await fetch('/api/database');
      if (res.ok) {
        const serverData = await res.json();
        if (serverData?.settings) {
          serverData.settings = {
            ...DEFAULT_SETTINGS,
            ...serverData.settings,
            shiftStartTime: formatTime12h(serverData.settings.shiftStartTime || '2:00م'),
            shiftEndTime: formatTime12h(serverData.settings.shiftEndTime || '8:00ص'),
            criticalPeriodStart: formatTime12h(
              serverData.settings.criticalPeriodStart === '02:00' ? '4:00ص' : (serverData.settings.criticalPeriodStart || '4:00ص')
            ),
            criticalPeriodEnd: formatTime12h(
              serverData.settings.criticalPeriodEnd === '07:00' ? '6:00ص' : (serverData.settings.criticalPeriodEnd || '6:00ص')
            ),
          };
        }

        const localTime = localParsed?.lastUpdated ? Date.parse(localParsed.lastUpdated) : 0;
        const serverTime = serverData?.lastUpdated ? Date.parse(serverData.lastUpdated) : 0;
        const serverIsEmptyButLocalHasData =
          (serverData?.shifts?.length || 0) === 0 &&
          (serverData?.staff?.length || 0) === 0 &&
          ((localParsed?.shifts?.length || 0) > 0 || (localParsed?.staff?.length || 0) > 0);
        const localIsStrictlyNewer = Boolean(
          localParsed && (serverIsEmptyButLocalHasData || (localTime > 0 && localTime > serverTime))
        );

        const activeDb: AppDatabase = localIsStrictlyNewer && localParsed ? localParsed : serverData;
        setDatabase(activeDb);
        setServerConnected(true);
        if (Array.isArray(activeDb.supportTeams)) {
          setSupportTeams(activeDb.supportTeams);
          localStorage.setItem('support_teams', JSON.stringify(activeDb.supportTeams));
        }
        if (Array.isArray(activeDb.staffPairs)) {
          setStaffPairs(activeDb.staffPairs);
          localStorage.setItem('hospital_staff_pairs', JSON.stringify(activeDb.staffPairs));
        }
        if (activeDb.shifts && activeDb.shifts.length > 0 && !selectedShiftId) {
          setSelectedShiftId(activeDb.shifts[0].id);
        }
        localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(activeDb));
        const nowIso = activeDb.lastUpdated || new Date().toISOString();
        localStorage.setItem('nurseshift_last_save_time', nowIso);
        setLastLocalSaveTime(nowIso);

        // If local was strictly newer (e.g. saved during offline/reload), sync it back to server silently
        if (localIsStrictlyNewer && localParsed) {
          fetch('/api/database', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              data: localParsed,
              author: 'مزامنة تلقائية',
              reason: 'مزامنة التعديلات المحلية الأحدث بعد إعادة التحميل',
            }),
          }).catch(() => {});
        }
      } else {
        throw new Error('Server returned non-200');
      }
    } catch (err) {
      console.warn('Could not connect to Express server, falling back to local storage cache:', err);
      setServerConnected(false);
      if (localParsed) {
        setDatabase(localParsed);
        if (localParsed.shifts && localParsed.shifts.length > 0 && !selectedShiftId) {
          setSelectedShiftId(localParsed.shifts[0].id);
        }
      }
    } finally {
      setIsLoading(false);
    }
  }, [selectedShiftId]);

  useEffect(() => {
    refreshDatabase();
  }, []);

  // Save changes to localStorage immediately AND sync with server
  const persistDatabase = async (newDb: AppDatabase, author: string, reason: string): Promise<boolean> => {
    setIsSaving(true);
    const saveTimestamp = new Date().toISOString();
    newDb.lastUpdated = saveTimestamp;
    if (!newDb.supportTeams) newDb.supportTeams = supportTeams;
    if (!newDb.staffPairs) newDb.staffPairs = staffPairs;

    // Set backup pending reminder flag
    setHasNewChangesSinceBackup(true);
    try {
      localStorage.setItem('nurseshift_backup_pending', 'true');
    } catch {
      // ignore
    }

    // 1. ALWAYS store locally first for guaranteed zero data loss on phone restart or page exit
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(newDb));
      localStorage.setItem('hospital_staff', JSON.stringify(newDb.staff));
      localStorage.setItem('nurseshift_last_save_time', saveTimestamp);
      setLastLocalSaveTime(saveTimestamp);
    } catch (localErr) {
      console.error('LocalStorage write failed:', localErr);
    }

    try {
      // 2. Attempt to save to server
      const res = await fetch('/api/database', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: newDb, author, reason }),
      });

      if (res.ok) {
        const result = await res.json();
        setServerConnected(true);
        if (result.lastUpdated) {
          newDb.lastUpdated = result.lastUpdated;
        }
        if (result.auditEntry) {
          newDb.auditLog = [result.auditEntry, ...newDb.auditLog.filter((a) => a.id !== result.auditEntry.id)];
        }
        setDatabase(newDb);
        // Refresh local cache with server audit entry & timestamp
        localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(newDb));
        localStorage.setItem('hospital_staff', JSON.stringify(newDb.staff));
        localStorage.setItem('nurseshift_last_save_time', newDb.lastUpdated);
        return true;
      } else {
        throw new Error('Save to server failed');
      }
    } catch (err) {
      console.warn('Failed saving to server, saved locally in phone memory (localStorage):', err);
      setServerConnected(false);
      setDatabase(newDb);
      return false;
    } finally {
      setIsSaving(false);
    }
  };

  // Staff additions
  const addStaffMember = async (
    memberData: Omit<StaffMember, 'id' | 'totalWorkHours' | 'totalExtraCoverageHours' | 'totalCriticalHours' | 'lateNightPeriodsCount' | 'shiftsAttendedCount' | 'handoverOfficerCount' | 'consecutiveShiftsWithCritical'> & { id?: string | number; totalHours?: number }
  ): Promise<StaffMember> => {
    const rawRole = (memberData.role as string) || 'nursing';
    const normalizedRole: Role = rawRole === 'nursing' ? 'nurse' : rawRole === 'anesthesia' ? 'anesthetist' : (memberData.role as Role);
    const initialHours = memberData.totalHours ?? (memberData as any).totalWorkHours ?? 0;

    const newMember: StaffMember = {
      ...memberData,
      role: normalizedRole,
      qualification: memberData.qualification || 'senior',
      id: memberData.id ? String(memberData.id) : `staff-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      totalWorkHours: initialHours,
      totalHours: initialHours,
      totalExtraCoverageHours: 0,
      totalCriticalHours: 0,
      lateNightPeriodsCount: 0,
      shiftsAttendedCount: 0,
      handoverOfficerCount: 0,
      consecutiveShiftsWithCritical: 0,
    };

    const updatedStaff = [...database.staff, newMember];
    const newDb: AppDatabase = {
      ...database,
      staff: updatedStaff,
    };

    await persistDatabase(
      newDb,
      isSupervisorMode ? 'المشرف' : 'المستخدم',
      `إضافة موظف جديد: ${newMember.name} (${normalizedRole === 'nurse' ? 'تمريض' : 'تخدير'})`
    );

    return newMember;
  };

  const updateStaffMember = async (id: string | number, updates: Partial<StaffMember>, reason?: string) => {
    const idStr = String(id);
    const updatedStaff = database.staff.map((s) => (String(s.id) === idStr ? { ...s, ...updates } : s));
    const target = database.staff.find((s) => String(s.id) === idStr);
    const newDb: AppDatabase = {
      ...database,
      staff: updatedStaff,
    };

    await persistDatabase(
      newDb,
      'المشرف',
      reason || `تعديل بيانات الموظف: ${target?.name || idStr}`
    );
  };

  const deleteStaffMember = async (id: string | number, reason?: string) => {
    const idStr = String(id);
    const target = database.staff.find((s) => String(s.id) === idStr);
    const updatedStaff = database.staff.filter((s) => String(s.id) !== idStr);
    const newDb: AppDatabase = {
      ...database,
      staff: updatedStaff,
    };

    await persistDatabase(
      newDb,
      'المشرف',
      reason || `حذف الموظف: ${target?.name || idStr}`
    );
  };

  // Support Teams (كادر الإسناد للطوارئ)
  const addSupportTeam = async (member1: string, member2: string, notes?: string) => {
    if (!member1.trim() || !member2.trim()) return;

    const newTeam: SupportTeam = {
      id: Date.now(),
      names: `${member1.trim()} & ${member2.trim()}`,
      member1: member1.trim(),
      member2: member2.trim(),
      extraWorkCount: 0, // عدد مرات الاستعانة بهم (لأجل العدالة والتقارير)
      notes: notes || '',
      usedInShifts: [],
      createdAt: new Date().toISOString(),
    };

    const updated = [...supportTeams, newTeam];
    setSupportTeams(updated);
    if (typeof window !== 'undefined') {
      localStorage.setItem('support_teams', JSON.stringify(updated));
    }

    const newDb: AppDatabase = {
      ...database,
      supportTeams: updated,
    };

    await persistDatabase(
      newDb,
      isSupervisorMode ? 'المشرف' : 'المستخدم',
      `إضافة تيم إسناد جديد: ${newTeam.names}`
    );
  };

  const toggleSupportUsage = async (teamId: string | number, shiftId?: string) => {
    const targetShiftId = shiftId || currentShift?.id;
    const teamIdStr = String(teamId);

    const updated = supportTeams.map((team) => {
      if (String(team.id) === teamIdStr) {
        const isUsedInThisShift = targetShiftId && team.usedInShifts?.includes(targetShiftId);
        let newUsedShifts = team.usedInShifts || [];
        let newCount = team.extraWorkCount;

        if (isUsedInThisShift && targetShiftId) {
          // If already checked in this shift, uncheck and decrease
          newUsedShifts = newUsedShifts.filter((s) => s !== targetShiftId);
          newCount = Math.max(0, newCount - 1);
        } else {
          // Check and increment
          if (targetShiftId) newUsedShifts = [...newUsedShifts, targetShiftId];
          newCount = newCount + 1;
        }

        return {
          ...team,
          extraWorkCount: newCount,
          usedInShifts: newUsedShifts,
        };
      }
      return team;
    });

    setSupportTeams(updated);
    if (typeof window !== 'undefined') {
      localStorage.setItem('support_teams', JSON.stringify(updated));
    }

    const newDb: AppDatabase = {
      ...database,
      supportTeams: updated,
    };

    const targetTeam = supportTeams.find((t) => String(t.id) === teamIdStr);
    await persistDatabase(
      newDb,
      isSupervisorMode ? 'المشرف' : 'المستخدم',
      `تحديث الاستعانة بكادر الإسناد: ${targetTeam?.names || teamIdStr}`
    );
  };

  const deleteSupportTeam = async (teamId: string | number) => {
    const teamIdStr = String(teamId);
    const targetTeam = supportTeams.find((t) => String(t.id) === teamIdStr);
    const updated = supportTeams.filter((t) => String(t.id) !== teamIdStr);

    setSupportTeams(updated);
    if (typeof window !== 'undefined') {
      localStorage.setItem('support_teams', JSON.stringify(updated));
    }

    const newDb: AppDatabase = {
      ...database,
      supportTeams: updated,
    };

    await persistDatabase(
      newDb,
      'المشرف',
      `حذف تيم إسناد: ${targetTeam?.names || teamIdStr}`
    );
  };

  // ==========================================
  // Staff Pairs Management (ربط الكادر ثنائيات ثابتة: ممرض + تخدير)
  // ==========================================
  const linkStaffPair = async (nurseId: string, anesthetistId: string, customAlias?: string) => {
    const nurse = database.staff.find((s) => s.id === nurseId);
    const anesthetist = database.staff.find((s) => s.id === anesthetistId);
    if (!nurse || !anesthetist) return;

    const pairId = `pair-${Date.now()}`;
    const alias = customAlias?.trim() || `ثنائي ${nurse.name} & ${anesthetist.name}`;

    const newPair: StaffPair = {
      id: pairId,
      nurseId: nurse.id,
      nurseName: nurse.name,
      anesthetistId: anesthetist.id,
      anesthetistName: anesthetist.name,
      aliasName: alias,
      createdAt: new Date().toISOString(),
    };

    // Remove any previous pairings for these two employees
    const filteredExistingPairs = staffPairs.filter(
      (p) => p.nurseId !== nurseId && p.anesthetistId !== anesthetistId && p.nurseId !== anesthetistId && p.anesthetistId !== nurseId
    );
    const updatedPairs = [...filteredExistingPairs, newPair];

    // Update staff members with pair metadata
    const updatedStaff = database.staff.map((s) => {
      if (s.id === nurseId) {
        return {
          ...s,
          pairedWithId: anesthetistId,
          pairedWithName: anesthetist.name,
          pairId,
        };
      }
      if (s.id === anesthetistId) {
        return {
          ...s,
          pairedWithId: nurseId,
          pairedWithName: nurse.name,
          pairId,
        };
      }
      // If either previously paired with someone else, unpair the other
      if (s.pairedWithId === nurseId || s.pairedWithId === anesthetistId) {
        return {
          ...s,
          pairedWithId: null,
          pairedWithName: null,
          pairId: null,
        };
      }
      return s;
    });

    // Also automatically register or update as an approved Support Team (تيم إسناد طوارئ معتمد)
    const existingSupportTeamIndex = supportTeams.findIndex(
      (t) => (t.member1 === nurse.name && t.member2 === anesthetist.name) ||
             (t.member1 === anesthetist.name && t.member2 === nurse.name) ||
             t.names.includes(nurse.name) && t.names.includes(anesthetist.name)
    );

    let updatedSupport = [...supportTeams];
    if (existingSupportTeamIndex === -1) {
      updatedSupport.push({
        id: Date.now(),
        names: `${nurse.name} & ${anesthetist.name}`,
        member1: nurse.name,
        member2: anesthetist.name,
        extraWorkCount: 0,
        notes: 'تيم إسناد معتمد من الثنائيات الثابتة للقسم',
        usedInShifts: [],
        createdAt: new Date().toISOString(),
      });
    }

    setStaffPairs(updatedPairs);
    setSupportTeams(updatedSupport);

    if (typeof window !== 'undefined') {
      localStorage.setItem('hospital_staff_pairs', JSON.stringify(updatedPairs));
      localStorage.setItem('support_teams', JSON.stringify(updatedSupport));
    }

    const newDb: AppDatabase = {
      ...database,
      staff: updatedStaff,
      staffPairs: updatedPairs,
      supportTeams: updatedSupport,
    };

    await persistDatabase(
      newDb,
      isSupervisorMode ? 'المشرف' : 'المستخدم',
      `دمج ثنائي ثابت: ${nurse.name} (تمريض) مع ${anesthetist.name} (تخدير)`
    );
  };

  const unlinkStaffPair = async (pairId: string) => {
    const pair = staffPairs.find((p) => p.id === pairId);
    if (!pair) return;

    const updatedPairs = staffPairs.filter((p) => p.id !== pairId);

    const updatedStaff = database.staff.map((s) => {
      if (s.pairId === pairId || s.id === pair.nurseId || s.id === pair.anesthetistId) {
        return {
          ...s,
          pairedWithId: null,
          pairedWithName: null,
          pairId: null,
        };
      }
      return s;
    });

    setStaffPairs(updatedPairs);
    if (typeof window !== 'undefined') {
      localStorage.setItem('hospital_staff_pairs', JSON.stringify(updatedPairs));
    }

    const newDb: AppDatabase = {
      ...database,
      staff: updatedStaff,
      staffPairs: updatedPairs,
    };

    await persistDatabase(
      newDb,
      isSupervisorMode ? 'المشرف' : 'المستخدم',
      `فك ارتباط الثنائي: ${pair.nurseName} & ${pair.anesthetistName}`
    );
  };

  const syncSupportTeamsFromPairs = async () => {
    if (staffPairs.length === 0) return;

    const newSupportTeams: SupportTeam[] = staffPairs.map((p, idx) => {
      const existing = supportTeams.find(
        (t) => (t.member1 === p.nurseName && t.member2 === p.anesthetistName) ||
               (t.names.includes(p.nurseName) && t.names.includes(p.anesthetistName))
      );
      return {
        id: existing?.id || (Date.now() + idx),
        names: `${p.nurseName} & ${p.anesthetistName}`,
        member1: p.nurseName,
        member2: p.anesthetistName,
        extraWorkCount: existing?.extraWorkCount || 0,
        usedInShifts: existing?.usedInShifts || [],
        notes: 'ثنائي ثابت معتمد كفريق إسناد طوارئ',
        createdAt: existing?.createdAt || new Date().toISOString(),
      };
    });

    setSupportTeams(newSupportTeams);
    if (typeof window !== 'undefined') {
      localStorage.setItem('support_teams', JSON.stringify(newSupportTeams));
    }

    const newDb: AppDatabase = {
      ...database,
      supportTeams: newSupportTeams,
    };

    await persistDatabase(
      newDb,
      'المشرف',
      'مزامنة كادر الإسناد للطوارئ استناداً للثنائيات الثابتة'
    );
  };

  // Helper to load standard 6 Nurses & 5 Anesthesia Assistants squad
  const loadPresetStaffSquad = async () => {
    const preset = createStandardTestSquad();
    const newDb: AppDatabase = {
      ...database,
      staff: preset,
    };
    await persistDatabase(
      newDb,
      'المشرف',
      'تحميل كادر الخفارة المعتمد (6 ممرضين و5 مساعدي تخدير)'
    );
  };

  // Initialize monthly 9 shifts structure
  const initializeMonthlyShifts = async (startDateStr: string = '2026-11-01') => {
    const shifts = generateMonthlyShiftsStructure(startDateStr);
    const newDb: AppDatabase = {
      ...database,
      shifts,
    };
    if (shifts.length > 0) {
      setSelectedShiftId(shifts[0].id);
    }
    await persistDatabase(
      newDb,
      'المشرف',
      `إنشاء جدول الخفارات التسع للشهر بدءاً من تاريخ ${startDateStr}`
    );
  };

  // Helper to merge generated assignments with preserved manual overrides (absolute priority for manual edits)
  const mergeSchedulePreservingManualOverrides = (
    shift: Shift,
    generatedAssignments: PeriodAssignment[],
    overwriteManual: boolean = false
  ): PeriodAssignment[] => {
    if (overwriteManual) return generatedAssignments;
    const leaveSet = new Set((shift.leaves || []).map((l) => l.employeeId));
    const existingMap = new Map((shift.assignments || []).map((a) => [a.periodIndex, a]));

    return generatedAssignments.map((gen) => {
      const prev = existingMap.get(gen.periodIndex);
      if (prev && prev.isManualOverride) {
        const [id1, id2] = getPeriodSlotIds(prev);
        const onLeave = (id1 && leaveSet.has(id1)) || (id2 && leaveSet.has(id2));
        if (!onLeave) {
          return prev;
        }
      }
      return gen;
    });
  };

  // Run Smart Scheduler for a specific shift (assistant mode: preserves manual overrides by default)
  const runSmartSchedulerForShift = async (
    shiftId: string,
    supervisorReason?: string,
    options?: { overwriteManual?: boolean }
  ) => {
    const shiftIndex = database.shifts.findIndex((s) => s.id === shiftId);
    if (shiftIndex === -1) return;

    const targetShift = database.shifts[shiftIndex];
    const previousShifts = database.shifts.slice(0, shiftIndex);

    const { assignments: generated, warnings, handoverOfficers } = generateSmartSchedule(
      database.staff,
      targetShift,
      previousShifts
    );

    const mergedAssignments = mergeSchedulePreservingManualOverrides(
      targetShift,
      generated,
      options?.overwriteManual === true
    );
    const isCoverageComplete = mergedAssignments.every((a) => a.isCovered);

    // Sync handover record with designated handover officers, respecting manual edits on Period 0
    const firstAssignment = mergedAssignments.find((a) => a.periodIndex === 0);
    let handover = { ...targetShift.handover };
    if (firstAssignment?.isManualOverride && !options?.overwriteManual) {
      const staffMapLocal = new Map(database.staff.map((s) => [s.id, s]));
      const { members } = getPeriodStaffMembers(firstAssignment, staffMapLocal);
      const firstNurse = members.find((m) => isNursingRole(m.role)) || null;
      const firstAnes = members.find((m) => isAnesRole(m.role)) || null;
      handover.nurseOfficerId = firstNurse?.id || null;
      handover.nurseOfficerName = firstNurse?.name || (members[0]?.name ?? 'لم يحدد بعد');
      handover.anesOfficerId = firstAnes?.id || null;
      handover.anesOfficerName = firstAnes?.name || (members[1]?.name ?? 'لم يحدد بعد');
    } else {
      if (handoverOfficers.nurseOfficer) {
        handover.nurseOfficerId = handoverOfficers.nurseOfficer.id;
        handover.nurseOfficerName = handoverOfficers.nurseOfficer.name;
      }
      if (handoverOfficers.anesOfficer) {
        handover.anesOfficerId = handoverOfficers.anesOfficer.id;
        handover.anesOfficerName = handoverOfficers.anesOfficer.name;
      }
    }
    const combinedOfficerName = [
      handover.nurseOfficerName && handover.nurseOfficerName !== 'لم يحدد بعد' ? handover.nurseOfficerName : '',
      handover.anesOfficerName && handover.anesOfficerName !== 'لم يحدد بعد' ? handover.anesOfficerName : '',
    ].filter(Boolean).join(' & ');
    if (combinedOfficerName) {
      handover.officerName = combinedOfficerName;
    }

    const updatedShift: Shift = {
      ...targetShift,
      assignments: mergedAssignments,
      isCoverageComplete,
      warningMessages: warnings,
      handover,
      status: targetShift.status === 'approved' ? 'approved' : 'draft',
    };

    const updatedShifts = [...database.shifts];
    updatedShifts[shiftIndex] = updatedShift;

    // Recalculate metrics for all staff
    const updatedStaff = recalculateAllStaffMetrics(database.staff, updatedShifts);

    const newDb: AppDatabase = {
      ...database,
      staff: updatedStaff,
      shifts: updatedShifts,
    };

    await persistDatabase(
      newDb,
      'محرك التوزيع الذكي',
      supervisorReason || `تشغيل التوزيع التلقائي العادل للفترات في الخفارة رقم ${targetShift.number}`
    );
  };

  // Record a leave and auto-redistribute non-manual periods
  const recordLeave = async (
    shiftId: string,
    employeeId: string,
    type: LeaveRecord['type'],
    reason: string
  ) => {
    const shiftIndex = database.shifts.findIndex((s) => s.id === shiftId);
    if (shiftIndex === -1) return;

    const targetShift = database.shifts[shiftIndex];
    const staffMember = database.staff.find((s) => s.id === employeeId);

    const newLeave: LeaveRecord = {
      employeeId,
      shiftId,
      type,
      reason,
      dateAdded: new Date().toISOString(),
    };

    const updatedLeaves = [...targetShift.leaves.filter((l) => l.employeeId !== employeeId), newLeave];
    const shiftWithLeave: Shift = {
      ...targetShift,
      leaves: updatedLeaves,
    };

    // Auto-redistribute present staff while keeping valid manual overrides intact
    const previousShifts = database.shifts.slice(0, shiftIndex);
    const { assignments: generated, warnings, handoverOfficers } = generateSmartSchedule(
      database.staff,
      shiftWithLeave,
      previousShifts
    );
    const mergedAssignments = mergeSchedulePreservingManualOverrides(shiftWithLeave, generated, false);

    const handover = { ...shiftWithLeave.handover };
    const firstAssignment = mergedAssignments.find((a) => a.periodIndex === 0);
    if (!firstAssignment?.isManualOverride) {
      if (handoverOfficers.nurseOfficer) {
        handover.nurseOfficerId = handoverOfficers.nurseOfficer.id;
        handover.nurseOfficerName = handoverOfficers.nurseOfficer.name;
      }
      if (handoverOfficers.anesOfficer) {
        handover.anesOfficerId = handoverOfficers.anesOfficer.id;
        handover.anesOfficerName = handoverOfficers.anesOfficer.name;
      }
    }
    const combinedOfficer = [
      handover.nurseOfficerName && handover.nurseOfficerName !== 'لم يحدد بعد' ? handover.nurseOfficerName : '',
      handover.anesOfficerName && handover.anesOfficerName !== 'لم يحدد بعد' ? handover.anesOfficerName : '',
    ].filter(Boolean).join(' & ');
    if (combinedOfficer) handover.officerName = combinedOfficer;

    shiftWithLeave.assignments = mergedAssignments;
    shiftWithLeave.isCoverageComplete = mergedAssignments.every((a) => a.isCovered);
    shiftWithLeave.warningMessages = warnings;
    shiftWithLeave.handover = handover;

    const updatedShifts = [...database.shifts];
    updatedShifts[shiftIndex] = shiftWithLeave;

    const updatedStaff = recalculateAllStaffMetrics(database.staff, updatedShifts);

    const newDb: AppDatabase = {
      ...database,
      staff: updatedStaff,
      shifts: updatedShifts,
    };

    await persistDatabase(
      newDb,
      'المشرف',
      `تسجيل إجازة (${type}) للموظف ${staffMember?.name || employeeId} في الخفارة رقم ${targetShift.number} وإعادة التوزيع تلقائياً`
    );
  };

  // Cancel leave
  const cancelLeave = async (shiftId: string, employeeId: string) => {
    const shiftIndex = database.shifts.findIndex((s) => s.id === shiftId);
    if (shiftIndex === -1) return;

    const targetShift = database.shifts[shiftIndex];
    const staffMember = database.staff.find((s) => s.id === employeeId);
    const updatedLeaves = targetShift.leaves.filter((l) => l.employeeId !== employeeId);

    const shiftWithoutLeave: Shift = {
      ...targetShift,
      leaves: updatedLeaves,
    };

    // Re-run scheduler while preserving manual overrides
    const previousShifts = database.shifts.slice(0, shiftIndex);
    const { assignments: generated, warnings, handoverOfficers } = generateSmartSchedule(
      database.staff,
      shiftWithoutLeave,
      previousShifts
    );
    const mergedAssignments = mergeSchedulePreservingManualOverrides(shiftWithoutLeave, generated, false);

    const handover = { ...shiftWithoutLeave.handover };
    const firstAssignment = mergedAssignments.find((a) => a.periodIndex === 0);
    if (!firstAssignment?.isManualOverride) {
      if (handoverOfficers.nurseOfficer) {
        handover.nurseOfficerId = handoverOfficers.nurseOfficer.id;
        handover.nurseOfficerName = handoverOfficers.nurseOfficer.name;
      }
      if (handoverOfficers.anesOfficer) {
        handover.anesOfficerId = handoverOfficers.anesOfficer.id;
        handover.anesOfficerName = handoverOfficers.anesOfficer.name;
      }
    }
    const combinedOfficer = [
      handover.nurseOfficerName && handover.nurseOfficerName !== 'لم يحدد بعد' ? handover.nurseOfficerName : '',
      handover.anesOfficerName && handover.anesOfficerName !== 'لم يحدد بعد' ? handover.anesOfficerName : '',
    ].filter(Boolean).join(' & ');
    if (combinedOfficer) handover.officerName = combinedOfficer;

    shiftWithoutLeave.assignments = mergedAssignments;
    shiftWithoutLeave.isCoverageComplete = mergedAssignments.every((a) => a.isCovered);
    shiftWithoutLeave.warningMessages = warnings;
    shiftWithoutLeave.handover = handover;

    const updatedShifts = [...database.shifts];
    updatedShifts[shiftIndex] = shiftWithoutLeave;

    const updatedStaff = recalculateAllStaffMetrics(database.staff, updatedShifts);

    const newDb: AppDatabase = {
      ...database,
      staff: updatedStaff,
      shifts: updatedShifts,
    };

    await persistDatabase(
      newDb,
      'المشرف',
      `إلغاء إجازة الموظف ${staffMember?.name || employeeId} وإعادة جدولة الخفارة رقم ${targetShift.number}`
    );
  };

  // Record Emergency Short Exit (1-2 Hours)
  const recordEmergencyExit = async (exitData: {
    shiftId: string;
    employeeId: string;
    role: Role;
    exitTime: string;
    returnTime: string;
    reason: string;
    substituteId: string;
    notes?: string;
  }) => {
    const shiftIndex = database.shifts.findIndex((s) => s.id === exitData.shiftId);
    if (shiftIndex === -1) return;

    const targetShift = database.shifts[shiftIndex];
    const exitingStaff = database.staff.find((s) => s.id === exitData.employeeId);
    const substituteStaff = database.staff.find((s) => s.id === exitData.substituteId);

    const exitTime12h = formatTime12h(exitData.exitTime);
    const returnTime12h = formatTime12h(exitData.returnTime);

    // Calculate duration in minutes (supports both 12h ص/م and 24h)
    const t1 = parseTimeComponents(exitData.exitTime);
    const t2 = parseTimeComponents(exitData.returnTime);
    let durMins = (t2.hour24 * 60 + t2.minute) - (t1.hour24 * 60 + t1.minute);
    if (durMins <= 0) durMins += 24 * 60; // crossed midnight

    // Calculate critical overlap
    const criticalMins = calculateCriticalMinutesOverlap(exitData.exitTime, exitData.returnTime);

    const newExit: EmergencyExit = {
      id: `exit-${Date.now()}`,
      shiftId: exitData.shiftId,
      employeeId: exitData.employeeId,
      employeeName: exitingStaff?.name || 'غير معروف',
      role: exitData.role,
      exitTime: exitTime12h,
      returnTime: returnTime12h,
      durationMinutes: durMins,
      reason: exitData.reason,
      substituteId: exitData.substituteId,
      substituteName: substituteStaff?.name || 'غير معروف',
      criticalMinutesOverlap: criticalMins,
      status: 'active',
      createdAt: new Date().toISOString(),
      notes: exitData.notes,
    };

    // Update assignment in shift if matching period (supports flexible slot1/slot2 & legacy nurseId/anesthetistId)
    const updatedAssignments = targetShift.assignments.map((assignment) => {
      const [id1, id2] = getPeriodSlotIds(assignment);
      const match1 = id1 === exitData.employeeId;
      const match2 = id2 === exitData.employeeId;
      if (!match1 && !match2) return assignment;

      const nextSlot1 = match1 ? exitData.substituteId : id1;
      const nextSlot2 = match2 ? exitData.substituteId : id2;
      const staffById = new Map(database.staff.map((s) => [s.id, s]));
      const m1 = nextSlot1 ? staffById.get(nextSlot1) || null : null;
      const m2 = nextSlot2 ? staffById.get(nextSlot2) || null : null;
      const nurses = [m1, m2].filter((m): m is StaffMember => Boolean(m && isNursingRole(m.role)));
      const anes = [m1, m2].filter((m): m is StaffMember => Boolean(m && isAnesRole(m.role)));
      const reasonTxt = `تغطية طارئة بديلة عن ${exitingStaff?.name || ''} (${exitTime12h} - ${returnTime12h})`;

      return {
        ...assignment,
        slot1StaffId: nextSlot1,
        slot2StaffId: nextSlot2,
        nurseId: nurses[0]?.id || null,
        anesthetistId: anes[0]?.id || null,
        nurseReason: match1 ? reasonTxt : assignment.nurseReason,
        anesthetistReason: match2 ? reasonTxt : assignment.anesthetistReason,
        isManualOverride: true,
      };
    });

    const updatedShift: Shift = {
      ...targetShift,
      emergencyExits: [...targetShift.emergencyExits, newExit],
      assignments: updatedAssignments,
    };

    const updatedShifts = [...database.shifts];
    updatedShifts[shiftIndex] = updatedShift;

    // Recalculate metrics for staff
    const updatedStaff = recalculateAllStaffMetrics(database.staff, updatedShifts);

    const newDb: AppDatabase = {
      ...database,
      staff: updatedStaff,
      shifts: updatedShifts,
    };

    await persistDatabase(
      newDb,
      'المشرف',
      `تسجيل خروج طارئ للموظف ${exitingStaff?.name} لمدة ${durMins} دقيقة وتكليف البديل ${substituteStaff?.name}`
    );
  };

  const resolveEmergencyExit = async (shiftId: string, exitId: string) => {
    const shiftIndex = database.shifts.findIndex((s) => s.id === shiftId);
    if (shiftIndex === -1) return;

    const targetShift = database.shifts[shiftIndex];
    const updatedExits = targetShift.emergencyExits.map((e) =>
      e.id === exitId ? { ...e, status: 'resolved' as const } : e
    );

    const updatedShift: Shift = {
      ...targetShift,
      emergencyExits: updatedExits,
    };

    const updatedShifts = [...database.shifts];
    updatedShifts[shiftIndex] = updatedShift;

    const newDb: AppDatabase = {
      ...database,
      shifts: updatedShifts,
    };

    await persistDatabase(newDb, 'المشرف', `إغلاق وتأكيد عودة الموظف من الخروج الطارئ`);
  };

  // Internal helper: apply flexible 2-slot staff assignment (supports Nurse+Anes, Nurse+Nurse, Anes+Anes, Solo, Vacant)
  const applySlotAssignmentToShift = (
    shift: Shift,
    periodIndex: number,
    slot1StaffId: string | null,
    slot2StaffId: string | null,
    reason: string,
    staffList: StaffMember[]
  ): Shift => {
    const shiftPeriods = getShiftPeriods(shift);
    const staffMapLocal = new Map(staffList.map((s) => [s.id, s]));

    const buildUpdatedAssignment = (base?: PeriodAssignment): PeriodAssignment => {
      const m1 = slot1StaffId ? staffMapLocal.get(slot1StaffId) || null : null;
      const m2 = slot2StaffId ? staffMapLocal.get(slot2StaffId) || null : null;

      // Derive compatibility nurseId / anesthetistId cleanly without specialty restrictions
      const nurses = [m1, m2].filter((m): m is StaffMember => Boolean(m && isNursingRole(m.role)));
      const anes = [m1, m2].filter((m): m is StaffMember => Boolean(m && isAnesRole(m.role)));
      const compatNurseId = nurses[0]?.id || null;
      const compatAnesId = anes[0]?.id || null;

      const roleTag = (m: StaffMember | null) =>
        m ? `${m.name} (${isNursingRole(m.role) ? 'تمريض' : 'تخدير'})` : 'شاغر';

      return {
        periodIndex,
        slot1StaffId: slot1StaffId || null,
        slot2StaffId: slot2StaffId || null,
        nurseId: compatNurseId,
        anesthetistId: compatAnesId,
        customNurseName: null,
        customAnesthetistName: null,
        pairId: base?.pairId ?? null,
        pairName: null,
        isTemporaryPair: false,
        nurseReason: m1 ? `المناوب الأول: ${roleTag(m1)} — ${reason}` : 'شاغر',
        anesthetistReason: m2 ? `المناوب الثاني: ${roleTag(m2)} — ${reason}` : 'شاغر',
        isCovered: Boolean(m1 || m2),
        hasConflict: base?.hasConflict ?? false,
        conflictReason: base?.conflictReason ?? null,
        isManualOverride: true,
      };
    };

    const exists = shift.assignments.some((a) => a.periodIndex === periodIndex);
    const updatedAssignments = exists
      ? shift.assignments.map((a) => (a.periodIndex === periodIndex ? buildUpdatedAssignment(a) : a))
      : [...shift.assignments, buildUpdatedAssignment()].sort((a, b) => a.periodIndex - b.periodIndex);

    // Sync handover officers if editing first or last period
    const handover = { ...shift.handover };
    if (periodIndex === 0 || periodIndex === shiftPeriods.length - 1) {
      const edited = updatedAssignments.find((a) => a.periodIndex === periodIndex);
      if (edited) {
        const { members } = getPeriodStaffMembers(edited, staffMapLocal);
        const firstNurse = members.find((m) => isNursingRole(m.role)) || null;
        const firstAnes = members.find((m) => isAnesRole(m.role)) || null;
        handover.nurseOfficerId = firstNurse?.id || null;
        handover.nurseOfficerName = firstNurse?.name || (members[0]?.name ?? 'لم يحدد بعد');
        handover.anesOfficerId = firstAnes?.id || null;
        handover.anesOfficerName = firstAnes?.name || (members[1]?.name ?? 'لم يحدد بعد');
        const combined = members.map((m) => m.name).join(' و ');
        if (combined) handover.officerName = combined;
      }
    }

    return {
      ...shift,
      assignments: updatedAssignments,
      isCoverageComplete: updatedAssignments.every((a) => a.isCovered),
      handover,
    };
  };

  // Manual assignment override via modal (dropdown-only registered staff slots)
  const updatePeriodAssignment = async (
    shiftId: string,
    periodIndex: number,
    slot1StaffId: string | null,
    slot2StaffId: string | null,
    reason: string
  ) => {
    const shiftIndex = database.shifts.findIndex((s) => s.id === shiftId);
    if (shiftIndex === -1) return;

    const targetShift = database.shifts[shiftIndex];
    const updatedShift = applySlotAssignmentToShift(
      targetShift,
      periodIndex,
      slot1StaffId,
      slot2StaffId,
      reason,
      database.staff
    );

    const updatedShifts = [...database.shifts];
    updatedShifts[shiftIndex] = updatedShift;
    const updatedStaff = recalculateAllStaffMetrics(database.staff, updatedShifts);

    await persistDatabase(
      {
        ...database,
        staff: updatedStaff,
        shifts: updatedShifts,
      },
      'المشرف',
      `تعديل يدوي للفترة رقم ${periodIndex + 1} في الخفارة رقم ${targetShift.number} — السبب: ${reason}`
    );
  };

  // Direct inline quick edit for slot1/slot2 inside schedule cards (supports any role combination)
  const quickUpdatePeriodAssignment = async (
    shiftId: string,
    periodIndex: number,
    updates: {
      slot1StaffId?: string | null;
      slot2StaffId?: string | null;
      nurseId?: string | null;
      anesthetistId?: string | null;
      reason?: string;
    }
  ) => {
    const shiftIndex = database.shifts.findIndex((s) => s.id === shiftId);
    if (shiftIndex === -1) return;

    const targetShift = database.shifts[shiftIndex];
    const existing = targetShift.assignments.find((a) => a.periodIndex === periodIndex);
    const [cur1, cur2] = getPeriodSlotIds(existing);

    const nextSlot1 =
      'slot1StaffId' in updates
        ? updates.slot1StaffId ?? null
        : 'nurseId' in updates
        ? updates.nurseId ?? null
        : cur1;
    const nextSlot2 =
      'slot2StaffId' in updates
        ? updates.slot2StaffId ?? null
        : 'anesthetistId' in updates
        ? updates.anesthetistId ?? null
        : cur2;

    const reason = updates.reason || 'اختيار مباشر من قائمة الكادر';
    const updatedShift = applySlotAssignmentToShift(
      targetShift,
      periodIndex,
      nextSlot1,
      nextSlot2,
      reason,
      database.staff
    );

    const updatedShifts = [...database.shifts];
    updatedShifts[shiftIndex] = updatedShift;
    const updatedStaff = recalculateAllStaffMetrics(database.staff, updatedShifts);

    await persistDatabase(
      {
        ...database,
        staff: updatedStaff,
        shifts: updatedShifts,
      },
      'المشرف',
      `تعديل مباشر للفترة رقم ${periodIndex + 1} في الخفارة رقم ${targetShift.number}`
    );
  };

  // Atomic: add new staff member permanently to roster & assign immediately to period slot
  const addAndAssignStaffMember = async (
    shiftId: string,
    periodIndex: number,
    slot: 1 | 2,
    name: string,
    role: Role
  ): Promise<StaffMember | null> => {
    const cleanName = name.trim();
    if (!cleanName) return null;

    const shiftIndex = database.shifts.findIndex((s) => s.id === shiftId);
    if (shiftIndex === -1) return null;

    const normalizedRole: Role = role === 'anesthetist' || (role as string) === 'anesthesia' ? 'anesthetist' : 'nurse';
    const newMember: StaffMember = {
      id: `staff-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      name: cleanName,
      role: normalizedRole,
      qualification: 'senior',
      isActive: true,
      totalWorkHours: 0,
      totalHours: 0,
      totalExtraCoverageHours: 0,
      totalCriticalHours: 0,
      lateNightPeriodsCount: 0,
      shiftsAttendedCount: 0,
      handoverOfficerCount: 0,
      consecutiveShiftsWithCritical: 0,
    };

    const nextStaffList = [...database.staff, newMember];
    const targetShift = database.shifts[shiftIndex];
    const existing = targetShift.assignments.find((a) => a.periodIndex === periodIndex);
    const [cur1, cur2] = getPeriodSlotIds(existing);
    const nextSlot1 = slot === 1 ? newMember.id : cur1;
    const nextSlot2 = slot === 2 ? newMember.id : cur2;

    const updatedShift = applySlotAssignmentToShift(
      targetShift,
      periodIndex,
      nextSlot1,
      nextSlot2,
      'إضافة موظف جديد لقائمة الكادر وإسناده مباشرة',
      nextStaffList
    );

    const updatedShifts = [...database.shifts];
    updatedShifts[shiftIndex] = updatedShift;
    const recalculatedStaff = recalculateAllStaffMetrics(nextStaffList, updatedShifts);

    await persistDatabase(
      {
        ...database,
        staff: recalculatedStaff,
        shifts: updatedShifts,
      },
      'المشرف',
      `إضافة الموظف ${cleanName} (${normalizedRole === 'nurse' ? 'تمريض' : 'تخدير'}) لقائمة الكادر وتعيينه في الفترة ${periodIndex + 1}`
    );

    return newMember;
  };

  // Customize periods freely (number of periods, start/end times, labels) and re-sync assignments & medications
  const updateShiftCustomPeriods = async (shiftId: string, rawPeriods: PeriodDefinition[]) => {
    const shiftIndex = database.shifts.findIndex((s) => s.id === shiftId);
    if (shiftIndex === -1 || rawPeriods.length === 0) return;

    const targetShift = database.shifts[shiftIndex];
    const normalizedPeriods = rawPeriods.map((p, idx) =>
      buildPeriodDefinition(idx, p.label, p.startTime, p.endTime)
    );

    // Resize or map assignments cleanly while preserving existing staff slots where possible
    const existingMap = new Map(targetShift.assignments.map((a) => [a.periodIndex, a]));
    const newAssignments: PeriodAssignment[] = normalizedPeriods.map((p) => {
      const prev = existingMap.get(p.index);
      if (prev) {
        return { ...prev, periodIndex: p.index };
      }
      return {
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
      };
    });

    const remappedMeds = targetShift.medications
      ? remapMedicationsToPeriods(targetShift.medications, normalizedPeriods)
      : undefined;

    const updatedShift: Shift = {
      ...targetShift,
      customPeriods: normalizedPeriods,
      startTime: normalizedPeriods[0]?.startTime || targetShift.startTime,
      endTime: normalizedPeriods[normalizedPeriods.length - 1]?.endTime || targetShift.endTime,
      assignments: newAssignments,
      medications: remappedMeds,
      isCoverageComplete: newAssignments.every((a) => a.isCovered),
    };

    const updatedShifts = [...database.shifts];
    updatedShifts[shiftIndex] = updatedShift;

    const updatedStaff = recalculateAllStaffMetrics(database.staff, updatedShifts);

    await persistDatabase(
      {
        ...database,
        staff: updatedStaff,
        shifts: updatedShifts,
      },
      'المشرف',
      `تخصيص فترات الخفارة رقم ${targetShift.number} إلى ${normalizedPeriods.length} فترات مخصصة`
    );
  };

  // Change shift start time (e.g. 2:00م regular or 8:00ص emergency) and re-anchor all periods & medications
  const updateShiftStartTime = async (shiftId: string, newStartTime: string) => {
    const shiftIndex = database.shifts.findIndex((s) => s.id === shiftId);
    if (shiftIndex === -1) return;

    const targetShift = database.shifts[shiftIndex];
    const start12h = formatTime12h(newStartTime);
    const rebasedPeriods = rebasePeriodsStartTime(getShiftPeriods(targetShift), start12h);
    const remappedMeds = targetShift.medications
      ? remapMedicationsToPeriods(targetShift.medications, rebasedPeriods)
      : undefined;

    const updatedShift: Shift = {
      ...targetShift,
      customPeriods: rebasedPeriods,
      startTime: rebasedPeriods[0]?.startTime || start12h,
      endTime: rebasedPeriods[rebasedPeriods.length - 1]?.endTime || targetShift.endTime,
      medications: remappedMeds,
    };

    const updatedShifts = [...database.shifts];
    updatedShifts[shiftIndex] = updatedShift;
    const updatedStaff = recalculateAllStaffMetrics(database.staff, updatedShifts);

    await persistDatabase(
      {
        ...database,
        staff: updatedStaff,
        shifts: updatedShifts,
      },
      isSupervisorMode ? 'المشرف' : 'الكادر المناوب',
      `تحديث نقطة بداية الخفارة رقم ${targetShift.number} إلى ${start12h}`
    );
  };

  // Apply one of the 3 quick shift schedule modes (regular_18h, friday_6h, custom_emergency)
  const applyShiftScheduleMode = async (
    shiftId: string,
    mode: ShiftScheduleMode,
    customStartTime?: string,
    customEndTime?: string,
    periodCount?: number
  ) => {
    const shiftIndex = database.shifts.findIndex((s) => s.id === shiftId);
    if (shiftIndex === -1) return;

    const targetShift = database.shifts[shiftIndex];
    const { startTime, endTime, periods } = createShiftModePeriods(
      mode,
      customStartTime,
      customEndTime,
      periodCount
    );

    const existingMap = new Map(targetShift.assignments.map((a) => [a.periodIndex, a]));
    const newAssignments: PeriodAssignment[] = periods.map((p) => {
      const prev = existingMap.get(p.index);
      if (prev) {
        return { ...prev, periodIndex: p.index };
      }
      return {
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
      };
    });

    const remappedMeds = targetShift.medications
      ? remapMedicationsToPeriods(targetShift.medications, periods)
      : undefined;

    // For standard 9-period regular_18h, keep customPeriods undefined so the 9-period critical rotation engine activates cleanly
    const shouldClearCustom =
      mode === 'regular_18h' && (!periodCount || periodCount === 9);

    const updatedShift: Shift = {
      ...targetShift,
      scheduleMode: mode,
      customPeriods: shouldClearCustom ? undefined : periods,
      startTime,
      endTime,
      assignments: newAssignments,
      medications: remappedMeds,
      isCoverageComplete: newAssignments.every((a) => a.isCovered),
    };

    const updatedShifts = [...database.shifts];
    updatedShifts[shiftIndex] = updatedShift;
    const updatedStaff = recalculateAllStaffMetrics(database.staff, updatedShifts);

    const modeLabel =
      mode === 'regular_18h'
        ? 'النظام الاعتيادي (18 ساعة: 2:00م - 8:00ص)'
        : mode === 'friday_6h'
        ? 'نظام يوم الجمعة (6 ساعات: 8:00ص - 2:00م)'
        : `نظام مخصص / طارئ (${startTime} - ${endTime})`;

    await persistDatabase(
      {
        ...database,
        staff: updatedStaff,
        shifts: updatedShifts,
      },
      isSupervisorMode ? 'المشرف' : 'الكادر المناوب',
      `تفعيل ${modeLabel} للخفارة رقم ${targetShift.number} (${periods.length} فترات)`
    );
  };

  // Handover updates
  const updateHandover = async (
    shiftId: string,
    updates: Partial<Shift['handover']> & { autoAddStaff?: boolean }
  ) => {
    const shiftIndex = database.shifts.findIndex((s) => s.id === shiftId);
    if (shiftIndex === -1) return;

    let currentStaff = [...database.staff];

    // If autoAddStaff is enabled and newly typed names are provided, create staff members automatically
    if (updates.autoAddStaff) {
      if (
        updates.nurseOfficerName &&
        updates.nurseOfficerName !== 'لم يحدد بعد' &&
        !currentStaff.some((s) => s.name.trim() === updates.nurseOfficerName?.trim())
      ) {
        const newNurseId = `nurse-${Date.now()}`;
        currentStaff.push({
          id: newNurseId,
          name: updates.nurseOfficerName.trim(),
          role: 'nurse',
          qualification: 'certified',
          isActive: true,
          totalWorkHours: 0,
          totalExtraCoverageHours: 0,
          totalCriticalHours: 0,
          lateNightPeriodsCount: 0,
          shiftsAttendedCount: 0,
          handoverOfficerCount: 1,
          consecutiveShiftsWithCritical: 0,
        });
        updates.nurseOfficerId = newNurseId;
      }

      if (
        updates.anesOfficerName &&
        updates.anesOfficerName !== 'لم يحدد بعد' &&
        !currentStaff.some((s) => s.name.trim() === updates.anesOfficerName?.trim())
      ) {
        const newAnesId = `anes-${Date.now() + 1}`;
        currentStaff.push({
          id: newAnesId,
          name: updates.anesOfficerName.trim(),
          role: 'anesthetist',
          qualification: 'certified',
          isActive: true,
          totalWorkHours: 0,
          totalExtraCoverageHours: 0,
          totalCriticalHours: 0,
          lateNightPeriodsCount: 0,
          shiftsAttendedCount: 0,
          handoverOfficerCount: 1,
          consecutiveShiftsWithCritical: 0,
        });
        updates.anesOfficerId = newAnesId;
      }
    }

    const targetShift = database.shifts[shiftIndex];
    const newStartDate = updates.startDate || targetShift.startDate;
    const newEndDate = updates.endDate || targetShift.endDate;

    const updatedHandover = {
      ...targetShift.handover,
      ...updates,
      startDate: newStartDate,
      endDate: newEndDate,
    };

    const updatedShift: Shift = {
      ...targetShift,
      startDate: newStartDate,
      endDate: newEndDate,
      handover: updatedHandover,
    };

    const updatedShifts = [...database.shifts];
    updatedShifts[shiftIndex] = updatedShift;

    const updatedStaff = recalculateAllStaffMetrics(currentStaff, updatedShifts);

    const newDb: AppDatabase = {
      ...database,
      staff: updatedStaff,
      shifts: updatedShifts,
    };

    await persistDatabase(
      newDb,
      'المشرف / مسؤول الاستلام',
      `تحديث بيانات سجل التسليم والاستلام وتاريخ الخفارة رقم ${targetShift.number} (${newStartDate})`
    );
  };

  // Add a single custom shift
  const addSingleShift = async (shiftData: {
    startDate: string;
    endDate?: string;
    nurseOfficerId?: string | null;
    nurseOfficerName?: string;
    anesOfficerId?: string | null;
    anesOfficerName?: string;
    handoverNotes?: string;
    autoAddStaff?: boolean;
  }) => {
    let currentStaff = [...database.staff];
    const nextNum = database.shifts.length + 1;
    const startIso = shiftData.startDate;
    let endIso = shiftData.endDate;
    if (!endIso) {
      const d = new Date(startIso);
      d.setDate(d.getDate() + 1);
      endIso = d.toISOString().split('T')[0];
    }

    let nurseId = shiftData.nurseOfficerId || null;
    let nurseName = shiftData.nurseOfficerName || 'لم يحدد بعد';
    let anesId = shiftData.anesOfficerId || null;
    let anesName = shiftData.anesOfficerName || 'لم يحدد بعد';

    if (shiftData.autoAddStaff) {
      if (
        nurseName &&
        nurseName !== 'لم يحدد بعد' &&
        !currentStaff.some((s) => s.name.trim() === nurseName.trim())
      ) {
        nurseId = `nurse-${Date.now()}`;
        currentStaff.push({
          id: nurseId,
          name: nurseName.trim(),
          role: 'nurse',
          qualification: 'certified',
          isActive: true,
          totalWorkHours: 0,
          totalExtraCoverageHours: 0,
          totalCriticalHours: 0,
          lateNightPeriodsCount: 0,
          shiftsAttendedCount: 0,
          handoverOfficerCount: 1,
          consecutiveShiftsWithCritical: 0,
        });
      }

      if (
        anesName &&
        anesName !== 'لم يحدد بعد' &&
        !currentStaff.some((s) => s.name.trim() === anesName.trim())
      ) {
        anesId = `anes-${Date.now() + 1}`;
        currentStaff.push({
          id: anesId,
          name: anesName.trim(),
          role: 'anesthetist',
          qualification: 'certified',
          isActive: true,
          totalWorkHours: 0,
          totalExtraCoverageHours: 0,
          totalCriticalHours: 0,
          lateNightPeriodsCount: 0,
          shiftsAttendedCount: 0,
          handoverOfficerCount: 1,
          consecutiveShiftsWithCritical: 0,
        });
      }
    }

    const defaultPeriods = getShiftPeriods(null);
    const emptyAssignments: PeriodAssignment[] = defaultPeriods.map((p) => ({
      periodIndex: p.index,
      nurseId: null,
      anesthetistId: null,
      nurseReason: 'في انتظار التوزيع الذكي',
      anesthetistReason: 'في انتظار التوزيع الذكي',
      isCovered: false,
      hasConflict: false,
      conflictReason: null,
      isManualOverride: false,
    }));

    const newHandover = {
      shiftNumber: nextNum,
      shiftId: `shift-${Date.now()}`,
      startDate: startIso,
      endDate: endIso,
      nurseOfficerId: nurseId,
      nurseOfficerName: nurseName,
      anesOfficerId: anesId,
      anesOfficerName: anesName,
      officerId: nurseId || anesId || null,
      officerName: [nurseName !== 'لم يحدد بعد' ? nurseName : '', anesName !== 'لم يحدد بعد' ? anesName : ''].filter(Boolean).join(' & ') || 'لم يحدد بعد',
      officerRole: nurseId ? ('nurse' as const) : anesId ? ('anesthetist' as const) : null,
      handoverTime: '8:00ص',
      handoverNotes: shiftData.handoverNotes || '',
      followUpIssues: '',
      teamReceiptConfirmation: false,
      supervisorSignature: '',
      status: 'pending' as const,
      approvedAt: null,
    };

    const newShift: Shift = {
      id: `shift-${Date.now()}`,
      number: nextNum,
      startDate: startIso,
      endDate: endIso,
      startTime: '2:00م',
      endTime: '8:00ص',
      status: 'draft',
      leaves: [],
      emergencyExits: [],
      assignments: emptyAssignments,
      handover: newHandover,
      isCoverageComplete: false,
      warningMessages: [],
      supervisorApproval: {
        isApproved: false,
        approvedBy: '',
        approvedAt: null,
        notes: '',
      },
    };

    const updatedShifts = [...database.shifts, newShift];
    const updatedStaff = recalculateAllStaffMetrics(currentStaff, updatedShifts);

    const newDb: AppDatabase = {
      ...database,
      staff: updatedStaff,
      shifts: updatedShifts,
    };

    await persistDatabase(
      newDb,
      'المشرف',
      `إضافة خفارة جديدة رقم ${nextNum} بتاريخ ${startIso}`
    );
    setSelectedShiftId(newShift.id);
  };

  // Delete a shift
  const deleteShift = async (shiftId: string) => {
    const shiftToDelete = database.shifts.find((s) => s.id === shiftId);
    if (!shiftToDelete) return;

    const filteredShifts = database.shifts.filter((s) => s.id !== shiftId);
    const renumberedShifts = filteredShifts.map((s, idx) => ({
      ...s,
      number: idx + 1,
      handover: {
        ...s.handover,
        shiftNumber: idx + 1,
      },
    }));

    const updatedStaff = recalculateAllStaffMetrics(database.staff, renumberedShifts);

    const newDb: AppDatabase = {
      ...database,
      staff: updatedStaff,
      shifts: renumberedShifts,
    };

    await persistDatabase(
      newDb,
      'المشرف',
      `حذف الخفارة رقم ${shiftToDelete.number} (${shiftToDelete.startDate})`
    );

    if (selectedShiftId === shiftId) {
      setSelectedShiftId(renumberedShifts.length > 0 ? renumberedShifts[0].id : '');
    }
  };

  // Shift approval
  const approveShiftSchedule = async (shiftId: string, approvedBy: string, notes: string) => {
    const shiftIndex = database.shifts.findIndex((s) => s.id === shiftId);
    if (shiftIndex === -1) return;

    const targetShift = database.shifts[shiftIndex];
    const updatedShift: Shift = {
      ...targetShift,
      status: 'approved',
      supervisorApproval: {
        isApproved: true,
        approvedBy,
        approvedAt: new Date().toISOString(),
        notes,
      },
    };

    const updatedShifts = [...database.shifts];
    updatedShifts[shiftIndex] = updatedShift;

    const newDb: AppDatabase = {
      ...database,
      shifts: updatedShifts,
    };

    await persistDatabase(
      newDb,
      approvedBy,
      `الاعتماد النهائي لجدول الخفارة رقم ${targetShift.number} بواسطة ${approvedBy}`
    );
  };

  // Medication management actions
  const addMedication = async (
    shiftId: string,
    medicationData: Omit<MedicationItem, 'id' | 'shiftId' | 'scheduledDoses' | 'createdAt'>
  ) => {
    const shiftIndex = database.shifts.findIndex((s) => s.id === shiftId);
    if (shiftIndex === -1) return;

    const targetShift = database.shifts[shiftIndex];
    const shiftPeriods = getShiftPeriods(targetShift);
    const normalizedInitialTime = formatTime12h(medicationData.initialTime);
    const medId = `med-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
    const scheduledDoses = calculateMedicationDoses(
      normalizedInitialTime,
      medicationData.frequency,
      medId,
      shiftPeriods
    );

    const newMed: MedicationItem = {
      ...medicationData,
      initialTime: normalizedInitialTime,
      id: medId,
      shiftId,
      scheduledDoses,
      createdAt: new Date().toISOString(),
    };

    const existingMeds = targetShift.medications || [];
    const updatedShift: Shift = {
      ...targetShift,
      medications: [...existingMeds, newMed],
    };

    const updatedShifts = [...database.shifts];
    updatedShifts[shiftIndex] = updatedShift;

    const newDb: AppDatabase = {
      ...database,
      shifts: updatedShifts,
    };

    const catLabel = medicationData.category === 'nursing' ? 'تمريض' : 'تخدير';
    await persistDatabase(
      newDb,
      isSupervisorMode ? 'المشرف' : 'الكادر المناوب',
      `إضافة علاج جديد: ${newMed.name} (${catLabel}) وجدولة ${scheduledDoses.length} جرعات تلقائياً`
    );
  };

  const updateMedication = async (
    shiftId: string,
    medicationId: string,
    updates: Partial<MedicationItem>
  ) => {
    const shiftIndex = database.shifts.findIndex((s) => s.id === shiftId);
    if (shiftIndex === -1) return;

    const targetShift = database.shifts[shiftIndex];
    const shiftPeriods = getShiftPeriods(targetShift);
    const existingMeds = targetShift.medications || [];

    const updatedMeds = existingMeds.map((med) => {
      if (med.id !== medicationId) return med;
      const merged = {
        ...med,
        ...updates,
        initialTime: updates.initialTime ? formatTime12h(updates.initialTime) : formatTime12h(med.initialTime),
      };
      if (
        (updates.initialTime && formatTime12h(updates.initialTime) !== formatTime12h(med.initialTime)) ||
        (updates.frequency && updates.frequency !== med.frequency)
      ) {
        merged.scheduledDoses = calculateMedicationDoses(merged.initialTime, merged.frequency, med.id, shiftPeriods);
      }
      return merged;
    });

    const updatedShift: Shift = {
      ...targetShift,
      medications: updatedMeds,
    };

    const updatedShifts = [...database.shifts];
    updatedShifts[shiftIndex] = updatedShift;

    const newDb: AppDatabase = {
      ...database,
      shifts: updatedShifts,
    };

    const targetMed = existingMeds.find((m) => m.id === medicationId);
    await persistDatabase(
      newDb,
      isSupervisorMode ? 'المشرف' : 'الكادر المناوب',
      `تحديث بيانات وجدولة علاج: ${targetMed?.name || medicationId}`
    );
  };

  const deleteMedication = async (shiftId: string, medicationId: string) => {
    const shiftIndex = database.shifts.findIndex((s) => s.id === shiftId);
    if (shiftIndex === -1) return;

    const targetShift = database.shifts[shiftIndex];
    const existingMeds = targetShift.medications || [];
    const targetMed = existingMeds.find((m) => m.id === medicationId);

    const updatedShift: Shift = {
      ...targetShift,
      medications: existingMeds.filter((m) => m.id !== medicationId),
    };

    const updatedShifts = [...database.shifts];
    updatedShifts[shiftIndex] = updatedShift;

    const newDb: AppDatabase = {
      ...database,
      shifts: updatedShifts,
    };

    await persistDatabase(
      newDb,
      isSupervisorMode ? 'المشرف' : 'الكادر المناوب',
      `حذف علاج: ${targetMed?.name || medicationId}`
    );
  };

  const toggleDoseStatus = async (
    shiftId: string,
    medicationId: string,
    doseId: string,
    status: 'pending' | 'given' | 'missed',
    staffId?: string,
    staffName?: string,
    notes?: string
  ) => {
    const shiftIndex = database.shifts.findIndex((s) => s.id === shiftId);
    if (shiftIndex === -1) return;

    const targetShift = database.shifts[shiftIndex];
    const existingMeds = targetShift.medications || [];

    let targetMedName = '';
    let doseTime = '';

    const updatedMeds = existingMeds.map((med) => {
      if (med.id !== medicationId) return med;
      targetMedName = med.name;
      const updatedDoses = med.scheduledDoses.map((dose) => {
        if (dose.id !== doseId) return dose;
        doseTime = dose.doseTime;
        return {
          ...dose,
          status,
          givenAt: status === 'given' ? new Date().toISOString() : null,
          givenByStaffId: status === 'given' ? staffId || null : null,
          givenByStaffName: status === 'given' ? staffName || (isSupervisorMode ? 'المشرف' : 'الكادر المناوب') : null,
          notes: notes !== undefined ? notes : dose.notes,
        };
      });
      return { ...med, scheduledDoses: updatedDoses };
    });

    const updatedShift: Shift = {
      ...targetShift,
      medications: updatedMeds,
    };

    const updatedShifts = [...database.shifts];
    updatedShifts[shiftIndex] = updatedShift;

    const newDb: AppDatabase = {
      ...database,
      shifts: updatedShifts,
    };

    const statusLabel = status === 'given' ? 'تأكيد إعطاء جرعة' : status === 'missed' ? 'تسجيل تعذر/تأخر جرعة' : 'إلغاء تأكيد جرعة';
    const actor = staffName || (isSupervisorMode ? 'المشرف' : 'الكادر المناوب');
    await persistDatabase(
      newDb,
      actor,
      `${statusLabel}: ${targetMedName} (الساعة ${doseTime}) بواسطة ${actor}`
    );
  };

  // Shift Patient Registry management
  const addShiftPatient = async (
    shiftId: string,
    patientData: { name: string; age?: string; weight?: string; bedNumber?: string; handoverNote?: string }
  ): Promise<PatientRecord | null> => {
    const shiftIndex = database.shifts.findIndex((s) => s.id === shiftId);
    if (shiftIndex === -1) return null;

    const cleanName = normalizePatientNameKey(patientData.name) || patientData.name.trim();
    if (!cleanName) return null;

    const cleanAge = patientData.age?.trim() || undefined;
    const cleanWeight = patientData.weight?.trim() || undefined;
    const cleanBed = patientData.bedNumber?.trim() || undefined;
    const cleanHandover = patientData.handoverNote?.trim() || undefined;

    const targetShift = database.shifts[shiftIndex];
    const existingPatients = targetShift.patients || [];

    const existingMatch = existingPatients.find(
      (p) => normalizePatientNameKey(p.name) === normalizePatientNameKey(cleanName)
    );

    if (existingMatch) {
      const updatedPatient: PatientRecord = {
        ...existingMatch,
        name: cleanName,
        age: cleanAge !== undefined ? cleanAge : existingMatch.age,
        weight: cleanWeight !== undefined ? cleanWeight : existingMatch.weight,
        bedNumber: cleanBed !== undefined ? cleanBed : existingMatch.bedNumber,
        handoverNote: cleanHandover !== undefined ? cleanHandover : existingMatch.handoverNote,
      };
      const updatedPatients = existingPatients.map((p) =>
        p.id === existingMatch.id ? updatedPatient : p
      );
      const updatedShifts = [...database.shifts];
      updatedShifts[shiftIndex] = { ...targetShift, patients: updatedPatients };
      await persistDatabase(
        { ...database, shifts: updatedShifts },
        isSupervisorMode ? 'المشرف' : 'الكادر المناوب',
        `تحديث بيانات المريض: ${cleanName}`
      );
      return updatedPatient;
    }

    const newPatient: PatientRecord = {
      id: `pat-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      shiftId,
      name: cleanName,
      ...(cleanAge ? { age: cleanAge } : {}),
      ...(cleanWeight ? { weight: cleanWeight } : {}),
      ...(cleanBed ? { bedNumber: cleanBed } : {}),
      ...(cleanHandover ? { handoverNote: cleanHandover } : {}),
      createdAt: new Date().toISOString(),
    };

    const updatedShifts = [...database.shifts];
    updatedShifts[shiftIndex] = {
      ...targetShift,
      patients: [...existingPatients, newPatient],
    };

    await persistDatabase(
      { ...database, shifts: updatedShifts },
      isSupervisorMode ? 'المشرف' : 'الكادر المناوب',
      `إضافة مريض إلى قائمة الخفارة: ${newPatient.name}`
    );

    return newPatient;
  };

  const updateShiftPatient = async (
    shiftId: string,
    patientId: string,
    updates: Partial<Pick<PatientRecord, 'name' | 'age' | 'weight' | 'bedNumber' | 'handoverNote'>>
  ) => {
    const shiftIndex = database.shifts.findIndex((s) => s.id === shiftId);
    if (shiftIndex === -1) return;

    const targetShift = database.shifts[shiftIndex];
    const existingPatients = targetShift.patients || [];
    const targetPatient = existingPatients.find((p) => p.id === patientId);
    if (!targetPatient) return;

    const nextName =
      updates.name !== undefined
        ? normalizePatientNameKey(updates.name) || targetPatient.name
        : targetPatient.name;
    const nextAge = updates.age !== undefined ? updates.age.trim() || undefined : targetPatient.age;
    const nextWeight =
      updates.weight !== undefined ? updates.weight.trim() || undefined : targetPatient.weight;
    const nextBed =
      updates.bedNumber !== undefined ? updates.bedNumber.trim() || undefined : targetPatient.bedNumber;
    const nextHandover =
      updates.handoverNote !== undefined
        ? updates.handoverNote.trim() || undefined
        : targetPatient.handoverNote;

    const updatedPatient: PatientRecord = {
      ...targetPatient,
      name: nextName,
      age: nextAge,
      weight: nextWeight,
      bedNumber: nextBed,
      handoverNote: nextHandover,
    };

    const updatedPatients = existingPatients.map((p) =>
      p.id === patientId ? updatedPatient : p
    );

    const updatedMeds = (targetShift.medications || []).map((med) =>
      med.patientId === patientId
        ? {
            ...med,
            patientName: updatedPatient.name,
            bedNumber: updatedPatient.bedNumber || med.bedNumber,
          }
        : med
    );

    const updatedShifts = [...database.shifts];
    updatedShifts[shiftIndex] = {
      ...targetShift,
      patients: updatedPatients,
      medications: updatedMeds,
    };

    await persistDatabase(
      { ...database, shifts: updatedShifts },
      isSupervisorMode ? 'المشرف' : 'الكادر المناوب',
      `تحديث بيانات المريض: ${updatedPatient.name}`
    );
  };

  const updatePatientHandoverNote = async (
    shiftId: string,
    patientId: string,
    handoverNote: string
  ) => {
    await updateShiftPatient(shiftId, patientId, { handoverNote });
  };

  const updateShiftQuickHandoverNote = async (shiftId: string, note: string) => {
    const shiftIndex = database.shifts.findIndex((s) => s.id === shiftId);
    if (shiftIndex === -1) return;

    const targetShift = database.shifts[shiftIndex];
    const cleanNote = note.trim() || undefined;
    const updatedShifts = [...database.shifts];
    updatedShifts[shiftIndex] = {
      ...targetShift,
      quickHandoverNote: cleanNote,
    };

    await persistDatabase(
      { ...database, shifts: updatedShifts },
      isSupervisorMode ? 'المشرف' : 'الكادر المناوب',
      `تحديث الملخص السريع للتسليم والاستلام للخفارة رقم ${targetShift.number}`
    );
  };

  const deleteShiftPatient = async (shiftId: string, patientId: string) => {
    const shiftIndex = database.shifts.findIndex((s) => s.id === shiftId);
    if (shiftIndex === -1) return;

    const targetShift = database.shifts[shiftIndex];
    const existingPatients = targetShift.patients || [];
    const removed = existingPatients.find((p) => p.id === patientId);

    const updatedPatients = existingPatients.filter((p) => p.id !== patientId);
    const updatedMeds = (targetShift.medications || []).map((med) =>
      med.patientId === patientId ? { ...med, patientId: undefined } : med
    );

    const updatedShifts = [...database.shifts];
    updatedShifts[shiftIndex] = {
      ...targetShift,
      patients: updatedPatients,
      medications: updatedMeds,
    };

    await persistDatabase(
      { ...database, shifts: updatedShifts },
      isSupervisorMode ? 'المشرف' : 'الكادر المناوب',
      `حذف المريض من قائمة الخفارة: ${removed?.name || patientId}`
    );
  };

  const loadSampleMedications = async (shiftId: string) => {
    const shiftIndex = database.shifts.findIndex((s) => s.id === shiftId);
    if (shiftIndex === -1) return;

    const targetShift = database.shifts[shiftIndex];
    const { patients: samplePatients, medications: sampleMeds } = getSampleRCUPatientsAndMedications(
      shiftId,
      getShiftPeriods(targetShift)
    );
    const existingPatients = targetShift.patients || [];
    const mergedPatients = [...existingPatients];
    samplePatients.forEach((sp) => {
      if (!mergedPatients.some((p) => normalizePatientNameKey(p.name) === normalizePatientNameKey(sp.name))) {
        mergedPatients.push(sp);
      }
    });

    const updatedShift: Shift = {
      ...targetShift,
      patients: mergedPatients,
      medications: sampleMeds,
    };

    const updatedShifts = [...database.shifts];
    updatedShifts[shiftIndex] = updatedShift;

    const newDb: AppDatabase = {
      ...database,
      shifts: updatedShifts,
    };

    await persistDatabase(
      newDb,
      'المشرف',
      `تحميل حزمة المرضى والعلاجات النموذجية المعتمدة لـ RCU (${sampleMeds.length} علاجات)`
    );
  };

  // Reset to empty database
  const resetDatabaseToEmpty = async (reason?: string) => {
    const emptyDb: AppDatabase = {
      version: 1,
      lastUpdated: new Date().toISOString(),
      staff: [],
      shifts: [],
      auditLog: [],
      settings: DEFAULT_SETTINGS,
    };

    await persistDatabase(
      emptyDb,
      'المشرف العام',
      reason || 'إعادة ضبط قاعدة البيانات إلى الحالة الفارغة المعتمدة'
    );
    setSelectedShiftId('');
  };

  // Export & Share
  const exportDatabaseJson = () => {
    const jsonStr = JSON.stringify(database, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const dateStr = new Date().toISOString().slice(0, 10);
    link.download = `rcu_shifts_database_${dateStr}.json`;
    link.click();
    URL.revokeObjectURL(url);

    // Reset backup reminder since supervisor just exported backup
    setHasNewChangesSinceBackup(false);
    if (typeof window !== 'undefined') {
      localStorage.setItem('nurseshift_backup_pending', 'false');
    }
  };

  const exportBackupJson = exportDatabaseJson;

  // Format single shift summary cleanly for WhatsApp (strictly 12h ص/م, NO emojis, bullets, stars, or divider lines)
  const formatShiftWhatsAppText = (
    shiftId?: string,
    medOptions?: WhatsAppMedicationsExportOptions
  ): string => {
    const targetId = shiftId || selectedShiftId;
    const shift = database.shifts.find((s) => s.id === targetId) || currentShift;
    if (!shift) return 'لا توجد خفارة محددة للمشاركة';

    const shiftPeriods = getShiftPeriods(shift);
    const firstP = shiftPeriods[0];
    const lastP = shiftPeriods[shiftPeriods.length - 1];
    const shiftStart12 = formatTime12h(shift.startTime || firstP?.startTime || '2:00م');
    const shiftEnd12 = formatTime12h(shift.endTime || lastP?.endTime || '8:00ص');

    const staffMap = new Map(database.staff.map((s) => [s.id, s]));
    const nurseOfficer = shift.handover?.nurseOfficerName && shift.handover.nurseOfficerName !== 'لم يحدد بعد'
      ? shift.handover.nurseOfficerName
      : 'لم يحدد بعد';
    const anesOfficer = shift.handover?.anesOfficerName && shift.handover.anesOfficerName !== 'لم يحدد بعد'
      ? shift.handover.anesOfficerName
      : 'لم يحدد بعد';

    const lines: string[] = [];
    lines.push(`${database.settings.hospitalName} - ${database.settings.departmentName}`);
    lines.push(`جدول الخفارة رقم ${shift.number} (${shiftPeriods.length} فترات)`);
    lines.push(`من ${shift.startDate} (${shiftStart12}) حتى ${shift.endDate} (${shiftEnd12})`);
    lines.push(`الحالة: ${shift.status === 'approved' ? 'معتمدة نهائيا' : 'مسودة'}`);
    lines.push('');
    lines.push(`التسليم والاستلام: ${nurseOfficer} و ${anesOfficer}`);
    lines.push('');
    lines.push(`توزيع الفترات (${shiftPeriods.length} فترات):`);

    shiftPeriods.forEach((p) => {
      const a = shift.assignments.find((item) => item.periodIndex === p.index);
      const { members } = getPeriodStaffMembers(a, staffMap);
      const staffDesc =
        members.length > 0
          ? members.map((m) => `${m.name} (${isNursingRole(m.role) ? 'تمريض' : 'تخدير'})`).join(' + ')
          : 'شاغر';
      const critTag = p.criticalHours > 0 ? ' [فترة حرجة]' : '';
      lines.push(`الفترة ${p.index + 1} (${p.displayTime})${critTag}: ${staffDesc}`);
    });

    if (shift.emergencyExits && shift.emergencyExits.length > 0) {
      lines.push('');
      lines.push('سجل الخروج الطارئ:');
      shift.emergencyExits.forEach((e) => {
        lines.push(`${e.employeeName} (${formatTime12h(e.exitTime)} - ${formatTime12h(e.returnTime)}) البديل: ${e.substituteName}`);
      });
    }

    if (shift.leaves && shift.leaves.length > 0) {
      lines.push('');
      lines.push('المجازون المستبعدون:');
      shift.leaves.forEach((l) => {
        const emp = staffMap.get(l.employeeId)?.name || l.employeeId;
        lines.push(`${emp} (${l.reason})`);
      });
    }

    if (shift.medications && shift.medications.length > 0) {
      lines.push('');
      lines.push('جدول العلاجات والجرعات:');
      lines.push(formatPatientGroupedMedicationsText(shift, staffMap, undefined, medOptions));
    }

    return lines.join('\n');
  };

  // Instant share shift summary straight to WhatsApp group
  const shareShiftSummaryToWhatsApp = async (shiftId?: string): Promise<{ success: boolean; text: string }> => {
    const summaryText = formatShiftWhatsAppText(shiftId);
    const encoded = encodeURIComponent(summaryText);
    const waUrl = `https://api.whatsapp.com/send?text=${encoded}`;

    // Safe navigation via anchor element click (avoids window.open inside iframe)
    try {
      const link = document.createElement('a');
      link.href = waUrl;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch {
      // fallback
    }

    // Also attempt copy to clipboard
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(summaryText);
      }
    } catch {
      // ignore
    }

    return { success: true, text: summaryText };
  };

  // Share to WhatsApp (File via Web Share API or Auto-Download + WhatsApp link)
  const shareToWhatsApp = async (): Promise<{ success: boolean; method: string }> => {
    const jsonStr = JSON.stringify(database, null, 2);
    const dateStr = new Date().toISOString().slice(0, 10);
    const filename = `rcu_shifts_database_${dateStr}.json`;
    const blob = new Blob([jsonStr], { type: 'application/json' });

    // Try native file sharing via Web Share API (supported on mobile browsers)
    try {
      if (typeof navigator !== 'undefined' && navigator.canShare) {
        const file = new File([blob], filename, { type: 'application/json' });
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({
            title: `قاعدة بيانات خفارات ${database.settings.hospitalName}`,
            text: `مرحباً زميلي المشرف، هذه النسخة الاحتياطية المحدثة من قاعدة بيانات وجداول خفارات RCU (${database.staff.length} موظف و ${database.shifts.length} خفارة) مع كافة سجلات العدالة لمتابعة الإشراف.`,
            files: [file],
          });
          setHasNewChangesSinceBackup(false);
          return { success: true, method: 'web_share' };
        }
      }
    } catch (shareErr) {
      console.warn('Native web share not completed or cancelled:', shareErr);
    }

    // Fallback: Trigger download of JSON file + open WhatsApp pre-filled chat
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);

    setHasNewChangesSinceBackup(false);
    if (typeof window !== 'undefined') {
      localStorage.setItem('nurseshift_backup_pending', 'false');
    }

    const message = encodeURIComponent(
      `📋 *بيانات وجداول خفارات RCU (${database.settings.hospitalName})*\n` +
      `أهلاً زميلي المشرف،\n` +
      `أرفق لك ملف النسخة الاحتياطية (${filename}) لقاعدة البيانات الحالية.\n` +
      `✅ يتضمن: ${database.staff.length} كادر طبي و ${database.shifts.length} خفارة مع سجلات العدالة التراكمية وسجلات التسليم والاستلام.\n` +
      `📲 افتح التطبيق على هاتفك واضغط على زر "استيراد البيانات (JSON)" واختر هذا الملف ليظهر لديك كافة الجداول والتوزيع العادل وتستكمل الإشراف بدلاً مني أثناء إجازتي.`
    );
    const waLink = document.createElement('a');
    waLink.href = `https://api.whatsapp.com/send?text=${message}`;
    waLink.target = '_blank';
    waLink.rel = 'noopener noreferrer';
    document.body.appendChild(waLink);
    waLink.click();
    document.body.removeChild(waLink);

    return { success: true, method: 'file_download_and_chat' };
  };

  // Import JSON with validation and fairness recalculation
  const importDatabaseJson = async (content: string | object) => {
    let parsed: AppDatabase;
    if (typeof content === 'string') {
      try {
        parsed = JSON.parse(content);
      } catch {
        throw new Error('ملف JSON غير صالح أو به أخطاء صياغة');
      }
    } else {
      parsed = content as AppDatabase;
    }

    if (!parsed || !Array.isArray(parsed.staff) || !Array.isArray(parsed.shifts)) {
      throw new Error('الملف غير متطابق مع بنية قاعدة بيانات NurseShift (يجب أن يحتوي على الكادر والخفارات)');
    }

    // Recalculate metrics to guarantee cumulative fairness and critical hours integrity
    const updatedStaff = recalculateAllStaffMetrics(parsed.staff, parsed.shifts);
    const validatedDb: AppDatabase = {
      ...parsed,
      staff: updatedStaff,
      lastUpdated: new Date().toISOString(),
      settings: {
        ...DEFAULT_SETTINGS,
        ...(parsed.settings || {}),
      },
      auditLog: [
        {
          id: `audit-${Date.now()}`,
          timestamp: new Date().toISOString(),
          author: isSupervisorMode ? 'المشرف المستلم' : 'المستخدم',
          reason: 'استيراد قاعدة بيانات كاملة من الزميل المشرف لمتابعة الإشراف',
          changesSummary: `استيراد ${updatedStaff.length} موظف و ${parsed.shifts.length} خفارة مع تدقيق سجلات العدالة`,
        },
        ...(parsed.auditLog || []),
      ].slice(0, 500),
    };

    await persistDatabase(
      validatedDb,
      'المشرف المستلم',
      `استيراد قاعدة بيانات كاملة (${updatedStaff.length} موظف و ${parsed.shifts.length} خفارة)`
    );

    if (validatedDb.shifts.length > 0) {
      setSelectedShiftId(validatedDb.shifts[0].id);
    }

    return {
      success: true,
      staffCount: validatedDb.staff.length,
      shiftsCount: validatedDb.shifts.length,
      message: `تم بنجاح استيراد ${validatedDb.staff.length} كادر طبي و ${validatedDb.shifts.length} خفارة مع سجلات العدالة التراكمية. النظام جاهز لمتابعة إشرافك!`,
    };
  };

  const restoreFromBackupJson = async (backupData: AppDatabase) => {
    await importDatabaseJson(backupData);
  };

  // Live Cloud Room Sync
  const pushToCloudRoom = async (roomCode: string) => {
    const cleanCode = roomCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    if (!cleanCode) throw new Error('يرجى إدخال كود غرفة صالح (مثال: RCU-1234)');

    const res = await fetch('/api/sync/push', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        roomCode: cleanCode,
        data: database,
        author: isSupervisorMode ? 'المشرف' : 'المستخدم',
      }),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'فشل رفع البيانات إلى غرفة المزامنة السحابية');
    }

    return {
      success: true,
      message: `تم رفع ومزامنة البيانات بنجاح في الغرفة (${cleanCode}). يمكن لزميلك الآن إدخال نفس الكود على هاتفه لاستلام كافة الجداول وسجلات العدالة فوراً!`,
    };
  };

  const pullFromCloudRoom = async (roomCode: string) => {
    const cleanCode = roomCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    if (!cleanCode) throw new Error('يرجى إدخال كود غرفة صالح');

    const res = await fetch(`/api/sync/pull/${cleanCode}`);
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'كود المزامنة غير موجود أو انتهت صلاحيته');
    }

    const payload = await res.json();
    if (!payload.data) {
      throw new Error('لا توجد بيانات صالحة في هذه الغرفة');
    }

    return await importDatabaseJson(payload.data);
  };

  // Update settings
  const updateSettings = async (newSettings: Partial<AppSettings>) => {
    const updatedSettings = { ...database.settings, ...newSettings };
    const newDb: AppDatabase = {
      ...database,
      settings: updatedSettings,
    };
    await persistDatabase(
      newDb,
      'المشرف',
      `تحديث إعدادات النظام: اسم المستشفى (${updatedSettings.hospitalName}) والقسم (${updatedSettings.departmentName})`
    );
  };

  const currentShift = database.shifts.find((s) => s.id === selectedShiftId) || null;

  return (
    <AppContext.Provider
      value={{
        database,
        isLoading,
        isSaving,
        serverConnected,
        lastLocalSaveTime,
        activeView,
        setActiveView,
        isSupervisorMode,
        setIsSupervisorMode,
        isReadOnlyMode,
        setIsReadOnlyMode,
        hasNewChangesSinceBackup,
        dismissBackupReminder,
        selectedShiftId,
        setSelectedShiftId,
        currentShift,

        addStaffMember,
        updateStaffMember,
        deleteStaffMember,
        loadPresetStaffSquad,
        initializeMonthlyShifts,

        runSmartSchedulerForShift,
        recordLeave,
        cancelLeave,
        recordEmergencyExit,
        resolveEmergencyExit,

        updatePeriodAssignment,
        quickUpdatePeriodAssignment,
        addAndAssignStaffMember,
        updateShiftCustomPeriods,
        updateShiftStartTime,
        applyShiftScheduleMode,
        updateHandover,
        addSingleShift,
        deleteShift,
        approveShiftSchedule,

        addShiftPatient,
        updateShiftPatient,
        updatePatientHandoverNote,
        updateShiftQuickHandoverNote,
        deleteShiftPatient,
        addMedication,
        updateMedication,
        deleteMedication,
        toggleDoseStatus,
        loadSampleMedications,

        supportTeams,
        addSupportTeam,
        toggleSupportUsage,
        deleteSupportTeam,

        staffPairs,
        linkStaffPair,
        unlinkStaffPair,
        syncSupportTeamsFromPairs,

        formatShiftWhatsAppText,
        shareShiftSummaryToWhatsApp,
        resetDatabaseToEmpty,
        updateSettings,
        exportBackupJson,
        exportDatabaseJson,
        shareToWhatsApp,
        importDatabaseJson,
        pushToCloudRoom,
        pullFromCloudRoom,
        restoreFromBackupJson,
        refreshDatabase,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
};
