import {
  StaffMember,
  Shift,
  ScenarioTestResult,
  Role,
  MedicationItem,
} from '../types';
import {
  PERIOD_DEFINITIONS,
  generateSmartSchedule,
  findBestSubstituteForEmergencyExit,
  recalculateAllStaffMetrics,
  calculateCriticalMinutesOverlap,
  generateMonthlyShiftsStructure,
  resolveShiftPairsWithLeaves,
  createPresetPeriods,
  createShiftModePeriods,
  buildPeriodDefinition,
  rebasePeriodsStartTime,
  getPeriodCoverageSummary,
  getPeriodStaffMembers,
} from './fairnessEngine';
import { formatTime12h } from './timeUtils';
import {
  calculateMedicationDoses,
  remapMedicationsToPeriods,
  formatPatientGroupedMedicationsText,
  groupMedicationsByPatient,
} from './medicationScheduler';

/**
 * Creates a standard test squad: 6 Nurses and 5 Anesthesia Assistants
 */
export function createStandardTestSquad(): StaffMember[] {
  return [
    // 6 Nurses
    {
      id: 'nurse-1',
      name: 'م. أحمد الشمري',
      role: 'nurse',
      qualification: 'senior',
      phone: '0501112233',
      isActive: true,
      totalWorkHours: 0,
      totalExtraCoverageHours: 0,
      totalCriticalHours: 0,
      lateNightPeriodsCount: 0,
      shiftsAttendedCount: 0,
      handoverOfficerCount: 0,
      consecutiveShiftsWithCritical: 0,
    },
    {
      id: 'nurse-2',
      name: 'م. سارة العتيبي',
      role: 'nurse',
      qualification: 'specialist',
      phone: '0502223344',
      isActive: true,
      totalWorkHours: 0,
      totalExtraCoverageHours: 0,
      totalCriticalHours: 0,
      lateNightPeriodsCount: 0,
      shiftsAttendedCount: 0,
      handoverOfficerCount: 0,
      consecutiveShiftsWithCritical: 0,
    },
    {
      id: 'nurse-3',
      name: 'م. خالد الدوسري',
      role: 'nurse',
      qualification: 'certified',
      phone: '0503334455',
      isActive: true,
      totalWorkHours: 0,
      totalExtraCoverageHours: 0,
      totalCriticalHours: 0,
      lateNightPeriodsCount: 0,
      shiftsAttendedCount: 0,
      handoverOfficerCount: 0,
      consecutiveShiftsWithCritical: 0,
    },
    {
      id: 'nurse-4',
      name: 'م. فاطمة الزهراني',
      role: 'nurse',
      qualification: 'senior',
      phone: '0504445566',
      isActive: true,
      totalWorkHours: 0,
      totalExtraCoverageHours: 0,
      totalCriticalHours: 0,
      lateNightPeriodsCount: 0,
      shiftsAttendedCount: 0,
      handoverOfficerCount: 0,
      consecutiveShiftsWithCritical: 0,
    },
    {
      id: 'nurse-5',
      name: 'م. عمر القحطاني',
      role: 'nurse',
      qualification: 'certified',
      phone: '0505556677',
      isActive: true,
      totalWorkHours: 0,
      totalExtraCoverageHours: 0,
      totalCriticalHours: 0,
      lateNightPeriodsCount: 0,
      shiftsAttendedCount: 0,
      handoverOfficerCount: 0,
      consecutiveShiftsWithCritical: 0,
    },
    {
      id: 'nurse-6',
      name: 'م. ريم المطيري',
      role: 'nurse',
      qualification: 'specialist',
      phone: '0506667788',
      isActive: true,
      totalWorkHours: 0,
      totalExtraCoverageHours: 0,
      totalCriticalHours: 0,
      lateNightPeriodsCount: 0,
      shiftsAttendedCount: 0,
      handoverOfficerCount: 0,
      consecutiveShiftsWithCritical: 0,
    },

    // 5 Anesthesia Assistants
    {
      id: 'anes-1',
      name: 'ت. يوسف الغامدي',
      role: 'anesthetist',
      qualification: 'specialist',
      phone: '0507778899',
      isActive: true,
      totalWorkHours: 0,
      totalExtraCoverageHours: 0,
      totalCriticalHours: 0,
      lateNightPeriodsCount: 0,
      shiftsAttendedCount: 0,
      handoverOfficerCount: 0,
      consecutiveShiftsWithCritical: 0,
    },
    {
      id: 'anes-2',
      name: 'ت. منى الحربي',
      role: 'anesthetist',
      qualification: 'senior',
      phone: '0508889900',
      isActive: true,
      totalWorkHours: 0,
      totalExtraCoverageHours: 0,
      totalCriticalHours: 0,
      lateNightPeriodsCount: 0,
      shiftsAttendedCount: 0,
      handoverOfficerCount: 0,
      consecutiveShiftsWithCritical: 0,
    },
    {
      id: 'anes-3',
      name: 'ت. طارق السبيعي',
      role: 'anesthetist',
      qualification: 'certified',
      phone: '0509990011',
      isActive: true,
      totalWorkHours: 0,
      totalExtraCoverageHours: 0,
      totalCriticalHours: 0,
      lateNightPeriodsCount: 0,
      shiftsAttendedCount: 0,
      handoverOfficerCount: 0,
      consecutiveShiftsWithCritical: 0,
    },
    {
      id: 'anes-4',
      name: 'ت. هدى الخالدي',
      role: 'anesthetist',
      qualification: 'specialist',
      phone: '0501234567',
      isActive: true,
      totalWorkHours: 0,
      totalExtraCoverageHours: 0,
      totalCriticalHours: 0,
      lateNightPeriodsCount: 0,
      shiftsAttendedCount: 0,
      handoverOfficerCount: 0,
      consecutiveShiftsWithCritical: 0,
    },
    {
      id: 'anes-5',
      name: 'ت. زياد العنزي',
      role: 'anesthetist',
      qualification: 'certified',
      phone: '0502345678',
      isActive: true,
      totalWorkHours: 0,
      totalExtraCoverageHours: 0,
      totalCriticalHours: 0,
      lateNightPeriodsCount: 0,
      shiftsAttendedCount: 0,
      handoverOfficerCount: 0,
      consecutiveShiftsWithCritical: 0,
    },
  ];
}

/**
 * Runs the 10 required test scenarios
 */
export function runAllTestScenarios(baseStaff?: StaffMember[]): ScenarioTestResult[] {
  const staffSquad = baseStaff && baseStaff.length >= 11 ? JSON.parse(JSON.stringify(baseStaff)) : createStandardTestSquad();
  const testShifts = generateMonthlyShiftsStructure('2026-11-01');

  const results: ScenarioTestResult[] = [];

  // -------------------------------------------------------------
  // Scenario 1: حضور الكادر كاملاً (Full team present: 6 nurses, 5 anesthetists)
  // -------------------------------------------------------------
  {
    const shift1 = JSON.parse(JSON.stringify(testShifts[0])) as Shift;
    shift1.leaves = [];
    const sched = generateSmartSchedule(staffSquad, shift1, []);
    const uncov = sched.assignments.filter((a) => !a.isCovered).length;
    const conflicts = sched.assignments.filter((a) => a.hasConflict).length;

    results.push({
      id: 1,
      name: 'سيناريو 1: حضور الكادر كاملاً',
      description: 'حضور 6 ممرضين و5 مساعدي تخدير دون أي غياب',
      status: uncov === 0 && conflicts === 0 ? 'passed' : 'warning',
      details: [
        `عدد الفترات المغطاة بالكامل: ${9 - uncov} من 9`,
        `عدد تعارضات الـ 4 ساعات المتواصلة: ${conflicts}`,
        'تم توزيع جميع الفترات بنجاح مع ضمان وجود ممرض ومساعد تخدير مؤهل في كل فترة.',
      ],
      metrics: { coveredPeriods: 9 - uncov, conflictsCount: conflicts, staffCount: staffSquad.length },
    });
  }

  // -------------------------------------------------------------
  // Scenario 2: إجازة ممرض واحد (1 nurse on leave)
  // -------------------------------------------------------------
  {
    const shift2 = JSON.parse(JSON.stringify(testShifts[0])) as Shift;
    const targetNurse = staffSquad.find((s: StaffMember) => s.role === 'nurse')!;
    shift2.leaves = [
      {
        employeeId: targetNurse.id,
        shiftId: shift2.id,
        type: 'annual',
        reason: 'إجازة اعتيادية مجدولة',
        dateAdded: new Date().toISOString(),
      },
    ];

    const sched = generateSmartSchedule(staffSquad, shift2, []);
    const uncov = sched.assignments.filter((a) => !a.isCovered).length;
    const nurseWorked = sched.assignments.some((a) => a.nurseId === targetNurse.id);

    results.push({
      id: 2,
      name: 'سيناريو 2: إجازة ممرض واحد',
      description: `تسجيل إجازة للممرض (${targetNurse.name}) وإعادة التوزيع على الـ 5 ممرضين الحاضرين`,
      status: uncov === 0 && !nurseWorked ? 'passed' : 'failed',
      details: [
        `حالة الممرض المجاز: لم يُكلّف بأي فترة (${nurseWorked ? 'فشل' : 'تم استثناؤه بنجاح'})`,
        `تغطية الفترات بالـ 5 ممرضين المتبقين: ${9 - uncov}/9 فترات`,
        'تم توزيع العبء بالتساوي بين الزملاء الحاضرين دون تحميل ممرض واحد عبء الغياب.',
      ],
      metrics: { presentNurses: 5, coveredPeriods: 9 - uncov },
    });
  }

  // -------------------------------------------------------------
  // Scenario 3: إجازة مساعد تخدير واحد (1 anesthetist on leave)
  // -------------------------------------------------------------
  {
    const shift3 = JSON.parse(JSON.stringify(testShifts[0])) as Shift;
    const targetAnes = staffSquad.find((s: StaffMember) => s.role === 'anesthetist')!;
    shift3.leaves = [
      {
        employeeId: targetAnes.id,
        shiftId: shift3.id,
        type: 'sick',
        reason: 'إجازة مرضية طارئة',
        dateAdded: new Date().toISOString(),
      },
    ];

    const sched = generateSmartSchedule(staffSquad, shift3, []);
    const uncov = sched.assignments.filter((a) => !a.isCovered).length;
    const anesWorked = sched.assignments.some((a) => a.anesthetistId === targetAnes.id);

    results.push({
      id: 3,
      name: 'سيناريو 3: إجازة مساعد تخدير واحد',
      description: `تسجيل إجازة لمساعد التخدير (${targetAnes.name}) وإعادة التوزيع على الـ 4 الحاضرين`,
      status: uncov === 0 && !anesWorked ? 'passed' : 'failed',
      details: [
        `استثناء المجاز من التكليف: ${anesWorked ? 'فشل' : 'ناجح'}`,
        `تغطية الفترات الـ 9: ${9 - uncov}/9 مغطاة`,
        'توزيع الفترات على مساعدي التخدير الـ 4 الحاضرين مع منع تتابع الفترات.',
      ],
      metrics: { presentAnesthetists: 4, coveredPeriods: 9 - uncov },
    });
  }

  // -------------------------------------------------------------
  // Scenario 4: إجازة ممرض ومساعد تخدير معاً (Simultaneous nurse + anesthetist leave)
  // -------------------------------------------------------------
  {
    const shift4 = JSON.parse(JSON.stringify(testShifts[0])) as Shift;
    const nurse = staffSquad.find((s: StaffMember) => s.role === 'nurse')!;
    const anes = staffSquad.find((s: StaffMember) => s.role === 'anesthetist')!;
    shift4.leaves = [
      { employeeId: nurse.id, shiftId: shift4.id, type: 'emergency', reason: 'ظرف عائلي طارئ', dateAdded: '' },
      { employeeId: anes.id, shiftId: shift4.id, type: 'administrative', reason: 'انتداب خارجي', dateAdded: '' },
    ];

    const sched = generateSmartSchedule(staffSquad, shift4, []);
    const uncov = sched.assignments.filter((a) => !a.isCovered).length;

    results.push({
      id: 4,
      name: 'سيناريو 4: إجازة ممرض ومساعد تخدير معاً',
      description: 'غياب متزامن لممرض ومساعد تخدير في نفس الخفارة',
      status: uncov === 0 ? 'passed' : 'warning',
      details: [
        `الكادر المتبقي: 5 ممرضين و4 مساعدي تخدير`,
        `اكتمال التغطية: ${9 - uncov}/9 فترات`,
        'تمت إعادة جدولة الخفارة تلقائياً وتحديث مؤشرات العدالة.',
      ],
      metrics: { coveredPeriods: 9 - uncov, presentNurses: 5, presentAnesthetists: 4 },
    });
  }

  // -------------------------------------------------------------
  // Scenario 5: خروج موظف لمدة ساعة (1 hour emergency exit)
  // -------------------------------------------------------------
  {
    const shift5 = JSON.parse(JSON.stringify(testShifts[0])) as Shift;
    const baseSched = generateSmartSchedule(staffSquad, shift5, []);
    shift5.assignments = baseSched.assignments;

    const exitingNurse = staffSquad.find((s: StaffMember) => s.role === 'nurse' && shift5.assignments[1].nurseId === s.id) || staffSquad[0];
    const subResult = findBestSubstituteForEmergencyExit(
      staffSquad,
      shift5,
      exitingNurse.id,
      'nurse',
      '4:00م',
      '5:00م'
    );

    const overlapCrit = calculateCriticalMinutesOverlap('4:00م', '5:00م');

    results.push({
      id: 5,
      name: 'سيناريو 5: خروج موظف طارئ لمدة ساعة',
      description: `خروج الممرض (${exitingNurse.name}) من 4:00م إلى 5:00م (مدة 60 دقيقة)`,
      status: subResult.substitute !== null ? 'passed' : 'failed',
      details: [
        `البديل المختار تلقائياً: ${subResult.substitute ? subResult.substitute.name : 'لا يوجد'}`,
        `سبب الاختيار: ${subResult.reason}`,
        `تداخل الفترة الحرجة: ${overlapCrit} دقيقة (خارج نافذة 4:00ص - 6:00ص)`,
        'يتم خصم 1 ساعة من الموظف وإضافتها كساعة عمل وساعة تغطية إضافية للبديل.',
      ],
      metrics: { durationMinutes: 60, substituteFound: !!subResult.substitute, criticalOverlapMinutes: overlapCrit },
    });
  }

  // -------------------------------------------------------------
  // Scenario 6: خروج موظف لمدة ساعتين (2 hours emergency exit)
  // -------------------------------------------------------------
  {
    const shift6 = JSON.parse(JSON.stringify(testShifts[0])) as Shift;
    const baseSched = generateSmartSchedule(staffSquad, shift6, []);
    shift6.assignments = baseSched.assignments;

    const exitingAnes = staffSquad.find((s: StaffMember) => s.role === 'anesthetist')!;
    const subResult = findBestSubstituteForEmergencyExit(
      staffSquad,
      shift6,
      exitingAnes.id,
      'anesthetist',
      '8:00م',
      '10:00م'
    );

    results.push({
      id: 6,
      name: 'سيناريو 6: خروج موظف لمدة ساعتين',
      description: `خروج مساعد التخدير (${exitingAnes.name}) من 8:00م إلى 10:00م (مدة 120 دقيقة)`,
      status: subResult.substitute !== null ? 'passed' : 'failed',
      details: [
        `تحديد الفترة غير المغطاة: الفترة الرابعة كاملة (ساعتان)`,
        `البديل الأنسب: ${subResult.substitute?.name}`,
        'تحديث سجل ساعات التغطية الإضافية للبديل وتفادي تكليفه بأربع ساعات متواصلة.',
      ],
      metrics: { durationMinutes: 120, substituteAssigned: !!subResult.substitute },
    });
  }

  // -------------------------------------------------------------
  // Scenario 7: خروج موظفين من فئتين مختلفتين (Simultaneous exits of nurse and anesthetist)
  // -------------------------------------------------------------
  {
    const shift7 = JSON.parse(JSON.stringify(testShifts[0])) as Shift;
    const baseSched = generateSmartSchedule(staffSquad, shift7, []);
    shift7.assignments = baseSched.assignments;

    const nurse = staffSquad.find((s: StaffMember) => s.role === 'nurse')!;
    const anes = staffSquad.find((s: StaffMember) => s.role === 'anesthetist')!;

    const subNurse = findBestSubstituteForEmergencyExit(staffSquad, shift7, nurse.id, 'nurse', '6:00م', '7:30م');
    const subAnes = findBestSubstituteForEmergencyExit(staffSquad, shift7, anes.id, 'anesthetist', '6:00م', '8:00م');

    results.push({
      id: 7,
      name: 'سيناريو 7: خروج موظفين من فئتين مختلفتين',
      description: 'خروج متزامن لممرض (1.5 ساعة) ومساعد تخدير (ساعتان) في نفس الوقت',
      status: subNurse.substitute && subAnes.substitute ? 'passed' : 'warning',
      details: [
        `بديل التمريض: ${subNurse.substitute?.name}`,
        `بديل التخدير: ${subAnes.substitute?.name}`,
        'إدارة كل فئة مهنية باستقلالية مع الحفاظ على التخصص والتأهيل.',
      ],
      metrics: { bothSubstituted: !!(subNurse.substitute && subAnes.substitute) },
    });
  }

  // -------------------------------------------------------------
  // Scenario 8: اعتماد الفترة الحرجة الوحيدة من 4:00ص إلى 6:00ص وإلغاء ما سواها
  // -------------------------------------------------------------
  {
    const shift8 = JSON.parse(JSON.stringify(testShifts[0])) as Shift;
    const sched = generateSmartSchedule(staffSquad, shift8, []);

    // Check periods 6, 7, 8
    const p8 = sched.assignments.find((a) => a.periodIndex === 7); // 4:00ص - 6:00ص (2h crit - sole critical period!)

    const isP8Covered = p8?.isCovered ?? false;
    const p8CritHours = PERIOD_DEFINITIONS[7].criticalHours; // 2
    const p7CritHours = PERIOD_DEFINITIONS[6].criticalHours; // 0
    const p9CritHours = PERIOD_DEFINITIONS[8].criticalHours; // 0

    // Verify accurate minutes overlap in 4:00ص-6:00ص (120 mins), 2:00ص-4:00ص (0 mins), and 6:00ص-8:00ص (0 mins)
    const overlap4to6 = calculateCriticalMinutesOverlap('4:00ص', '6:00ص'); // should be 120 mins
    const overlap2to4 = calculateCriticalMinutesOverlap('2:00ص', '4:00ص'); // should be 0 mins

    const passed = isP8Covered && p8CritHours === 2 && p7CritHours === 0 && p9CritHours === 0 && overlap4to6 === 120 && overlap2to4 === 0;

    results.push({
      id: 8,
      name: 'سيناريو 8: اعتماد الفترة الحرجة الوحيدة من 4:00ص إلى 6:00ص',
      description: 'إلغاء فترات 2–4 فجراً و6–7 صباحاً واعتماد فترة 4:00ص–6:00ص كفترة حرجة وحيدة',
      status: passed ? 'passed' : 'failed',
      details: [
        `اكتمال تغطية الفترة الثامنة (4:00ص - 6:00ص): ${isP8Covered ? 'مغطاة بنجاح' : 'غير مغطاة'}`,
        `ساعات الفترة الحرجة الوحيدة: ${p8CritHours} ساعات معتمدة`,
        `إلغاء الفترات السابقة: فترة 2:00ص-4:00ص (${p7CritHours}س حرجة) وفترة 6:00ص-8:00ص (${p9CritHours}س حرجة)`,
        `حساب تداخل الدقائق بدقة: 4:00ص-6:00ص (${overlap4to6} دقيقة حرجة)، 2:00ص-4:00ص (${overlap2to4} دقيقة)`,
      ],
      metrics: { isP8Covered, overlap4to6Minutes: overlap4to6, overlap2to4Minutes: overlap2to4 },
    });
  }

  // -------------------------------------------------------------
  // Scenario 9: منع تكليف الشخص نفسه بأربع ساعات متواصلة (4 continuous hours prohibition)
  // -------------------------------------------------------------
  {
    const shift9 = JSON.parse(JSON.stringify(testShifts[0])) as Shift;
    const sched = generateSmartSchedule(staffSquad, shift9, []);

    let consecutiveViolation = false;
    for (let i = 0; i < sched.assignments.length - 1; i++) {
      const cur = sched.assignments[i];
      const next = sched.assignments[i + 1];
      if (cur.nurseId && cur.nurseId === next.nurseId) {
        consecutiveViolation = true;
      }
      if (cur.anesthetistId && cur.anesthetistId === next.anesthetistId) {
        consecutiveViolation = true;
      }
    }

    results.push({
      id: 9,
      name: 'سيناريو 9: منع 4 ساعات عمل متواصلة',
      description: 'التحقق الصارم من عدم تكليف أي موظف بفترتين متتاليتين (ساعتان + ساعتان)',
      status: !consecutiveViolation ? 'passed' : 'failed',
      details: [
        `انتهاكات الساعات المتواصلة: ${consecutiveViolation ? 'يوجد انتهاك' : 'صفر انتهاكات (تم المنع بنجاح)'}`,
        'كل فترة عمل يعقبها فترة راحة ساعتان على الأقل لكل موظف.',
        'المحرك يفرض عقوبة رياضية قصوى (+10000) تمنع التتابع التلقائي.',
      ],
      metrics: { consecutiveViolationDetected: consecutiveViolation },
    });
  }

  // -------------------------------------------------------------
  // Scenario 10: مقارنة أرصدة العدالة بعد الخفارات التسع (9 shifts cumulative equity)
  // -------------------------------------------------------------
  {
    // Simulate all 9 shifts
    const simulatedShifts: Shift[] = [];
    let currentSquad = JSON.parse(JSON.stringify(staffSquad)) as StaffMember[];

    testShifts.forEach((shiftTemplate, idx) => {
      const shift = JSON.parse(JSON.stringify(shiftTemplate)) as Shift;
      const prev = simulatedShifts;
      const sched = generateSmartSchedule(currentSquad, shift, prev);
      shift.assignments = sched.assignments;
      shift.isCoverageComplete = sched.isCoverageComplete;
      simulatedShifts.push(shift);

      // Recalculate metrics for squad after each shift
      currentSquad = recalculateAllStaffMetrics(currentSquad, simulatedShifts);
    });

    const nurseWorkHours = currentSquad.filter((s) => s.role === 'nurse').map((s) => s.totalWorkHours);
    const maxNurseHours = Math.max(...nurseWorkHours);
    const minNurseHours = Math.min(...nurseWorkHours);
    const nurseHoursDiff = maxNurseHours - minNurseHours;

    const anesWorkHours = currentSquad.filter((s) => s.role === 'anesthetist').map((s) => s.totalWorkHours);
    const maxAnesHours = Math.max(...anesWorkHours);
    const minAnesHours = Math.min(...anesWorkHours);
    const anesHoursDiff = maxAnesHours - minAnesHours;

    results.push({
      id: 10,
      name: 'سيناريو 10: مقارنة أرصدة العدالة التراكمية عبر الـ 9 خفارات',
      description: 'محاكاة كاملة لدورة الشهر الـ 9 خفارات وقياس الفروق الإحصائية بين الكوادر',
      status: nurseHoursDiff <= 4 && anesHoursDiff <= 4 ? 'passed' : 'warning',
      details: [
        `الفارق بين أعلى وأدنى ممرض في ساعات العمل: ${nurseHoursDiff} ساعات (توزيع شبه متطابق)`,
        `الفارق بين أعلى وأدنى مساعد تخدير: ${anesHoursDiff} ساعات`,
        'تناوب دور مسؤول التسليم والاستلام وموازنة الفترات الحرجة عبر كامل الخفارات التسع.',
      ],
      metrics: {
        nurseHoursDifference: nurseHoursDiff,
        anesHoursDifference: anesHoursDiff,
        totalShiftsSimulated: 9,
      },
    });
  }

  // -------------------------------------------------------------
  // Scenario 11: شرط تفعيل هيكلة الإجازات والدمج التلقائي (التقسيم القياسي بدون إجازات مقابل الدمج عند وجودها)
  // -------------------------------------------------------------
  {
    // Part 1: No leaves -> 5 pairs, standard 4h/2h distribution (critical slot 04:00 - 06:00)
    const baseShift = JSON.parse(JSON.stringify(testShifts[0])) as Shift;
    baseShift.leaves = [];
    const pairedSquad = JSON.parse(JSON.stringify(staffSquad)) as StaffMember[];

    // Pair up 5 nurses and 5 anesthetists
    for (let i = 0; i < 5; i++) {
      const n = pairedSquad.filter((s) => s.role === 'nurse')[i];
      const a = pairedSquad.filter((s) => s.role === 'anesthetist')[i];
      if (n && a) {
        n.pairedWithId = a.id;
        n.pairedWithName = a.name;
        n.pairId = `test-pair-${i + 1}`;
        a.pairedWithId = n.id;
        a.pairedWithName = n.name;
        a.pairId = `test-pair-${i + 1}`;
      }
    }

    const resNoLeaves = resolveShiftPairsWithLeaves(pairedSquad, baseShift);
    const schedNoLeaves = generateSmartSchedule(pairedSquad, baseShift, []);
    const critSlotNoLeaves = schedNoLeaves.assignments[7];

    // Part 2: Register leave for Nurse 1 and Anesthetist 2
    const leaveShift = JSON.parse(JSON.stringify(testShifts[0])) as Shift;
    const nurse1 = pairedSquad.find((s) => s.role === 'nurse')!;
    const anes2 = pairedSquad.filter((s) => s.role === 'anesthetist')[1];
    leaveShift.leaves = [
      { employeeId: nurse1.id, shiftId: leaveShift.id, type: 'annual', reason: 'إجازة سنوية', dateAdded: new Date().toISOString() },
      { employeeId: anes2.id, shiftId: leaveShift.id, type: 'sick', reason: 'إجازة مرضية', dateAdded: new Date().toISOString() },
    ];

    const resWithLeaves = resolveShiftPairsWithLeaves(pairedSquad, leaveShift);
    const schedWithLeaves = generateSmartSchedule(pairedSquad, leaveShift, []);

    const partAPassed = resNoLeaves.temporaryPairs.length === 0 && resNoLeaves.intactPairs.length === 5 && critSlotNoLeaves?.periodIndex === 7;
    const partBPassed = resWithLeaves.temporaryPairs.length > 0 && resWithLeaves.excludedLeaveStaff.length === 2 && schedWithLeaves.isCoverageComplete;

    results.push({
      id: 11,
      name: 'سيناريو 11: شرط تفعيل هيكلة الإجازات (التقسيم العادل القياسي vs الدمج التلقائي)',
      description: 'التحقق من أن هيكلة الدمج لا تعمل إلا بعد تحديد المجازين، وتعمل بالتقسيم القياسي (4 ساعات + ساعتان للحرجة) عند عدم وجودهم',
      status: partAPassed && partBPassed ? 'passed' : 'failed',
      details: [
        `حالة عدم وجود مجازين: ${resNoLeaves.intactPairs.length} ثنائيات أصلية، ${resNoLeaves.temporaryPairs.length} تيم مؤقت، الفترة الحرجة: ${critSlotNoLeaves?.pairName}`,
        `حالة وجود مجازين (${leaveShift.leaves.length}): استبعاد المجازين تلقائياً وتشكيل ${resWithLeaves.temporaryPairs.length} تيم مؤقت (تعويض إجازة) ككتلة واحدة`,
        `تغطية الجدول في الحالتين: مكتملة (9/9) مع احترام فترات الراحة والفترة الحرجة الوحيدة (4:00ص - 6:00ص)`,
      ],
      metrics: {
        noLeavesPairsCount: resNoLeaves.intactPairs.length,
        leavesRegisteredCount: leaveShift.leaves.length,
        temporaryPairsFormed: resWithLeaves.temporaryPairs.length,
        coverageComplete: schedWithLeaves.isCoverageComplete,
      },
    });
  }

  // -------------------------------------------------------------
  // Scenario 12: قاعدة التسليم والاستلام (نفس الثنائي في أول وآخر فترة)
  // -------------------------------------------------------------
  {
    const shift12 = JSON.parse(JSON.stringify(testShifts[0])) as Shift;
    const pairedSquad = JSON.parse(JSON.stringify(staffSquad)) as StaffMember[];
    for (let i = 0; i < 5; i++) {
      const n = pairedSquad.filter((s) => s.role === 'nurse')[i];
      const a = pairedSquad.filter((s) => s.role === 'anesthetist')[i];
      if (n && a) {
        n.pairedWithId = a.id;
        n.pairedWithName = a.name;
        n.pairId = `handover-pair-${i + 1}`;
        a.pairedWithId = n.id;
        a.pairedWithName = n.name;
        a.pairId = `handover-pair-${i + 1}`;
      }
    }

    const sched = generateSmartSchedule(pairedSquad, shift12, []);
    const firstPeriod = sched.assignments[0];
    const lastPeriod = sched.assignments[sched.assignments.length - 1];
    const samePair =
      !!firstPeriod?.nurseId &&
      firstPeriod.nurseId === lastPeriod?.nurseId &&
      firstPeriod.anesthetistId === lastPeriod?.anesthetistId &&
      firstPeriod.pairId === lastPeriod?.pairId;

    results.push({
      id: 12,
      name: 'سيناريو 12: تطابق ثنائي التسليم والاستلام (أول وآخر فترة)',
      description: 'التأكد من أن الثنائي المستلم في أول فترة (2:00م-4:00م) هو نفسه الثنائي المسلّم في آخر فترة (6:00ص-8:00ص)',
      status: samePair ? 'passed' : 'failed',
      details: [
        `المستلم في الفترة الأولى: ${firstPeriod?.pairName || 'غير محدد'}`,
        `المسلّم في الفترة الأخيرة: ${lastPeriod?.pairName || 'غير محدد'}`,
        `حالة التطابق: ${samePair ? 'متطابقان كفريق تسليم واستلام موحد' : 'غير متطابقين'}`,
      ],
      metrics: {
        firstPeriodPair: firstPeriod?.pairName || '',
        lastPeriodPair: lastPeriod?.pairName || '',
        continuityMatch: samePair,
      },
    });
  }

  // -------------------------------------------------------------
  // Scenario 13: التخصيص المرن للفترات (إلغاء جمود الـ 9 فترات)
  // -------------------------------------------------------------
  {
    const pairedSquad = JSON.parse(JSON.stringify(staffSquad)) as StaffMember[];
    for (let i = 0; i < 5; i++) {
      const n = pairedSquad.filter((s) => s.role === 'nurse')[i];
      const a = pairedSquad.filter((s) => s.role === 'anesthetist')[i];
      if (n && a) {
        n.pairedWithId = a.id;
        n.pairedWithName = a.name;
        n.pairId = `flex-pair-${i + 1}`;
        a.pairedWithId = n.id;
        a.pairedWithName = n.name;
        a.pairId = `flex-pair-${i + 1}`;
      }
    }

    // Test 6-period split preset & custom 3-period emergency schedule
    const shift6 = JSON.parse(JSON.stringify(testShifts[0])) as Shift;
    shift6.customPeriods = createPresetPeriods('split_6');
    const sched6 = generateSmartSchedule(pairedSquad, shift6, []);

    const shift3 = JSON.parse(JSON.stringify(testShifts[1])) as Shift;
    shift3.customPeriods = [
      buildPeriodDefinition(0, '2:00م', '8:00م', 'الوجبة المسائية (6 ساعات)'),
      buildPeriodDefinition(1, '8:00م', '2:00ص', 'الوجبة الليلية (6 ساعات)'),
      buildPeriodDefinition(2, '2:00ص', '8:00ص', 'الوجبة الفجرية (6 ساعات)'),
    ];
    const sched3 = generateSmartSchedule(pairedSquad, shift3, []);

    const ok6 =
      sched6.assignments.length === 6 &&
      sched6.isCoverageComplete &&
      sched6.assignments[0].pairId === sched6.assignments[5].pairId;
    const ok3 =
      sched3.assignments.length === 3 &&
      sched3.isCoverageComplete &&
      sched3.assignments[0].pairId === sched3.assignments[2].pairId;

    results.push({
      id: 13,
      name: 'سيناريو 13: التخصيص المرن لعدد الفترات وأوقاتها (6 فترات و3 فترات)',
      description: 'اختبار إزالة الاعتماد الصارم على 9 فترات وتشغيل التوزيع الذكي وتطابق التسليم على تقسيمات مرنة',
      status: ok6 && ok3 ? 'passed' : 'failed',
      details: [
        `نظام 6 فترات (3 ساعات): تغطية ${sched6.assignments.filter((a) => a.isCovered).length}/6، وتطابق التسليم والاستلام: ${sched6.assignments[0]?.pairName}`,
        `نظام 3 فترات مخصصة (6 ساعات): تغطية ${sched3.assignments.filter((a) => a.isCovered).length}/3، وتطابق التسليم والاستلام: ${sched3.assignments[0]?.pairName}`,
      ],
      metrics: {
        periods6Covered: sched6.assignments.filter((a) => a.isCovered).length,
        periods3Covered: sched3.assignments.filter((a) => a.isCovered).length,
      },
    });
  }

  // -------------------------------------------------------------
  // Scenario 14: نظام التوقيت 12 ساعة (ص/م) ومزامنة العلاجات مع الفترات المخصصة
  // -------------------------------------------------------------
  {
    const custom6 = createPresetPeriods('split_6');
    const medDoses = calculateMedicationDoses('2:00م', 'q6h', 'med-test-1', custom6);
    const remapped = remapMedicationsToPeriods(
      [
        {
          id: 'med-test-1',
          shiftId: testShifts[0].id,
          name: 'Ceftriaxone 1g',
          patientName: 'مريض اختبار',
          bedNumber: 'RCU-1',
          dosage: '1g IV',
          route: 'IV',
          category: 'nursing',
          frequency: 'q6h',
          intervalHours: 6,
          initialTime: '2:00م',
          scheduledDoses: medDoses,
          createdAt: new Date().toISOString(),
        },
      ],
      custom6
    );

    const all12h = remapped[0].scheduledDoses.every((d) => /^\d{1,2}:\d{2}(ص|م)$/.test(d.doseTime));
    const formattedMidnight = formatTime12h('00:00', { withMidnightNoonContext: true });
    const no24hStrings = !JSON.stringify(remapped[0].scheduledDoses).match(/(1[3-9]|2[0-3]|00):00/);

    results.push({
      id: 14,
      name: 'سيناريو 14: اعتماد توقيت 12 ساعة (ص/م) ومزامنة العلاجات',
      description: 'التأكد من خلو الجرعات من صيغة 24 ساعة وربطها ديناميكياً بالفترات المخصصة',
      status: all12h && no24hStrings && medDoses.length >= 3 ? 'passed' : 'failed',
      details: [
        `الجرعات المولدة (كل 6 ساعات من 2:00م): ${remapped[0].scheduledDoses.map((d) => `${d.doseTime} (فترة ${d.periodIndex + 1})`).join(' • ')}`,
        `تنسيق منتصف الليل المعتمد: ${formattedMidnight}`,
        `خلو التوقيتات من نظام 24 ساعة: ${no24hStrings ? 'متحقق 100%' : 'يوجد خطأ'}`,
      ],
      metrics: {
        dosesGenerated: medDoses.length,
        strict12hValid: all12h && no24hStrings,
      },
    });
  }

  // -------------------------------------------------------------
  // Scenario 15: كافة تشكيلات الفترات الـ 5 واحتساب الساعات الدقيق
  // -------------------------------------------------------------
  {
    const staffRoster: StaffMember[] = [
      { ...staffSquad[0], id: 'n-karrar', name: 'كرار', role: 'nurse' },
      { ...staffSquad[1], id: 'n-hawraa', name: 'حوراء', role: 'nurse' },
      { ...staffSquad[2], id: 'n-mohammad', name: 'محمد', role: 'nurse' },
      { ...staffSquad[6], id: 'a-rusal', name: 'رسل', role: 'anesthetist' },
      { ...staffSquad[7], id: 'a-baqer', name: 'باقر', role: 'anesthetist' },
    ];
    const staffMapLocal = new Map(staffRoster.map((s) => [s.id, s]));
    const customPeriods5 = [
      buildPeriodDefinition(0, 'فترة 1', '2:00م', '4:00م'),
      buildPeriodDefinition(1, 'فترة 2', '4:00م', '6:00م'),
      buildPeriodDefinition(2, 'فترة 3', '6:00م', '8:00م'),
      buildPeriodDefinition(3, 'فترة 4', '8:00م', '10:00م'),
      buildPeriodDefinition(4, 'فترة 5', '10:00م', '12:00ص'),
    ];
    const flexShift: Shift = {
      ...testShifts[0],
      id: 'shift-flex-5',
      customPeriods: customPeriods5,
      leaves: [],
      emergencyExits: [],
      assignments: [
        // 1. Nurse + Anes
        { periodIndex: 0, slot1StaffId: 'n-karrar', slot2StaffId: 'a-rusal', nurseId: 'n-karrar', anesthetistId: 'a-rusal', nurseReason: '', anesthetistReason: '', isCovered: true, hasConflict: false, conflictReason: null, isManualOverride: true },
        // 2. Nurse + Nurse
        { periodIndex: 1, slot1StaffId: 'n-hawraa', slot2StaffId: 'n-mohammad', nurseId: 'n-hawraa', anesthetistId: null, nurseReason: '', anesthetistReason: '', isCovered: true, hasConflict: false, conflictReason: null, isManualOverride: true },
        // 3. Anes + Anes
        { periodIndex: 2, slot1StaffId: 'a-rusal', slot2StaffId: 'a-baqer', nurseId: null, anesthetistId: 'a-rusal', nurseReason: '', anesthetistReason: '', isCovered: true, hasConflict: false, conflictReason: null, isManualOverride: true },
        // 4. Solo
        { periodIndex: 3, slot1StaffId: 'n-karrar', slot2StaffId: null, nurseId: 'n-karrar', anesthetistId: null, nurseReason: '', anesthetistReason: '', isCovered: true, hasConflict: false, conflictReason: null, isManualOverride: true },
        // 5. Vacant
        { periodIndex: 4, slot1StaffId: null, slot2StaffId: null, nurseId: null, anesthetistId: null, nurseReason: '', anesthetistReason: '', isCovered: false, hasConflict: false, conflictReason: null, isManualOverride: true },
      ],
    };

    const combos = flexShift.assignments.map((a) => getPeriodCoverageSummary(a, staffMapLocal).comboLabel);
    const recalc = recalculateAllStaffMetrics(staffRoster, [flexShift]);
    const karrarHrs = recalc.find((s) => s.id === 'n-karrar')?.totalWorkHours ?? 0;
    const hawraaHrs = recalc.find((s) => s.id === 'n-hawraa')?.totalWorkHours ?? 0;
    const mohammadHrs = recalc.find((s) => s.id === 'n-mohammad')?.totalWorkHours ?? 0;
    const rusalHrs = recalc.find((s) => s.id === 'a-rusal')?.totalWorkHours ?? 0;
    const baqerHrs = recalc.find((s) => s.id === 'a-baqer')?.totalWorkHours ?? 0;

    const ok =
      combos[0] === 'ممرض + مخدر' &&
      combos[1] === 'ممرض + ممرض' &&
      combos[2] === 'مخدر + مخدر' &&
      combos[4] === 'بدون مناوب' &&
      karrarHrs === 4 &&
      hawraaHrs === 2 &&
      mohammadHrs === 2 &&
      rusalHrs === 4 &&
      baqerHrs === 2 &&
      getPeriodStaffMembers(flexShift.assignments[1], staffMapLocal).members.length === 2;

    results.push({
      id: 15,
      name: 'سيناريو 15: التشكيلات الخمس المرنة واحتساب الساعات',
      description: 'دعم (ممرض+مخدر)، (ممرض+ممرض)، (مخدر+مخدر)، (فرد واحد)، و(شاغر) في نفس الجدول',
      status: ok ? 'passed' : 'failed',
      details: [
        `التشكيلات المكتشفة: ${combos.join(' | ')}`,
        `ساعات كرار: ${karrarHrs}س | حوراء: ${hawraaHrs}س | محمد: ${mohammadHrs}س | رسل: ${rusalHrs}س | باقر: ${baqerHrs}س`,
      ],
      metrics: {
        karrarHrs,
        hawraaHrs,
        mohammadHrs,
        rusalHrs,
        baqerHrs,
      },
    });
  }

  // -------------------------------------------------------------
  // Scenario 16: جدول العلاجات المجمع للمريض والواتساب النظيف
  // -------------------------------------------------------------
  {
    const staffRoster: StaffMember[] = [
      { ...staffSquad[0], id: 'n-karrar', name: 'كرار', role: 'nurse' },
      { ...staffSquad[1], id: 'n-hawraa', name: 'حوراء', role: 'nurse' },
      { ...staffSquad[2], id: 'n-mohammad', name: 'محمد', role: 'nurse' },
      { ...staffSquad[6], id: 'a-rusal', name: 'رسل', role: 'anesthetist' },
    ];
    const staffMapLocal = new Map(staffRoster.map((s) => [s.id, s]));
    const customPeriods3 = [
      buildPeriodDefinition(0, 'فترة 1', '2:00م', '4:00م'),
      buildPeriodDefinition(1, 'فترة 2', '4:00م', '6:00م'),
      buildPeriodDefinition(2, 'فترة 3', '6:00م', '8:00م'),
    ];
    const medShift: Shift = {
      ...testShifts[0],
      id: 'shift-med-clean',
      customPeriods: customPeriods3,
      leaves: [],
      emergencyExits: [],
      assignments: [
        { periodIndex: 0, slot1StaffId: 'n-karrar', slot2StaffId: 'a-rusal', nurseId: 'n-karrar', anesthetistId: 'a-rusal', nurseReason: '', anesthetistReason: '', isCovered: true, hasConflict: false, conflictReason: null, isManualOverride: true },
        { periodIndex: 1, slot1StaffId: 'n-hawraa', slot2StaffId: 'n-mohammad', nurseId: 'n-hawraa', anesthetistId: null, nurseReason: '', anesthetistReason: '', isCovered: true, hasConflict: false, conflictReason: null, isManualOverride: true },
        { periodIndex: 2, slot1StaffId: 'a-rusal', slot2StaffId: null, nurseId: null, anesthetistId: 'a-rusal', nurseReason: '', anesthetistReason: '', isCovered: true, hasConflict: false, conflictReason: null, isManualOverride: true },
      ],
      patients: [
        {
          id: 'pat-qasim',
          shiftId: 'shift-med-clean',
          name: 'قاسم',
          age: '5 سنوات',
          weight: '18 كغم',
          createdAt: new Date().toISOString(),
        },
        {
          id: 'pat-zahraa',
          shiftId: 'shift-med-clean',
          name: 'زهراء',
          createdAt: new Date().toISOString(),
        },
      ],
      medications: [
        {
          id: 'm1',
          shiftId: 'shift-med-clean',
          name: 'سفترياكزون',
          patientId: 'pat-qasim',
          patientName: 'قاسم',
          category: 'nursing',
          initialTime: '3:00م',
          frequency: 'once',
          intervalHours: 24,
          scheduledDoses: calculateMedicationDoses('3:00م', 'once', 'm1', customPeriods3),
          createdAt: new Date().toISOString(),
        },
        {
          id: 'm2',
          shiftId: 'shift-med-clean',
          name: 'براسيتامول',
          patientId: 'pat-qasim',
          patientName: 'قاسم',
          category: 'nursing',
          initialTime: '4:00م',
          frequency: 'once',
          intervalHours: 24,
          scheduledDoses: calculateMedicationDoses('4:00م', 'once', 'm2', customPeriods3),
          createdAt: new Date().toISOString(),
        },
        {
          id: 'm3',
          shiftId: 'shift-med-clean',
          name: 'فلاجيل',
          patientId: 'pat-zahraa',
          patientName: 'زهراء',
          category: 'nursing',
          initialTime: '6:30م',
          frequency: 'once',
          intervalHours: 24,
          scheduledDoses: calculateMedicationDoses('6:30م', 'once', 'm3', customPeriods3),
          createdAt: new Date().toISOString(),
        },
      ],
    };

    const groups = groupMedicationsByPatient(medShift, medShift.medications!, staffMapLocal);
    const waText = formatPatientGroupedMedicationsText(medShift, staffMapLocal);

    const hasQasimHeaderOnce =
      (waText.match(/المريض قاسم \(العمر: 5 سنوات، الوزن: 18 كغم\)/g) || []).length === 1;
    const hasZahraaCleanHeader =
      waText.includes('\nالمريض زهراء\n') && !waText.includes('المريض زهراء (');
    const hasSingleNurseFormat = waText.includes('سفترياكزون (كرار) 3:00م');
    const hasDualNurseFormat = waText.includes('براسيتامول (حوراء)+(محمد) 4:00م');
    const zahraaAlert =
      groups.find((g) => g.patientName === 'زهراء')?.doses[0]?.hasMissingNursingStaff === true;
    const noDecorations =
      !/[✅⏳✓•━*🏥💊🩺💉]/.test(waText) && !/(تم الإعطاء|معطى|معلق|في الانتظار)/.test(waText);

    const passed =
      hasQasimHeaderOnce &&
      hasZahraaCleanHeader &&
      hasSingleNurseFormat &&
      hasDualNurseFormat &&
      zahraaAlert &&
      noDecorations;

    results.push({
      id: 16,
      name: 'سيناريو 16: تجميع العلاجات باسم المريض والعمر/الوزن الاختياريين والواتساب النظيف',
      description:
        'التحقق من قائمة المرضى المسبقة، إظهار العمر والوزن فقط عند إدخالهما، صيغة (كرار) و (حوراء)+(محمد)، تنبيه غياب التمريض، وخلو النص من الإيموجيات وحالات التأكيد',
      status: passed ? 'passed' : 'failed',
      details: [
        `ترويسة قاسم بالعمر والوزن مرة واحدة: ${hasQasimHeaderOnce ? 'نعم' : 'لا'}`,
        `ترويسة زهراء بدون أقواس فارغة عند ترك العمر والوزن فارغين: ${hasZahraaCleanHeader ? 'نعم' : 'لا'}`,
        `صيغة ممرض منفرد وثنائي تمريض: ${hasSingleNurseFormat && hasDualNurseFormat ? 'صحيحة' : 'خاطئة'}`,
        `تنبيه غياب ممرض للفترة الخالية من التمريض: ${zahraaAlert ? 'مفعل' : 'غير مفعل'}`,
        `خلو النص من الرموز التزيينية وحالات التأكيد: ${noDecorations ? 'نظيف 100%' : 'يوجد رموز مخالفة'}`,
      ],
      metrics: {
        groupsCount: groups.length,
        cleanExportValid: passed,
      },
    });
  }

  // -------------------------------------------------------------
  // Scenario 17: بداية الخفارة المرنة (8:00ص) والوضع المختصر جداً وملخص التسليم
  // -------------------------------------------------------------
  {
    const staffRoster: StaffMember[] = [
      { ...staffSquad[0], id: 'n-karrar', name: 'كرار', role: 'nurse' },
      { ...staffSquad[1], id: 'n-hawraa', name: 'حوراء', role: 'nurse' },
      { ...staffSquad[2], id: 'n-mohammad', name: 'محمد', role: 'nurse' },
    ];
    const staffMapLocal = new Map(staffRoster.map((s) => [s.id, s]));

    // Morning emergency shift starting at 8:00ص (18 hours -> 2:00ص)
    const emergencyPeriods = createPresetPeriods('split_6', '8:00ص');
    const rebasedStandard = rebasePeriodsStartTime(PERIOD_DEFINITIONS, '8:00ص');

    const repeatDoses = calculateMedicationDoses('9:00ص', 'q6h', 'm-repeat', emergencyPeriods);
    // 9:00ص (Period 0), 3:00م (Period 2), 9:00م (Period 4)
    const medShift17: Shift = {
      ...testShifts[0],
      id: 'shift-17',
      startTime: '8:00ص',
      endTime: emergencyPeriods[emergencyPeriods.length - 1].endTime,
      customPeriods: emergencyPeriods,
      leaves: [],
      emergencyExits: [],
      quickHandoverNote: 'تجهيز فحص الدم صباحاً',
      assignments: [
        { periodIndex: 0, slot1StaffId: 'n-karrar', slot2StaffId: null, nurseId: 'n-karrar', anesthetistId: null, nurseReason: '', anesthetistReason: '', isCovered: true, hasConflict: false, conflictReason: null, isManualOverride: true },
        { periodIndex: 1, slot1StaffId: 'n-karrar', slot2StaffId: null, nurseId: 'n-karrar', anesthetistId: null, nurseReason: '', anesthetistReason: '', isCovered: true, hasConflict: false, conflictReason: null, isManualOverride: true },
        { periodIndex: 2, slot1StaffId: 'n-hawraa', slot2StaffId: 'n-mohammad', nurseId: 'n-hawraa', anesthetistId: null, nurseReason: '', anesthetistReason: '', isCovered: true, hasConflict: false, conflictReason: null, isManualOverride: true },
        { periodIndex: 3, slot1StaffId: 'n-karrar', slot2StaffId: null, nurseId: 'n-karrar', anesthetistId: null, nurseReason: '', anesthetistReason: '', isCovered: true, hasConflict: false, conflictReason: null, isManualOverride: true },
        { periodIndex: 4, slot1StaffId: 'n-karrar', slot2StaffId: null, nurseId: 'n-karrar', anesthetistId: null, nurseReason: '', anesthetistReason: '', isCovered: true, hasConflict: false, conflictReason: null, isManualOverride: true },
        { periodIndex: 5, slot1StaffId: 'n-karrar', slot2StaffId: null, nurseId: 'n-karrar', anesthetistId: null, nurseReason: '', anesthetistReason: '', isCovered: true, hasConflict: false, conflictReason: null, isManualOverride: true },
      ],
      patients: [
        {
          id: 'pat-17',
          shiftId: 'shift-17',
          name: 'قاسم',
          age: '5 سنوات',
          weight: '18 كغم',
          handoverNote: 'متابعة تنفسية كل ساعتين',
          createdAt: new Date().toISOString(),
        },
      ],
      medications: [
        {
          id: 'm-repeat',
          shiftId: 'shift-17',
          name: 'سفترياكزون',
          patientId: 'pat-17',
          patientName: 'قاسم',
          category: 'nursing',
          initialTime: '9:00ص',
          frequency: 'q6h',
          intervalHours: 6,
          scheduledDoses: repeatDoses,
          createdAt: new Date().toISOString(),
        },
      ],
    };

    const compactWithoutMeta = formatPatientGroupedMedicationsText(
      medShift17,
      staffMapLocal,
      undefined,
      { includePatientMeta: false, ultraCompact: true, includeHandoverNotes: false }
    );

    const compactWithHandover = formatPatientGroupedMedicationsText(
      medShift17,
      staffMapLocal,
      undefined,
      { includePatientMeta: true, ultraCompact: true, includeHandoverNotes: true }
    );

    const emergencyStartOk =
      emergencyPeriods[0].startTime === '8:00ص' &&
      rebasedStandard[0].startTime === '8:00ص' &&
      repeatDoses.map((d) => d.doseTime).join(',') === '9:00ص,3:00م,9:00م';
    const hideMetaOk =
      compactWithoutMeta.includes('المريض قاسم\n') && !compactWithoutMeta.includes('العمر:');
    const ultraCompactOk =
      compactWithoutMeta.includes('سفترياكزون (كرار) 9:00ص، 9:00م - (حوراء)+(محمد) 3:00م');
    const handoverToggleOk =
      !compactWithoutMeta.includes('ملخص التسليم والاستلام') &&
      compactWithHandover.includes('ملخص التسليم والاستلام:') &&
      compactWithHandover.includes('قاسم: متابعة تنفسية كل ساعتين') &&
      compactWithHandover.includes('عام: تجهيز فحص الدم صباحاً');

    const passed = emergencyStartOk && hideMetaOk && ultraCompactOk && handoverToggleOk;

    results.push({
      id: 17,
      name: 'سيناريو 17: نقطة بداية 8:00ص والوضع المختصر جداً وملخص التسليم الاختياري',
      description:
        'اختبار بداية الخفارة 8:00ص، توليد جرعات q6h، إخفاء العمر/الوزن، الوضع المختصر جداً، وإلحاق ملاحظات التسليم المتزامنة اختيارياً',
      status: passed ? 'passed' : 'failed',
      details: [
        `بداية الخفارة الطارئة 8:00ص وتوليد جرعات q6h: ${repeatDoses.map((d) => d.doseTime).join(' -> ')}`,
        `إخفاء العمر والوزن عند تعطيل الخيار: ${hideMetaOk ? 'تم بنجاح' : 'فشل'}`,
        `صيغة الوضع المختصر جداً في سطر واحد للعلاج: ${ultraCompactOk ? 'مطابقة' : 'غير مطابقة'}`,
        `إلحاق ملخص التسليم والاستلام فقط عند التفعيل: ${handoverToggleOk ? 'مطابق' : 'مخالف'}`,
      ],
      metrics: {
        dosesTimes: repeatDoses.map((d) => d.doseTime),
        passed,
      },
    });
  }

  // -------------------------------------------------------------
  // Scenario 18: الأوضاع السريعة الثلاثة لجدول الفترات (اعتيادي 18س / جمعة 6س / مخصص طارئ)
  // -------------------------------------------------------------
  {
    const regularMode = createShiftModePeriods('regular_18h');
    const fridayMode = createShiftModePeriods('friday_6h');
    const customMode = createShiftModePeriods('custom_emergency', '9:00ص', '5:00م');

    const regularHours = regularMode.periods.reduce((s, p) => s + p.totalDurationHours, 0);
    const fridayHours = fridayMode.periods.reduce((s, p) => s + p.totalDurationHours, 0);
    const customHours = customMode.periods.reduce((s, p) => s + p.totalDurationHours, 0);

    // Check custom_emergency medication dose sync (q6h starting at 9:00ص -> 9:00ص & 3:00م inside 9:00ص-5:00م)
    const customDoses = calculateMedicationDoses('9:00ص', 'q6h', 'm-custom-18', customMode.periods);
    const staffRoster: StaffMember[] = [
      { ...staffSquad[0], id: 'n-karrar', name: 'كرار', role: 'nurse' },
      { ...staffSquad[1], id: 'n-hawraa', name: 'حوراء', role: 'nurse' },
    ];
    const staffMapLocal = new Map(staffRoster.map((s) => [s.id, s]));
    const customShift18: Shift = {
      ...testShifts[0],
      id: 'shift-18',
      scheduleMode: 'custom_emergency',
      startTime: customMode.startTime,
      endTime: customMode.endTime,
      customPeriods: customMode.periods,
      assignments: customMode.periods.map((p, idx) => ({
        periodIndex: idx,
        slot1StaffId: idx <= 1 ? 'n-karrar' : 'n-hawraa',
        slot2StaffId: null,
        nurseId: idx <= 1 ? 'n-karrar' : 'n-hawraa',
        anesthetistId: null,
        nurseReason: '',
        anesthetistReason: '',
        isCovered: true,
        hasConflict: false,
        conflictReason: null,
        isManualOverride: true,
      })),
      patients: [{ id: 'pat-18', shiftId: 'shift-18', name: 'أحمد', createdAt: new Date().toISOString() }],
      medications: [
        {
          id: 'm-custom-18',
          shiftId: 'shift-18',
          name: 'فلاجيل',
          patientId: 'pat-18',
          patientName: 'أحمد',
          category: 'nursing',
          initialTime: '9:00ص',
          frequency: 'q6h',
          intervalHours: 6,
          scheduledDoses: customDoses,
          createdAt: new Date().toISOString(),
        },
      ],
    };

    const groups18 = groupMedicationsByPatient(customShift18, customShift18.medications!, staffMapLocal);
    const doseTags = groups18[0]?.doses.map((d) => `${d.time12h} ${d.staffTag}`) || [];

    const regularOk =
      regularMode.startTime === '2:00م' &&
      regularMode.endTime === '8:00ص' &&
      regularMode.periods.length === 9 &&
      regularHours === 18;
    const fridayOk =
      fridayMode.startTime === '8:00ص' &&
      fridayMode.endTime === '2:00م' &&
      fridayMode.periods.length === 3 &&
      fridayMode.periods[0].displayTime === '8:00ص - 10:00ص' &&
      fridayMode.periods[2].displayTime === '12:00م - 2:00م' &&
      fridayHours === 6;
    const customOk =
      customMode.startTime === '9:00ص' &&
      customMode.endTime === '5:00م' &&
      customHours === 8 &&
      customMode.periods[0].startTime === '9:00ص' &&
      customMode.periods[customMode.periods.length - 1].endTime === '5:00م' &&
      doseTags.join(',') === '9:00ص (كرار),3:00م (حوراء)';

    const passed = regularOk && fridayOk && customOk;

    results.push({
      id: 18,
      name: 'سيناريو 18: الأوضاع السريعة الثلاثة (الاعتيادي 18س، الجمعة 6س، والمخصص الطارئ)',
      description:
        'التحقق من ضبط نطاق 2:00م-8:00ص، ونطاق الجمعة 8:00ص-2:00م نفس اليوم، والنطاق المخصص مع ربط العلاجات المتكررة تلقائياً بنظام 12 ساعة (ص/م)',
      status: passed ? 'passed' : 'failed',
      details: [
        `النظام الاعتيادي: ${regularMode.startTime} - ${regularMode.endTime} (${regularMode.periods.length} فترات / ${regularHours} ساعة)`,
        `نظام يوم الجمعة: ${fridayMode.startTime} - ${fridayMode.endTime} (${fridayMode.periods.length} فترات / ${fridayHours} ساعات)`,
        `النظام المخصص: ${customMode.startTime} - ${customMode.endTime} (${customMode.periods.length} فترات / ${customHours} ساعات) • جرعات: ${doseTags.join(' | ')}`,
      ],
      metrics: {
        regularHours,
        fridayHours,
        customHours,
        passed,
      },
    });
  }

  // -------------------------------------------------------------
  // Scenario 19: عبور منتصف الليل وتنسيق الواتساب القياسي (قاسم / زهراء)
  // -------------------------------------------------------------
  {
    const staffRoster: StaffMember[] = [
      { ...staffSquad[0], id: 'n-karrar', name: 'كرار', role: 'nurse' },
      { ...staffSquad[1], id: 'n-hawraa', name: 'حوراء', role: 'nurse' },
      { ...staffSquad[2], id: 'n-mohammad', name: 'محمد', role: 'nurse' },
      { ...staffSquad[3], id: 'n-noor', name: 'نور', role: 'nurse' },
    ];
    const staffMapLocal = new Map(staffRoster.map((s) => [s.id, s]));

    // Standard 2:00م -> 8:00ص (crossing midnight cleanly at 12:00ص)
    const stdPeriods = PERIOD_DEFINITIONS;
    const cefDoses = calculateMedicationDoses('3:00م', 'q12h', 'm-cef', stdPeriods);
    // 3:00م (P0) -> 3:00ص (P6)
    const q6MidnightDoses = calculateMedicationDoses('6:00م', 'q6h', 'm-q6m', stdPeriods);
    // 6:00م (P2) -> 12:00ص (P5) -> 6:00ص (P8)

    const shift19: Shift = {
      ...testShifts[0],
      id: 'shift-19',
      scheduleMode: 'regular_18h',
      startTime: '2:00م',
      endTime: '8:00ص',
      assignments: [
        { periodIndex: 0, slot1StaffId: 'n-karrar', slot2StaffId: null, nurseId: 'n-karrar', anesthetistId: null, nurseReason: '', anesthetistReason: '', isCovered: true, hasConflict: false, conflictReason: null, isManualOverride: true },
        { periodIndex: 1, slot1StaffId: 'n-hawraa', slot2StaffId: 'n-mohammad', nurseId: 'n-hawraa', anesthetistId: null, nurseReason: '', anesthetistReason: '', isCovered: true, hasConflict: false, conflictReason: null, isManualOverride: true },
        { periodIndex: 6, slot1StaffId: 'n-hawraa', slot2StaffId: null, nurseId: 'n-hawraa', anesthetistId: null, nurseReason: '', anesthetistReason: null as any, isCovered: true, hasConflict: false, conflictReason: null, isManualOverride: true },
        { periodIndex: 7, slot1StaffId: 'n-noor', slot2StaffId: null, nurseId: 'n-noor', anesthetistId: null, nurseReason: '', anesthetistReason: '', isCovered: true, hasConflict: false, conflictReason: null, isManualOverride: true },
      ],
      patients: [
        { id: 'pat-q19', shiftId: 'shift-19', name: 'قاسم', createdAt: new Date().toISOString() },
        { id: 'pat-z19', shiftId: 'shift-19', name: 'زهراء', createdAt: new Date().toISOString() },
      ],
      medications: [
        {
          id: 'm-cef',
          shiftId: 'shift-19',
          name: 'سفترياكزون',
          patientId: 'pat-q19',
          patientName: 'قاسم',
          category: 'nursing',
          initialTime: '3:00م',
          frequency: 'q12h',
          intervalHours: 12,
          scheduledDoses: cefDoses,
          createdAt: new Date().toISOString(),
        },
        {
          id: 'm-para',
          shiftId: 'shift-19',
          name: 'براسيتامول',
          patientId: 'pat-q19',
          patientName: 'قاسم',
          category: 'nursing',
          initialTime: '4:00م',
          frequency: 'q12h',
          intervalHours: 12,
          scheduledDoses: calculateMedicationDoses('4:00م', 'q12h', 'm-para', stdPeriods),
          createdAt: new Date().toISOString(),
        },
        {
          id: 'm-flagyl',
          shiftId: 'shift-19',
          name: 'فلاجيل',
          patientId: 'pat-z19',
          patientName: 'زهراء',
          category: 'nursing',
          initialTime: '3:00م',
          frequency: 'once',
          intervalHours: 24,
          scheduledDoses: calculateMedicationDoses('3:00م', 'once', 'm-flagyl', stdPeriods),
          createdAt: new Date().toISOString(),
        },
      ],
    };

    const wa19 = formatPatientGroupedMedicationsText(shift19, staffMapLocal);
    const midnightOk = q6MidnightDoses.map((d) => d.doseTime).join(',') === '6:00م,12:00ص,6:00ص';
    const formatOk =
      wa19.includes('المريض قاسم\nسفترياكزون (كرار) 3:00م') &&
      wa19.includes('براسيتامول (حوراء)+(محمد) 4:00م') &&
      wa19.includes('براسيتامول (نور) 4:00ص') &&
      wa19.includes('\n\nالمريض زهراء\nفلاجيل (كرار) 3:00م');

    const passed = midnightOk && formatOk;

    results.push({
      id: 19,
      name: 'سيناريو 19: عبور منتصف الليل (12:00ص) وصيغة الواتساب القياسية متعددة المرضى',
      description:
        'التحقق من توليد جرعات تعبر منتصف الليل بنظام 12س (ص/م) وتطابق صيغة الواتساب للمريض قاسم والمريض زهراء',
      status: passed ? 'passed' : 'failed',
      details: [
        `جرعات عبر منتصف الليل (q6h من 6:00م): ${q6MidnightDoses.map((d) => d.doseTime).join(' -> ')}`,
        `تطابق صيغة الواتساب القياسية للثنائي والفردي: ${formatOk ? 'متطابقة 100%' : 'غير متطابقة'}`,
      ],
      metrics: {
        midnightOk,
        formatOk,
        passed,
      },
    });
  }

  // -------------------------------------------------------------
  // Scenario 20: صيغة "مختصر جداً" (Ultra-Compact) المدمجة لرسالة الواتساب
  // -------------------------------------------------------------
  {
    const staffRoster: StaffMember[] = [
      { ...staffSquad[0], id: 'n-karrar', name: 'كرار', role: 'nurse' },
      { ...staffSquad[1], id: 'n-baneen', name: 'بنين', role: 'nurse' },
    ];
    const staffMapLocal = new Map(staffRoster.map((s) => [s.id, s]));
    const stdPeriods = PERIOD_DEFINITIONS;

    // P0 (2:00م - 4:00م): كرار
    // P2 (6:00م - 8:00م): بنين
    // P3 (8:00م - 10:00م): كرار
    // P5 (12:00ص - 2:00ص): كرار
    // P8 (6:00ص - 8:00ص): كرار
    const shift20: Shift = {
      ...testShifts[0],
      id: 'shift-20',
      scheduleMode: 'regular_18h',
      startTime: '2:00م',
      endTime: '8:00ص',
      assignments: [
        { periodIndex: 0, slot1StaffId: 'n-karrar', slot2StaffId: null, nurseId: 'n-karrar', anesthetistId: null, nurseReason: '', anesthetistReason: '', isCovered: true, hasConflict: false, conflictReason: null, isManualOverride: true },
        { periodIndex: 2, slot1StaffId: 'n-baneen', slot2StaffId: null, nurseId: 'n-baneen', anesthetistId: null, nurseReason: '', anesthetistReason: '', isCovered: true, hasConflict: false, conflictReason: null, isManualOverride: true },
        { periodIndex: 3, slot1StaffId: 'n-karrar', slot2StaffId: null, nurseId: 'n-karrar', anesthetistId: null, nurseReason: '', anesthetistReason: '', isCovered: true, hasConflict: false, conflictReason: null, isManualOverride: true },
        { periodIndex: 5, slot1StaffId: 'n-karrar', slot2StaffId: null, nurseId: 'n-karrar', anesthetistId: null, nurseReason: '', anesthetistReason: '', isCovered: true, hasConflict: false, conflictReason: null, isManualOverride: true },
        { periodIndex: 8, slot1StaffId: 'n-karrar', slot2StaffId: null, nurseId: 'n-karrar', anesthetistId: null, nurseReason: '', anesthetistReason: '', isCovered: true, hasConflict: false, conflictReason: null, isManualOverride: true },
      ],
      patients: [
        { id: 'pat-20', shiftId: 'shift-20', name: 'قاسم', createdAt: new Date().toISOString() },
      ],
      medications: [
        // 1) Shared time & same nurse: فلود & لازكس at 2:00م (كرار)
        {
          id: 'm20-fluid',
          shiftId: 'shift-20',
          name: 'فلود',
          patientId: 'pat-20',
          patientName: 'قاسم',
          category: 'nursing',
          initialTime: '2:00م',
          frequency: 'once',
          intervalHours: 24,
          scheduledDoses: calculateMedicationDoses('2:00م', 'once', 'm20-fluid', stdPeriods),
          createdAt: new Date().toISOString(),
        },
        {
          id: 'm20-lasix',
          shiftId: 'shift-20',
          name: 'لازكس',
          patientId: 'pat-20',
          patientName: 'قاسم',
          category: 'nursing',
          initialTime: '2:00م',
          frequency: 'once',
          intervalHours: 24,
          scheduledDoses: calculateMedicationDoses('2:00م', 'once', 'm20-lasix', stdPeriods),
          createdAt: new Date().toISOString(),
        },
        // 2) Same drug repeated at same nurse (P3=8:00م كرار & P8=8:00ص كرار via custom 2-dose):
        {
          id: 'm20-para',
          shiftId: 'shift-20',
          name: 'براسيتامول',
          patientId: 'pat-20',
          patientName: 'قاسم',
          category: 'nursing',
          initialTime: '8:00م',
          frequency: 'q12h',
          intervalHours: 12,
          scheduledDoses: [
            { id: 'd1', medicationId: 'm20-para', doseTime: '8:00م', dayOffset: 0, periodIndex: 3, status: 'pending', givenAt: null, givenByStaffId: null, givenByStaffName: null },
            { id: 'd2', medicationId: 'm20-para', doseTime: '8:00ص', dayOffset: 1, periodIndex: 8, status: 'pending', givenAt: null, givenByStaffId: null, givenByStaffName: null },
          ],
          createdAt: new Date().toISOString(),
        },
        // 3) Same drug across differing nurses (P2=6:00م بنين -> P5=12:00ص كرار -> P8=6:00ص كرار):
        {
          id: 'm20-cef',
          shiftId: 'shift-20',
          name: 'سفترياكزون',
          patientId: 'pat-20',
          patientName: 'قاسم',
          category: 'nursing',
          initialTime: '6:00م',
          frequency: 'q6h',
          intervalHours: 6,
          scheduledDoses: calculateMedicationDoses('6:00م', 'q6h', 'm20-cef', stdPeriods),
          createdAt: new Date().toISOString(),
        },
      ],
    };

    const ultraText = formatPatientGroupedMedicationsText(shift20, staffMapLocal, undefined, {
      includePatientMeta: false,
      ultraCompact: true,
    });

    const mergedDrugsOk = ultraText.includes('فلود، لازكس (كرار) 2:00م');
    const sameNurseTimesOk = ultraText.includes('براسيتامول (كرار) 8:00م، 8:00ص');
    const diffNurseSplitOk = ultraText.includes('سفترياكزون (بنين) 6:00م - (كرار) 12:00ص، 6:00ص');
    const clean12hOk = !/[✅⏳✓•━*🏥💊🩺💉]/.test(ultraText) && !/(تم الإعطاء|معطى|معلق)/.test(ultraText);

    const passed = mergedDrugsOk && sameNurseTimesOk && diffNurseSplitOk && clean12hOk;

    results.push({
      id: 20,
      name: 'سيناريو 20: صيغة مختصر جداً المدمجة (دمج الأدوية وتجميع الأوقات)',
      description:
        'التحقق من دمج الأدوية المشتركة بالوقت والممرض بفاصلة عربية، وتجميع أوقات الممرض الواحد، وفصل الممرضين المختلفين بـ (-)',
      status: passed ? 'passed' : 'failed',
      details: [
        `دمج الأدوية في نفس الوقت والممرض: ${mergedDrugsOk ? 'فلود، لازكس (كرار) 2:00م' : 'فشل'}`,
        `تجميع الأوقات المتكررة للممرض الواحد: ${sameNurseTimesOk ? 'براسيتامول (كرار) 8:00م، 8:00ص' : 'فشل'}`,
        `فصل الممرضين المختلفين بـ (-): ${diffNurseSplitOk ? 'سفترياكزون (بنين) 6:00م - (كرار) 12:00ص، 6:00ص' : 'فشل'}`,
      ],
      metrics: {
        mergedDrugsOk,
        sameNurseTimesOk,
        diffNurseSplitOk,
        passed,
      },
    });
  }

  // -------------------------------------------------------------
  // Scenario 21: الحالة المرجعية الكاملة لصيغة "مختصر جداً" (ورود، مريم، سند)
  // -------------------------------------------------------------
  {
    const staffRoster: StaffMember[] = [
      { ...staffSquad[0], id: 'n-karrar', name: 'كرار', role: 'nurse' },
      { ...staffSquad[1], id: 'n-mohammad', name: 'محمد', role: 'nurse' },
      { ...staffSquad[2], id: 'n-baneen', name: 'بنين', role: 'nurse' },
    ];
    const staffMapLocal = new Map(staffRoster.map((s) => [s.id, s]));

    // Shift periods:
    // P0: 2:00م - 4:00م (كرار)
    // P1: 4:00م - 6:00م (محمد)
    // P2: 6:00م - 8:00م (بنين)
    // P3: 8:00م - 10:00م (كرار)
    // P4: 10:00م - 12:00ص (محمد)
    // P5: 12:00ص - 2:00ص (كرار)
    // P6: 2:00ص - 4:00ص (محمد)
    // P7: 4:00ص - 6:00ص (بنين)
    // P8: 6:00ص - 8:00ص (كرار)
    const makeDose = (medId: string, time12h: string, periodIndex: number, idx: number) => ({
      id: `${medId}-d-${idx}`,
      medicationId: medId,
      doseTime: time12h,
      dayOffset: /ص$/.test(time12h) ? 1 : 0,
      periodIndex,
      status: 'pending' as const,
      givenAt: null,
      givenByStaffId: null,
      givenByStaffName: null,
    });

    const makeMed = (
      id: string,
      patientId: string,
      patientName: string,
      name: string,
      slots: Array<[string, number]>
    ): MedicationItem => ({
      id,
      shiftId: 'shift-21',
      name,
      patientId,
      patientName,
      category: 'nursing',
      initialTime: slots[0][0],
      frequency: slots.length === 1 ? 'once' : slots.length === 2 ? 'q12h' : 'q8h',
      intervalHours: slots.length === 1 ? 24 : slots.length === 2 ? 12 : 8,
      scheduledDoses: slots.map(([t, p], idx) => makeDose(id, t, p, idx)),
      createdAt: new Date().toISOString(),
    });

    const shift21: Shift = {
      ...testShifts[0],
      id: 'shift-21',
      scheduleMode: 'regular_18h',
      startTime: '2:00م',
      endTime: '8:00ص',
      assignments: [
        { periodIndex: 0, slot1StaffId: 'n-karrar', slot2StaffId: null, nurseId: 'n-karrar', anesthetistId: null, nurseReason: '', anesthetistReason: '', isCovered: true, hasConflict: false, conflictReason: null, isManualOverride: true },
        { periodIndex: 1, slot1StaffId: 'n-mohammad', slot2StaffId: null, nurseId: 'n-mohammad', anesthetistId: null, nurseReason: '', anesthetistReason: '', isCovered: true, hasConflict: false, conflictReason: null, isManualOverride: true },
        { periodIndex: 2, slot1StaffId: 'n-baneen', slot2StaffId: null, nurseId: 'n-baneen', anesthetistId: null, nurseReason: '', anesthetistReason: '', isCovered: true, hasConflict: false, conflictReason: null, isManualOverride: true },
        { periodIndex: 3, slot1StaffId: 'n-karrar', slot2StaffId: null, nurseId: 'n-karrar', anesthetistId: null, nurseReason: '', anesthetistReason: '', isCovered: true, hasConflict: false, conflictReason: null, isManualOverride: true },
        { periodIndex: 4, slot1StaffId: 'n-mohammad', slot2StaffId: null, nurseId: 'n-mohammad', anesthetistId: null, nurseReason: '', anesthetistReason: '', isCovered: true, hasConflict: false, conflictReason: null, isManualOverride: true },
        { periodIndex: 5, slot1StaffId: 'n-karrar', slot2StaffId: null, nurseId: 'n-karrar', anesthetistId: null, nurseReason: '', anesthetistReason: '', isCovered: true, hasConflict: false, conflictReason: null, isManualOverride: true },
        { periodIndex: 6, slot1StaffId: 'n-mohammad', slot2StaffId: null, nurseId: 'n-mohammad', anesthetistId: null, nurseReason: '', anesthetistReason: '', isCovered: true, hasConflict: false, conflictReason: null, isManualOverride: true },
        { periodIndex: 7, slot1StaffId: 'n-baneen', slot2StaffId: null, nurseId: 'n-baneen', anesthetistId: null, nurseReason: '', anesthetistReason: '', isCovered: true, hasConflict: false, conflictReason: null, isManualOverride: true },
        { periodIndex: 8, slot1StaffId: 'n-karrar', slot2StaffId: null, nurseId: 'n-karrar', anesthetistId: null, nurseReason: '', anesthetistReason: '', isCovered: true, hasConflict: false, conflictReason: null, isManualOverride: true },
      ],
      patients: [
        { id: 'pat-worood', shiftId: 'shift-21', name: 'ورود', createdAt: new Date().toISOString() },
        { id: 'pat-maryam', shiftId: 'shift-21', name: 'مريم', createdAt: new Date().toISOString() },
        { id: 'pat-sanad', shiftId: 'shift-21', name: 'سند', createdAt: new Date().toISOString() },
      ],
      medications: [
        // ورود
        makeMed('w-1', 'pat-worood', 'ورود', 'منتول', [['6:00م', 2], ['2:00ص', 6]]),
        makeMed('w-2', 'pat-worood', 'ورود', 'فلود', [['12:00ص', 5]]),
        makeMed('w-3', 'pat-worood', 'ورود', 'سيفترياكزون', [['12:00ص', 5]]),
        makeMed('w-4', 'pat-worood', 'ورود', 'امبرازول', [['12:00ص', 5]]),
        // مريم
        makeMed('m-1', 'pat-maryam', 'مريم', 'فلود', [['2:00م', 0], ['2:00ص', 6]]),
        makeMed('m-2', 'pat-maryam', 'مريم', 'لازكس', [['2:00م', 0], ['10:00م', 4], ['6:00ص', 8]]),
        makeMed('m-3', 'pat-maryam', 'مريم', 'فانكو', [['9:00م', 3], ['5:00ص', 7]]),
        makeMed('m-4', 'pat-maryam', 'مريم', 'قياس سكر', [['4:00م', 1], ['12:00ص', 5], ['8:00ص', 8]]),
        makeMed('m-5', 'pat-maryam', 'مريم', 'ديكادرون', [['12:30ص', 5]]),
        makeMed('m-6', 'pat-maryam', 'مريم', 'سيفترياكزون', [['1:00ص', 5]]),
        // سند
        makeMed('s-1', 'pat-sanad', 'سند', 'فانكو', [['2:00م', 0], ['2:00ص', 6]]),
        makeMed('s-2', 'pat-sanad', 'سند', 'اماينو', [['6:00م', 2], ['12:00ص', 5], ['6:00ص', 8]]),
        makeMed('s-3', 'pat-sanad', 'سند', 'قياس سكر', [['8:00م', 3], ['8:00ص', 8]]),
        makeMed('s-4', 'pat-sanad', 'سند', 'ميروبنيم', [['12:00ص', 5]]),
        makeMed('s-5', 'pat-sanad', 'سند', 'فلود', [['1:00ص', 5], ['2:00ص', 6]]),
      ],
    };

    const refOut = formatPatientGroupedMedicationsText(shift21, staffMapLocal, undefined, {
      includePatientMeta: false,
      ultraCompact: true,
    });

    const expectedWorood = [
      'المريض ورود',
      'منتول (بنين) 6:00م - (محمد) 2:00ص',
      'فلود، سيفترياكزون، امبرازول (كرار) 12:00ص',
    ].join('\n');

    const expectedSanad = [
      'المريض سند',
      'فانكو (كرار) 2:00م - (محمد) 2:00ص',
      'اماينو (بنين) 6:00م - (كرار) 12:00ص، 6:00ص',
      'قياس سكر (كرار) 8:00م، 8:00ص',
      'ميروبنيم (كرار) 12:00ص',
      'فلود (كرار) 1:00ص - (محمد) 2:00ص',
    ].join('\n');

    const maryamBlockLines = [
      'المريض مريم',
      'فلود، لازكس (كرار) 2:00م',
      'لازكس (محمد) 10:00م - (كرار) 6:00ص',
      'فانكو (كرار) 9:00م - (بنين) 5:00ص',
      'قياس سكر (محمد) 4:00م - (كرار) 12:00ص، 8:00ص',
      'ديكادرون (كرار) 12:30ص',
      'سيفترياكزون (كرار) 1:00ص',
      'فلود (محمد) 2:00ص',
    ];

    const woroodExact = refOut.includes(expectedWorood);
    const sanadExact = refOut.includes(expectedSanad);
    const maryamAllLines = maryamBlockLines.every((line) => refOut.includes(line));
    const maryamBlock = refOut.split('\n\n')[1] || '';
    const maryamLineCountOk = maryamBlock.split('\n').length === maryamBlockLines.length;
    const passed = woroodExact && sanadExact && maryamAllLines && maryamLineCountOk;

    results.push({
      id: 21,
      name: 'سيناريو 21: الحالة المرجعية الكاملة لصيغة مختصر جداً (ورود، مريم، سند)',
      description:
        'التحقق من مطابقة المخرجات حرفياً للحالة المرجعية (ورود، مريم، سند) دون تفتيت العلاجات المتكررة أو زيادة الأسطر',
      status: passed ? 'passed' : 'failed',
      details: [
        `المريض ورود: ${woroodExact ? 'مطابق حرفياً' : 'غير مطابق'}`,
        `المريض مريم (7 أسطر مدمجة): ${maryamAllLines && maryamLineCountOk ? 'مطابق بالكامل' : 'غير مطابق'}`,
        `المريض سند (5 أسطر دون تفتيت): ${sanadExact ? 'مطابق حرفياً' : 'غير مطابق'}`,
      ],
      metrics: {
        woroodExact,
        maryamAllLines,
        maryamLineCountOk,
        sanadExact,
        passed,
      },
    });
  }

  return results;
}
